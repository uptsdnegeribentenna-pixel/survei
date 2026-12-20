import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const ADMIN_EMAIL = 'uptsdnegeribentenna@gmail.com';
const MAX_BODY_BYTES = 256 * 1024;
const MAX_ITEMS_PER_CATEGORY = 150;
const MAX_ITEM_LENGTH = 320;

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

type SummaryCategoryKey = 'strengths' | 'improvements' | 'suggestions';

export interface SummaryThemeItem {
  rank: number;
  theme: string;
  summary: string;
  count: number;
  percentage: number;
  priorityLabel: 'Prioritas Utama' | 'Prioritas Tinggi' | 'Prioritas Sedang' | 'Prioritas Rendah';
  examples: string[];
}

export interface FeedbackSummaryResponse {
  strengths: SummaryThemeItem[];
  improvements: SummaryThemeItem[];
  suggestions: SummaryThemeItem[];
  totals: {
    strengths: number;
    improvements: number;
    suggestions: number;
  };
  executiveNote: string;
  generatedAt: string;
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
  if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_API_KEY) {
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
    message: 'Hanya akun admin sekolah yang dapat menggunakan fitur rangkuman AI.',
  };
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function sanitizeEntries(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, MAX_ITEMS_PER_CATEGORY)
    .map((item) => clampString(item, MAX_ITEM_LENGTH))
    .filter((text) => text.length > 0 && !/^[\s.\-_,/]+$/.test(text));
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

function parseJsonObjectLoose(rawText: string): Record<string, unknown> | null {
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
        return parsed as Record<string, unknown>;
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

function computePriorityLabel(
  count: number,
  maxCount: number,
  rank: number
): SummaryThemeItem['priorityLabel'] {
  if (maxCount <= 1) {
    return rank === 1 ? 'Prioritas Utama' : 'Prioritas Sedang';
  }
  const ratio = count / maxCount;
  if (ratio >= 0.75 || rank === 1) return 'Prioritas Utama';
  if (ratio >= 0.45) return 'Prioritas Tinggi';
  if (ratio >= 0.25) return 'Prioritas Sedang';
  return 'Prioritas Rendah';
}

function buildRankedThemes(
  rawGroups: unknown,
  sourceEntries: string[]
): SummaryThemeItem[] {
  if (!Array.isArray(rawGroups) || sourceEntries.length === 0) {
    return [];
  }

  const intermediate: Array<{
    theme: string;
    summary: string;
    count: number;
    examples: string[];
  }> = [];

  for (const group of rawGroups) {
    const obj = (group ?? {}) as Record<string, unknown>;
    const theme = clampString(obj.theme, 140);
    const summary = clampString(obj.summary, 360);
    if (!theme || !summary) continue;

    const rawIds = Array.isArray(obj.sourceIds) ? obj.sourceIds : [];
    const uniqueValidIds = new Set<number>();
    for (const idVal of rawIds) {
      const n = Math.round(Number(idVal));
      if (Number.isFinite(n) && n >= 1 && n <= sourceEntries.length) {
        uniqueValidIds.add(n);
      }
    }

    // If model forgot sourceIds, ignore unreliable empty group so priority counts stay truthful
    if (uniqueValidIds.size === 0) continue;

    const orderedIds = [...uniqueValidIds].sort((a, b) => a - b);
    const examples = orderedIds.slice(0, 6).map((idx) => sourceEntries[idx - 1]);

    intermediate.push({
      theme,
      summary,
      count: uniqueValidIds.size,
      examples,
    });
  }

  // Sort strictly from highest frequency to lowest frequency
  intermediate.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.theme.localeCompare(b.theme, 'id');
  });

  const maxCount = intermediate[0]?.count ?? 0;

  return intermediate.map((item, idx) => {
    const rank = idx + 1;
    const percentage = Number(((item.count / sourceEntries.length) * 100).toFixed(1));
    return {
      rank,
      theme: item.theme,
      summary: item.summary,
      count: item.count,
      percentage,
      priorityLabel: computePriorityLabel(item.count, maxCount, rank),
      examples: item.examples,
    };
  });
}

function formatSectionForPrompt(
  label: string,
  entries: string[]
): string {
  if (entries.length === 0) {
    return `${label}: (tidak ada data)`;
  }
  const lines = entries.map((text, idx) => `${idx + 1}. "${text}"`);
  return `${label} (${entries.length} masukan):\n${lines.join('\n')}`;
}

