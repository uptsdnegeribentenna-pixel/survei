import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ADMIN_EMAIL = 'uptsdnegeribentenna@gmail.com';
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface FirebaseClientConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

function loadFirebaseConfig(): FirebaseClientConfig | null {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) return null;
  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    return JSON.parse(raw) as FirebaseClientConfig;
  } catch {
    return null;
  }
}

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyAdminBearerToken(
  authHeader: string | undefined,
  config: FirebaseClientConfig
): Promise<{ ok: true; user: VerifiedUser } | { ok: false; status: number; message: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, message: 'Sesi login admin tidak ditemukan. Silakan masuk kembali.' };
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) {
    return { ok: false, status: 401, message: 'Token autentikasi tidak valid.' };
  }

  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(config.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );

  if (!lookupRes.ok) {
    return { ok: false, status: 401, message: 'Sesi login telah berakhir. Silakan muat ulang dan masuk kembali.' };
  }

  const lookupJson = (await lookupRes.json()) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
  };
  const account = lookupJson.users?.[0];
  if (!account?.localId || !account.email) {
    return { ok: false, status: 401, message: 'Akun pengguna tidak dapat diverifikasi.' };
  }

  const emailVerified = Boolean(account.emailVerified);
  const email = String(account.email).toLowerCase();

  if (emailVerified && email === ADMIN_EMAIL) {
    return {
      ok: true,
      user: { uid: account.localId, email, emailVerified },
    };
  }

  // Fallback check against /admins/{uid} using caller's own ID token (respects firestore.rules)
  if (emailVerified && /^[a-zA-Z0-9_\-]+$/.test(account.localId)) {
    const dbId = config.firestoreDatabaseId || '(default)';
    const adminDocRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${encodeURIComponent(dbId)}/documents/admins/${encodeURIComponent(account.localId)}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
      }
    );
    if (adminDocRes.ok) {
      return {
        ok: true,
        user: { uid: account.localId, email, emailVerified },
      };
    }
  }

  return {
    ok: false,
    status: 403,
    message: 'Hanya akun admin sekolah yang dapat menggunakan fitur generate AI.',
  };
}

interface FollowUpOption {
  title: string;
  aspect: string;
  actionPlan: string;
  pic: string;
  timeline: string;
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function sanitizeTextArray(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, maxItems)
    .map((item) => clampString(item, maxLen))
    .filter(Boolean);
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const firebaseConfig = loadFirebaseConfig();

