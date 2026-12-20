import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const ADMIN_EMAIL = 'uptsdnegeribentenna@gmail.com';
const MAX_BODY_BYTES = 64 * 1024;

interface FirebaseClientConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

type AuthFailureCode =
  | 'AUTH_MISSING'
  | 'AUTH_EXPIRED'
  | 'AUTH_FORBIDDEN'
  | 'AUTH_UPSTREAM';

export interface FollowUpOption {
  title: string;
  aspect: string;
  actionPlan: string;
  pic: string;
  timeline: string;
}

export interface ApiRequestLike {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  on?: (event: string, listener: (chunk: Uint8Array) => void) => void;
}

export interface ApiResponseLike {
  status: (code: number) => ApiResponseLike;
  json: (payload: unknown) => unknown;
  setHeader?: (name: string, value: string) => void;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));

function loadFirebaseConfig(): FirebaseClientConfig | null {
  const candidates = [
    path.resolve(currentDir, '../../firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const configPath of candidates) {
    if (!fs.existsSync(configPath)) continue;
    try {
      const raw = fs.readFileSync(configPath, 'utf-8');
      return JSON.parse(raw) as FirebaseClientConfig;
    } catch (error) {
      console.error('Failed to parse firebase-applet-config.json:', error);
    }
  }
  if (
    process.env.FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_API_KEY
  ) {
    return {
      projectId: process.env.FIREBASE_PROJECT_ID,
      apiKey: process.env.FIREBASE_API_KEY,
      firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || '(default)',
    };
  }
  return null;
}

function getHeaderValue(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string | undefined {
  const value = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0];
  return typeof value === 'string' ? value : undefined;
}

async function readJsonBody(
  req: ApiRequestLike
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; message: string }> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Array.isArray(req.body)) {
      return { ok: true, data: req.body as Record<string, unknown> };
    }
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf-8') > MAX_BODY_BYTES) {
        return { ok: false, status: 413, message: 'Data yang dikirim terlalu besar.' };
      }
      try {
        const parsed = JSON.parse(req.body) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return { ok: true, data: parsed as Record<string, unknown> };
        }
      } catch {
        return { ok: false, status: 400, message: 'Format permintaan tidak valid.' };
      }
    }
    return { ok: false, status: 400, message: 'Format permintaan tidak valid.' };
  }

  if (typeof req.on !== 'function') {
    return { ok: true, data: {} };
  }

  return await new Promise((resolve) => {
    let totalBytes = 0;
    const chunks: Buffer[] = [];
    let settled = false;

    const finish = (
      result: { ok: true; data: Record<string, unknown> } | { ok: false; status: number; message: string }
    ) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    req.on?.('data', (chunk) => {
      const buf = Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        finish({ ok: false, status: 413, message: 'Data yang dikirim terlalu besar.' });
        return;
      }
      chunks.push(buf);
    });

    req.on?.('end', () => {
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) {
        finish({ ok: true, data: {} });
        return;
      }
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          finish({ ok: true, data: parsed as Record<string, unknown> });
        } else {
          finish({ ok: false, status: 400, message: 'Format permintaan tidak valid.' });
        }
      } catch {
        finish({ ok: false, status: 400, message: 'Format permintaan tidak valid.' });
      }
    });

    req.on?.('error', () => {
      finish({ ok: false, status: 400, message: 'Gagal membaca data permintaan.' });
    });
  });
}

async function verifyAdminBearerToken(
  authHeader: string | undefined,
  config: FirebaseClientConfig
): Promise<
  | { ok: true; user: VerifiedUser }
  | { ok: false; status: number; code: AuthFailureCode; message: string }
> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      code: 'AUTH_MISSING',
      message: 'Sesi login admin tidak ditemukan. Silakan masuk kembali.',
    };
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) {
    return {
      ok: false,
      status: 401,
      code: 'AUTH_EXPIRED',
      message: 'Token autentikasi tidak valid. Silakan muat ulang dan masuk kembali.',
    };
  }

  let lookupRes: Response;
  try {
    lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(config.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
  } catch (error) {
    console.error(
      'Firebase token lookup network error:',
      error instanceof Error ? error.message : String(error)
    );
    return {
      ok: false,
      status: 502,
      code: 'AUTH_UPSTREAM',
      message: 'Server gagal menghubungi layanan verifikasi login. Silakan coba lagi.',
    };
  }

  const lookupJson = (await lookupRes.json().catch(() => ({}))) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    error?: { code?: number; message?: string };
  };

  if (!lookupRes.ok) {
    const firebaseErr = lookupJson.error?.message || `HTTP_${lookupRes.status}`;
    console.error('Firebase token lookup failed:', lookupRes.status, firebaseErr);
    if (
      lookupRes.status === 400 ||
      lookupRes.status === 401 ||
      firebaseErr.includes('INVALID_ID_TOKEN') ||
      firebaseErr.includes('TOKEN_EXPIRED')
    ) {
      return {
        ok: false,
        status: 401,
        code: 'AUTH_EXPIRED',
        message: 'Sesi login telah berakhir. Silakan muat ulang halaman dan masuk kembali.',
      };
    }
    return {
      ok: false,
      status: 502,
      code: 'AUTH_UPSTREAM',
      message: `Verifikasi akun admin gagal (${firebaseErr}). Silakan coba lagi.`,
    };
  }

  const account = lookupJson.users?.[0];
  if (!account?.localId || !account.email) {
    return {
      ok: false,
      status: 401,
      code: 'AUTH_EXPIRED',
      message: 'Akun pengguna tidak dapat diverifikasi. Silakan masuk kembali.',
    };
  }

  const emailVerified = Boolean(account.emailVerified);
  const email = String(account.email).toLowerCase();

  if (!emailVerified) {
    return {
      ok: false,
      status: 403,
      code: 'AUTH_FORBIDDEN',
      message: 'Email akun admin belum terverifikasi.',
    };
  }

  if (email === ADMIN_EMAIL) {
    return {
      ok: true,
      user: { uid: account.localId, email, emailVerified },
    };
  }

  // Fallback check against /admins/{uid} using caller's own ID token (respects firestore.rules)
  if (/^[a-zA-Z0-9_\-]+$/.test(account.localId)) {
    try {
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
    } catch (error) {
      console.error(
        'Admin doc check error:',
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  return {
    ok: false,
    status: 403,
    code: 'AUTH_FORBIDDEN',
    message: 'Hanya akun admin sekolah yang dapat menggunakan fitur generate AI.',
  };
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

function extractOutputText(interaction: {
  output_text?: string;
  steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
}): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
  const chunks: string[] = [];
  for (const step of steps) {
    if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
    for (const part of step.content) {
      if (part?.type === 'text' && typeof part.text === 'string') {
        chunks.push(part.text);
      }
    }
  }
  return chunks.join('').trim();
}

function parseJsonObjectLoose(rawText: string): { options?: unknown[] } | null {
  const trimmed = rawText.trim();
  const candidates: string[] = [trimmed];

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    candidates.push(fenceMatch[1].trim());
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as { options?: unknown[] };
      }
      if (Array.isArray(parsed)) {
        return { options: parsed };
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

function isTransientError(error: unknown): boolean {
  const errObj = error as { status?: number; message?: string };
  const status = typeof errObj?.status === 'number' ? errObj.status : 0;
  if (status === 500 || status === 502 || status === 503 || status === 504) return true;
  const msg = String(errObj?.message ?? '').toLowerCase();
  return msg.includes('fetch failed') || msg.includes('timeout') || msg.includes('econnreset');
}

export async function handleFollowUpOptions(
  req: ApiRequestLike,
  res: ApiResponseLike
): Promise<void> {
  if (req.method && req.method.toUpperCase() !== 'POST') {
    res.setHeader?.('Allow', 'POST');
    res.status(405).json({ error: 'Metode permintaan tidak didukung.' });
    return;
  }

  try {
    const firebaseConfig = loadFirebaseConfig();
    if (!firebaseConfig) {
      res.status(500).json({ error: 'Konfigurasi autentikasi server tidak ditemukan.' });
      return;
    }

    const authHeader = getHeaderValue(req.headers, 'authorization');
    const authCheck = await verifyAdminBearerToken(authHeader, firebaseConfig);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.message, code: authCheck.code });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'Kunci API Gemini (GEMINI_API_KEY) belum diatur di lingkungan server. Jika menggunakan Vercel, tambahkan GEMINI_API_KEY di Project Settings → Environment Variables lalu Redeploy.',
      });
      return;
    }

    const bodyResult = await readJsonBody(req);
    if (!bodyResult.ok) {
      res.status(bodyResult.status).json({ error: bodyResult.message });
      return;
    }

    const body = bodyResult.data;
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
      contextLines.push(
        `Draf rencana tindak lanjut saat ini (boleh disempurnakan atau diberi alternatif): "${existingAction}".`
      );
    }

    if (lowestIndicators.length > 0) {
      contextLines.push('Indikator survei dengan nilai indeks terendah:');
      for (const ind of lowestIndicators) {
        const scoreLabel = ind.indexValue !== null ? ` (indeks ${ind.indexValue})` : '';
        contextLines.push(`- Pernyataan #${ind.number}${scoreLabel}: ${ind.text}`);
      }
    }

    if (improvementComments.length > 0) {
      contextLines.push(
        'Contoh masukan tertulis orang tua/wali murid terkait hal yang perlu diperbaiki:'
      );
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

    const callModel = () =>
      ai.interactions.create({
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

    let interaction;
    try {
      interaction = await callModel();
    } catch (firstError) {
      if (!isTransientError(firstError)) {
        throw firstError;
      }
      await new Promise((resolve) => setTimeout(resolve, 800));
      interaction = await callModel();
    }

    const rawJson = extractOutputText(
      interaction as {
        output_text?: string;
        steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
      }
    );
    if (!rawJson) {
      res.status(502).json({ error: 'Respons AI kosong. Silakan coba generate ulang.' });
      return;
    }

    const parsed = parseJsonObjectLoose(rawJson);
    if (!parsed) {
      console.error('AI JSON parse failed, snippet length:', rawJson.length);
      res.status(502).json({
        error: 'Format respons AI belum dapat dibaca. Silakan coba generate ulang.',
      });
      return;
    }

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
      res.status(502).json({
        error: 'Tidak berhasil menghasilkan opsi yang valid. Silakan coba lagi.',
      });
      return;
    }

    res.status(200).json({ options });
  } catch (error) {
    const errObj = error as { status?: number; message?: string };
    const status = typeof errObj?.status === 'number' ? errObj.status : 500;
    const msg = errObj?.message ?? String(error);
    console.error('AI follow-up generation error:', status, msg);

    if (status === 403 || (status === 400 && msg.toLowerCase().includes('api_key'))) {
      res.status(502).json({
        error:
          'Kunci API Gemini tidak valid atau ditolak. Periksa pengaturan GEMINI_API_KEY di server.',
      });
      return;
    }
    if (status === 429) {
      res.status(429).json({
        error: 'Batas kuota permintaan AI sedang penuh. Tunggu sebentar lalu coba lagi.',
      });
      return;
    }
    if (status === 404) {
      res.status(502).json({
        error: 'Model AI sedang tidak ditemukan atau belum tersedia. Silakan coba lagi nanti.',
      });
      return;
    }

    res.status(500).json({
      error: `Gagal menyusun opsi tindak lanjut dengan AI (kode ${status}). Silakan coba lagi.`,
    });
  }
}

export default handleFollowUpOptions;