export async function handleFeedbackSummary(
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
    const classFilter = clampString(body.classFilter, 40) || 'Semua Kelas';
    const entriesByCategory: Record<SummaryCategoryKey, string[]> = {
      strengths: sanitizeEntries(body.strengths),
      improvements: sanitizeEntries(body.improvements),
      suggestions: sanitizeEntries(body.suggestions),
    };

    const totalAll =
      entriesByCategory.strengths.length +
      entriesByCategory.improvements.length +
      entriesByCategory.suggestions.length;

    if (totalAll === 0) {
      res.status(400).json({
        error: 'Belum ada masukan tertulis (kelebihan, perlu diperbaiki, atau saran) untuk dirangkum.',
      });
      return;
    }

    const promptParts = [
      'Sekolah: UPT SD Negeri 029 Bentenna, Kecamatan Baebunta, Kabupaten Luwu Utara, Sulawesi Selatan.',
      `Cakupan data survei: ${classFilter}.`,
      'Tugas Anda: Rangkum dan kelompokkan masukan orang tua/wali murid yang memiliki maksud atau topik serupa pada 3 kategori berikut: Kelebihan (strengths), Perlu Diperbaiki (improvements), dan Saran (suggestions).',
      'Aturan penting:',
      '- Selalu gunakan istilah "murid" (bukan "siswa" atau "peserta didik").',
      '- Kelompokkan jawaban yang bermakna sama/serupa meskipun penulisannya berbeda (misal singkatan, salah ketik, atau kalimat santai) ke dalam satu tema.',
      '- Untuk setiap tema, cantumkan `sourceIds` berisi nomor urut (angka bulat, mulai dari 1) dari semua masukan pada kategori TERSEBUT yang cocok dengan tema itu.',
      '- Satu masukan boleh dimasukkan ke lebih dari satu tema HANYA jika masukan tersebut memang menyebutkan beberapa topik berbeda (contoh: membahas toilet DAN buku perpustakaan sekaligus).',
      '- Abaikan masukan yang tidak bermakna seperti "tidak ada", "nihil", "belum ada", atau "-", kecuali memang komentar substantif.',
      '- Jika sebuah kategori tidak memiliki data, kembalikan array kosong `[]`.',
      '- Urutkan tema dari jumlah masukan terbanyak hingga paling sedikit.',
      '- Tulis `theme` singkat dan jelas (maks 10 kata), `summary` formal 1–2 kalimat dalam bahasa Indonesia, serta `executiveNote` 2–3 kalimat sebagai ringkasan menyeluruh bagi kepala sekolah.',
      '',
      formatSectionForPrompt('KATEGORI strengths (Kelebihan Layanan)', entriesByCategory.strengths),
      '',
      formatSectionForPrompt('KATEGORI improvements (Perlu Diperbaiki)', entriesByCategory.improvements),
      '',
      formatSectionForPrompt('KATEGORI suggestions (Saran & Masukan Lainnya)', entriesByCategory.suggestions),
    ];

    const themeSchema = {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          theme: {
            type: 'string',
            description: 'Nama singkat tema gabungan yang serupa (bahasa Indonesia formal).',
          },
          summary: {
            type: 'string',
            description: 'Rangkuman singkat 1-2 kalimat mengenai poin utama dalam tema ini.',
          },
          sourceIds: {
            type: 'array',
            items: { type: 'integer' },
            description: 'Daftar nomor urut (1-based) masukan dalam kategori yang sama yang cocok dengan tema ini.',
          },
        },
        required: ['theme', 'summary', 'sourceIds'],
      },
    };

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const callModel = () =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: promptParts.join('\n'),
        system_instruction:
          'Anda adalah analis mutu pendidikan sekolah dasar negeri di Indonesia. Anda bertugas mengelompokkan komentar survei orang tua/wali murid yang serupa secara objektif dan akurat berdasarkan nomor urut sumber. Selalu gunakan kata "murid" dan hindari "siswa" atau "peserta didik". Jangan mengarang masukan yang tidak ada di sumber. Balas hanya dengan JSON valid sesuai skema.',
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
              executiveNote: {
                type: 'string',
                description: 'Catatan ringkas 2-3 kalimat mengenai temuan utama dan prioritas teratas.',
              },
              strengths: themeSchema,
              improvements: themeSchema,
              suggestions: themeSchema,
            },
            required: ['executiveNote', 'strengths', 'improvements', 'suggestions'],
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
      res.status(502).json({ error: 'Respons AI kosong. Silakan coba buat rangkuman ulang.' });
      return;
    }

    const parsed = parseJsonObjectLoose(rawJson);
    if (!parsed) {
      console.error('AI summary JSON parse failed, snippet length:', rawJson.length);
      res.status(502).json({
        error: 'Format rangkuman AI belum dapat dibaca. Silakan coba lagi.',
      });
      return;
    }

    const responsePayload: FeedbackSummaryResponse = {
      strengths: buildRankedThemes(parsed.strengths, entriesByCategory.strengths),
      improvements: buildRankedThemes(parsed.improvements, entriesByCategory.improvements),
      suggestions: buildRankedThemes(parsed.suggestions, entriesByCategory.suggestions),
      totals: {
        strengths: entriesByCategory.strengths.length,
        improvements: entriesByCategory.improvements.length,
        suggestions: entriesByCategory.suggestions.length,
      },
      executiveNote: clampString(parsed.executiveNote, 600),
      generatedAt: new Date().toISOString(),
    };

    res.status(200).json(responsePayload);
  } catch (error) {
    const errObj = error as { status?: number; message?: string };
    const status = typeof errObj?.status === 'number' ? errObj.status : 500;
    const msg = errObj?.message ?? String(error);
    console.error('AI feedback summary error:', status, msg);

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
      error: `Gagal menyusun rangkuman masukan dengan AI (kode ${status}). Silakan coba lagi.`,
    });
  }
}

export default handleFeedbackSummary;