  app.post('/api/ai/follow-up-options', async (req, res) => {
    try {
      if (!firebaseConfig) {
        res.status(500).json({ error: 'Konfigurasi autentikasi server tidak ditemukan.' });
        return;
      }

      const authCheck = await verifyAdminBearerToken(req.headers.authorization, firebaseConfig);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({ error: authCheck.message });
        return;
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(503).json({
          error: 'Kunci API Gemini belum tersedia di lingkungan server. Silakan periksa panel Settings > Secrets.',
        });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const aspect = clampString(body.aspect, 200);
      const existingAction = clampString(body.existingAction, 500);
      const improvementComments = sanitizeTextArray(body.improvementComments, 15, 280);

      const rawIndicators = Array.isArray(body.lowestIndicators) ? body.lowestIndicators : [];
      const lowestIndicators = rawIndicators
        .slice(0, 5)
        .map((item) => {
          const obj = (item ?? {}) as Record<string, unknown>;
          const num = Number(obj.number);
          const text = clampString(obj.text, 220);
          const indexValue = Number(obj.indexValue);
          if (!Number.isFinite(num) || !text) return null;
          return {
            number: Math.round(num),
            text,
            indexValue: Number.isFinite(indexValue) ? Number(indexValue.toFixed(2)) : null,
          };
        })
        .filter((x): x is { number: number; text: string; indexValue: number | null } => x !== null);

      const contextLines: string[] = [
        'Sekolah: UPT SD Negeri 029 Bentenna, Kecamatan Baebunta, Kabupaten Luwu Utara, Sulawesi Selatan.',
        'Dokumen: Bagian H — Rencana Tindak Lanjut Survei Kepuasan Orang Tua/Wali Murid Tahun 2026.',
        'Gunakan istilah "murid" (bukan "siswa" atau "peserta didik").',
      ];

      if (aspect) {
        contextLines.push(`Aspek fokus yang sedang ditulis admin: "${aspect}".`);
      } else {
        contextLines.push(
          'Admin belum mengisi kolom aspek. Pilih aspek prioritas berdasarkan indikator terendah dan/atau masukan orang tua di bawah ini.'
        );
      }

      if (existingAction) {
        contextLines.push(`Draf rencana tindak lanjut saat ini (boleh disempurnakan atau diberi alternatif): "${existingAction}".`);
      }

      if (lowestIndicators.length > 0) {
        contextLines.push('Indikator survei dengan nilai indeks terendah:');
        for (const ind of lowestIndicators) {
          const scoreLabel = ind.indexValue !== null ? ` (indeks ${ind.indexValue})` : '';
          contextLines.push(`- Pernyataan #${ind.number}${scoreLabel}: ${ind.text}`);
        }
      }

      if (improvementComments.length > 0) {
        contextLines.push('Contoh masukan tertulis orang tua/wali murid terkait hal yang perlu diperbaiki:');
        for (const comment of improvementComments) {
          contextLines.push(`- "${comment}"`);
        }
      }

      contextLines.push(
        'Buat tepat 3 opsi Rencana Tindak Lanjut yang berbeda pendekatannya (misalnya: Langkah Cepat, Kolaborasi/Penguatan Rutin, dan Evaluasi/Pengembangan Sarana) agar mudah dipilih dan diedit admin.'
      );
      contextLines.push(
        'Pastikan setiap bidang ringkas, realistis untuk SD Negeri di Indonesia, berbahasa Indonesia formal yang jelas, dan mematuhi batas karakter: aspect maks 180 karakter, actionPlan maks 420 karakter, pic maks 120 karakter, timeline maks 80 karakter.'
      );

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: contextLines.join('\n'),
        system_instruction:
          'Anda adalah konsultan mutu pendidikan sekolah dasar negeri di Indonesia. Susun opsi Rencana Tindak Lanjut (Bagian H) yang konkret, terukur, realistis, dan langsung bisa diedit oleh kepala sekolah atau operator. Selalu gunakan kata "murid" dan hindari kata "siswa" atau "peserta didik". Balas hanya dengan JSON valid sesuai skema.',
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              options: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: {
                      type: 'string',
                      description: 'Label singkat pendekatan opsi, misalnya "Opsi 1: Langkah Cepat".',
                    },
                    aspect: {
                      type: 'string',
                      description: 'Aspek layanan yang perlu ditingkatkan.',
                    },
                    actionPlan: {
                      type: 'string',
                      description: 'Langkah tindak lanjut konkret dan terukur.',
                    },
                    pic: {
                      type: 'string',
                      description: 'Penanggung jawab di lingkungan SD Negeri.',
                    },
                    timeline: {
                      type: 'string',
                      description: 'Waktu pelaksanaan dan evaluasi (contoh: Januari – Maret 2027).',
                    },
                  },
                  required: ['title', 'aspect', 'actionPlan', 'pic', 'timeline'],
                },
              },
            },
            required: ['options'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Respons AI kosong. Silakan coba generate ulang.' });
        return;
      }

      const parsed = JSON.parse(rawJson) as { options?: unknown[] };
      const rawOptions = Array.isArray(parsed.options) ? parsed.options : [];
      const options: FollowUpOption[] = rawOptions
        .slice(0, 3)
        .map((item, idx) => {
          const obj = (item ?? {}) as Record<string, unknown>;
          return {
            title: clampString(obj.title, 80) || `Opsi ${idx + 1}`,
            aspect: clampString(obj.aspect, 200),
            actionPlan: clampString(obj.actionPlan, 500),
            pic: clampString(obj.pic, 150),
            timeline: clampString(obj.timeline, 100),
          };
        })
        .filter((opt) => opt.aspect.length >= 2 && opt.actionPlan.length >= 2);

      if (options.length === 0) {
        res.status(502).json({ error: 'Tidak berhasil menghasilkan opsi yang valid. Silakan coba lagi.' });
        return;
      }

      res.json({ options });
    } catch (error) {
      const errObj = error as { status?: number; message?: string };
      const status = typeof errObj?.status === 'number' ? errObj.status : 500;
      const msg = errObj?.message ?? String(error);
      console.error('AI follow-up generation error:', status, msg);

      if (status === 403 || status === 400 && msg.toLowerCase().includes('api_key')) {
        res.status(502).json({
          error: 'Kunci API Gemini tidak valid atau ditolak. Periksa pengaturan di Settings > Secrets.',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: 'Batas kuota permintaan AI sedang penuh. Tunggu sebentar lalu coba lagi.',
        });
        return;
      }

      res.status(500).json({
        error: 'Gagal menyusun opsi tindak lanjut dengan AI. Silakan coba lagi.',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

void createApp();
