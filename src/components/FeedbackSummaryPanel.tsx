import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ListOrdered,
  Loader2,
  Plus,
  Sparkles,
} from 'lucide-react';
import { SurveyResponseRecord } from '../data/surveyInstrument';
import { exportFeedbackSummaryPdf } from '../lib/exportSummaryPdf';
import { auth } from '../lib/firebase';
import { SurveySettingsData } from '../lib/surveySettings';

export interface SummaryThemeItem {
  rank: number;
  theme: string;
  summary: string;
  count: number;
  percentage: number;
  priorityLabel:
    | 'Prioritas Utama'
    | 'Prioritas Tinggi'
    | 'Prioritas Sedang'
    | 'Prioritas Rendah';
  examples: string[];
}

export interface FeedbackSummaryData {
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

type CategoryFilter = 'semua' | 'improvements' | 'strengths' | 'suggestions';

interface FeedbackSummaryPanelProps {
  responses: SurveyResponseRecord[];
  selectedClass: string;
  settings: SurveySettingsData;
  onCreateFollowUp: (prefillAspect: string) => void;
}

const PRIORITY_STYLE_MAP: Record<SummaryThemeItem['priorityLabel'], string> = {
  'Prioritas Utama': 'bg-red-50 text-red-800 border-red-200',
  'Prioritas Tinggi': 'bg-amber-50 text-amber-800 border-amber-200',
  'Prioritas Sedang': 'bg-[#EEF6F1] text-[#14532D] border-[#14532D]/20',
  'Prioritas Rendah': 'bg-stone-100 text-stone-700 border-stone-200',
};

const STRENGTH_BADGE_MAP: Record<SummaryThemeItem['priorityLabel'], string> = {
  'Prioritas Utama': 'bg-[#14532D] text-white border-[#14532D]',
  'Prioritas Tinggi': 'bg-[#EEF6F1] text-[#14532D] border-[#14532D]/30',
  'Prioritas Sedang': 'bg-[#F4F8F5] text-[#166534] border-[#166534]/20',
  'Prioritas Rendah': 'bg-stone-100 text-stone-700 border-stone-200',
};

export function FeedbackSummaryPanel({
  responses,
  selectedClass,
  settings,
  onCreateFollowUp,
}: FeedbackSummaryPanelProps) {
  const [summaryData, setSummaryData] = useState<FeedbackSummaryData | null>(null);
  const [generatedForKey, setGeneratedForKey] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('semua');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const groupedInputs = useMemo(() => {
    const clean = (value: unknown) => {
      const text = String(value ?? '').trim().replace(/\s+/g, ' ');
      if (!text || /^[\s.\-_,/]+$/.test(text)) return '';
      return text;
    };

    const strengths: string[] = [];
    const improvements: string[] = [];
    const suggestions: string[] = [];

    for (const r of responses) {
      const s = clean(r.openQuestions?.strengths);
      const im = clean(r.openQuestions?.improvements);
      const sg = clean(r.openQuestions?.suggestions);
      if (s) strengths.push(s);
      if (im) improvements.push(im);
      if (sg) suggestions.push(sg);
    }

    return { strengths, improvements, suggestions };
  }, [responses]);

  const totalInputs =
    groupedInputs.strengths.length +
    groupedInputs.improvements.length +
    groupedInputs.suggestions.length;

  const currentDataKey = `${selectedClass}|${responses.length}|${totalInputs}`;
  const isStale = Boolean(summaryData && generatedForKey && generatedForKey !== currentDataKey);

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleGenerateSummary = async () => {
    if (!auth.currentUser) {
      setErrorMsg('Sesi login admin tidak ditemukan. Silakan masuk kembali.');
      return;
    }

    if (totalInputs === 0) {
      setErrorMsg(
        'Belum ada masukan tertulis pada kategori Kelebihan, Perlu Diperbaiki, atau Saran untuk dirangkum.'
      );
      return;
    }

    setGenerating(true);
    setErrorMsg(null);
    setCopied(false);

    const requestSummary = async (forceRefreshToken: boolean) => {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('AUTH_MISSING');
      }
      const idToken = await currentUser.getIdToken(forceRefreshToken);
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 55000);

      try {
        return await fetch('/api/ai/feedback-summary', {
          method: 'POST',
          credentials: 'same-origin',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            classFilter: selectedClass === 'Semua' ? 'Semua Kelas' : selectedClass,
            strengths: groupedInputs.strengths,
            improvements: groupedInputs.improvements,
            suggestions: groupedInputs.suggestions,
          }),
        });
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    try {
      let response = await requestSummary(false);
      if (response.status === 401 && auth.currentUser) {
        response = await requestSummary(true);
      }

      const contentType = response.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = isJson
        ? ((await response.json().catch(() => ({}))) as Partial<FeedbackSummaryData> & {
            error?: string;
          })
        : {};

      if (!response.ok) {
        if (data.error) {
          setErrorMsg(data.error);
          return;
        }
        if (response.status === 404 || response.status === 405) {
          const host = typeof window !== 'undefined' ? window.location.hostname : '';
          setErrorMsg(
            `Endpoint rangkuman AI (/api/ai/feedback-summary) belum aktif di "${host}" (kode ${response.status}). Silakan sinkronkan dan deploy ulang versi terbaru proyek ini ke Vercel.`
          );
          return;
        }
        setErrorMsg(
          `Gagal menyusun rangkuman masukan (kode ${response.status}). Silakan coba lagi.`
        );
        return;
      }

      if (!isJson) {
        setErrorMsg(
          'Server mengembalikan halaman non-JSON. Muat ulang halaman lalu coba kembali.'
        );
        return;
      }

      setSummaryData({
        strengths: Array.isArray(data.strengths) ? data.strengths : [],
        improvements: Array.isArray(data.improvements) ? data.improvements : [],
        suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
        totals: data.totals ?? {
          strengths: groupedInputs.strengths.length,
          improvements: groupedInputs.improvements.length,
          suggestions: groupedInputs.suggestions.length,
        },
        executiveNote: String(data.executiveNote ?? ''),
        generatedAt: String(data.generatedAt ?? new Date().toISOString()),
      });
      setGeneratedForKey(currentDataKey);
      setExpandedKeys({});
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setErrorMsg('Waktu permintaan rangkuman AI habis. Silakan coba kembali.');
      } else if (error instanceof Error && error.message === 'AUTH_MISSING') {
        setErrorMsg('Sesi login admin tidak ditemukan. Silakan masuk kembali.');
      } else {
        setErrorMsg(
          'Tidak dapat terhubung ke layanan AI. Periksa koneksi internet Anda lalu coba lagi.'
        );
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleCopySummary = async () => {
    if (!summaryData) return;

    const formatBlock = (title: string, items: SummaryThemeItem[]) => {
      if (items.length === 0) return `${title}\n- Belum ada tema masukan.\n`;
      const lines = items.map(
        (item) =>
          `${item.rank}. ${item.theme} (${item.count} masukan | ${item.percentage}%)\n   ${item.summary}`
      );
      return `${title}\n${lines.join('\n')}\n`;
    };

    const scopeLabel = selectedClass === 'Semua' ? 'Semua Kelas' : selectedClass;
    const text = [
      `RANGKUMAN & SKALA PRIORITAS MASUKAN (${scopeLabel})`,
      'UPT SD Negeri 029 Bentenna — Survei Kepuasan Orang Tua/Wali Murid 2026',
      '',
      summaryData.executiveNote ? `Catatan Utama:\n${summaryData.executiveNote}\n` : '',
      formatBlock('1. SKALA PRIORITAS PERLU DIPERBAIKI', summaryData.improvements),
      formatBlock('2. RANGKUMAN KELEBIHAN LAYANAN', summaryData.strengths),
      formatBlock('3. RANGKUMAN SARAN & MASUKAN LAINNYA', summaryData.suggestions),
    ]
      .filter((part) => part !== '')
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setErrorMsg('Tidak dapat menyalin otomatis. Silakan blok teks dan salin manual.');
    }
  };

  const handleDownloadPdf = async () => {
    if (!summaryData) return;
    setExportingPdf(true);
    setErrorMsg(null);
    try {
      await exportFeedbackSummaryPdf({
        summary: summaryData,
        selectedClass,
        totalRespondents: responses.length,
        settings,
      });
    } catch {
      setErrorMsg('Gagal membuat file PDF rangkuman. Silakan coba lagi.');
    } finally {
      setExportingPdf(false);
    }
  };

  const renderSection = (
    sectionKey: 'improvements' | 'strengths' | 'suggestions',
    title: string,
    subtitle: string,
    items: SummaryThemeItem[],
    totalInCategory: number,
    barColorClass: string,
    allowFollowUp: boolean
  ) => {
    const maxCount = items[0]?.count ?? 1;

    return (
      <div className="bg-white border border-stone-200 rounded-xl p-6 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-stone-200">
          <div>
            <h3 className="font-serif text-lg sm:text-xl font-semibold text-[#1C1917]">
              {title}
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-stone-600">{subtitle}</p>
          </div>
          <p className="font-mono text-xs text-stone-500 tabular-nums whitespace-nowrap shrink-0">
            {items.length} tema dari {totalInCategory} masukan
          </p>
        </div>

        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-stone-500 bg-[#FBF9F5] border border-dashed border-stone-200 rounded-lg">
            Belum ada masukan substantif yang dapat dikelompokkan pada kategori ini.
          </p>
        ) : (
          <div className="space-y-3.5">
            {items.map((item) => {
              const expandKey = `${sectionKey}-${item.rank}`;
              const isExpanded = Boolean(expandedKeys[expandKey]);
              const barWidth = Math.max(8, Math.round((item.count / maxCount) * 100));
              const badgeStyle =
                sectionKey === 'strengths'
                  ? STRENGTH_BADGE_MAP[item.priorityLabel]
                  : PRIORITY_STYLE_MAP[item.priorityLabel];
              const badgeLabel =
                sectionKey === 'strengths'
                  ? item.rank === 1
                    ? 'Keunggulan Utama'
                    : `Peringkat ${item.rank}`
                  : item.priorityLabel;

              return (
                <article
                  key={expandKey}
                  className="p-4 sm:p-5 bg-[#FBF9F5] border border-stone-200 rounded-xl space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="mt-0.5 w-7 h-7 rounded-lg bg-[#14532D] text-white font-mono text-xs font-semibold flex items-center justify-center shrink-0 tabular-nums">
                        {item.rank}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm sm:text-base font-semibold text-[#1C1917] leading-snug">
                            {item.theme}
                          </h4>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded-md whitespace-nowrap ${badgeStyle}`}
                          >
                            {badgeLabel}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs sm:text-sm text-stone-700 leading-relaxed">
                          {item.summary}
                        </p>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 pl-10 sm:pl-0">
                      <span className="font-mono text-sm font-semibold text-[#14532D] tabular-nums whitespace-nowrap">
                        {item.count} masukan
                      </span>
                      <span className="font-mono text-[11px] text-stone-500 tabular-nums whitespace-nowrap">
                        {item.percentage.toFixed(1)}% dari kategori
                      </span>
                    </div>
                  </div>

                  {/* Proportional priority bar */}
                  <div className="pl-10">
                    <div className="h-2 w-full bg-stone-200/80 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>

                  <div className="no-print pl-10 pt-1 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleExpand(expandKey)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-[#14532D] cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {isExpanded
                          ? 'Sembunyikan contoh masukan asli'
                          : `Lihat contoh masukan asli (${item.examples.length})`}
                      </span>
                    </button>

                    {allowFollowUp && (
                      <button
                        type="button"
                        onClick={() => onCreateFollowUp(item.theme)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#14532D]/30 text-[#14532D] rounded-lg hover:bg-[#14532D] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Jadikan Tindak Lanjut</span>
                      </button>
                    )}
                  </div>

                  {isExpanded && item.examples.length > 0 && (
                    <ul className="ml-10 pt-2 border-t border-stone-200/80 space-y-1.5 text-xs text-stone-600">
                      {item.examples.map((ex, i) => (
                        <li key={i} className="leading-relaxed">
                          “{ex}”
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Generator Control Card */}
      <div className="bg-white border border-stone-200 rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium tracking-widest uppercase text-[#14532D]">
              <ListOrdered className="w-4 h-4" aria-hidden="true" />
              <span>Analisis Kualitatif & Skala Prioritas</span>
            </div>
            <h2 className="mt-1.5 font-serif text-xl sm:text-2xl font-semibold text-[#1C1917]">
              Rangkuman Masukan Serupa
            </h2>
            <p className="mt-1 text-sm text-stone-600 max-w-2xl">
              Mengelompokkan jawaban serupa pada bagian <strong>Kelebihan</strong>,{' '}
              <strong>Perlu Diperbaiki</strong>, dan <strong>Saran</strong>, lalu mengurutkannya dari jumlah masukan terbanyak hingga paling sedikit.
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2.5 shrink-0">
            {summaryData && (
              <>
                <button
                  type="button"
                  onClick={() => void handleDownloadPdf()}
                  disabled={exportingPdf}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-white border border-[#14532D]/35 text-[#14532D] text-sm font-medium rounded-lg hover:bg-[#EEF6F1] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[42px]"
                >
                  {exportingPdf ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Menyiapkan PDF...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" aria-hidden="true" />
                      <span>Download PDF</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-[#FBF9F5] border border-stone-300 text-[#1C1917] text-sm font-medium rounded-lg hover:bg-stone-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[42px]"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>Salin Rangkuman</span>
                    </>
                  )}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void handleGenerateSummary()}
              disabled={generating || totalInputs === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#14532D] text-white text-sm font-medium rounded-lg hover:bg-[#166534] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[42px]"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Merangkum Masukan...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>{summaryData ? 'Perbarui Rangkuman' : 'Buat Rangkuman AI'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Source Input Counters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-stone-200">
          <div className="p-3.5 bg-[#F6FAF7] border border-[#14532D]/15 rounded-lg flex items-center justify-between">
            <span className="text-xs font-medium text-stone-700">1. Kelebihan</span>
            <span className="font-mono text-sm font-semibold text-[#14532D] tabular-nums">
              {groupedInputs.strengths.length} masukan
            </span>
          </div>
          <div className="p-3.5 bg-red-50/60 border border-red-200/80 rounded-lg flex items-center justify-between">
            <span className="text-xs font-medium text-stone-700">2. Perlu Diperbaiki</span>
            <span className="font-mono text-sm font-semibold text-red-800 tabular-nums">
              {groupedInputs.improvements.length} masukan
            </span>
          </div>
          <div className="p-3.5 bg-[#FBF9F5] border border-stone-200 rounded-lg flex items-center justify-between">
            <span className="text-xs font-medium text-stone-700">3. Saran</span>
            <span className="font-mono text-sm font-semibold text-[#1C1917] tabular-nums">
              {groupedInputs.suggestions.length} masukan
            </span>
          </div>
        </div>

        {isStale && (
          <div className="no-print p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
            Filter kelas atau jumlah respons berubah sejak rangkuman terakhir dibuat. Klik{' '}
            <strong>Perbarui Rangkuman</strong> agar hasil sesuai data terbaru.
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs sm:text-sm text-red-700"
          >
            {errorMsg}
          </div>
        )}

        {/* Executive Note & Category Filter */}
        {summaryData && (
          <div className="pt-4 border-t border-stone-200 space-y-4">
            {summaryData.executiveNote && (
              <div className="p-4 bg-[#EEF6F1] border border-[#14532D]/20 rounded-xl">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#14532D]">
                  Catatan Utama Hasil Rangkuman ({selectedClass === 'Semua' ? 'Semua Kelas' : selectedClass})
                </p>
                <p className="mt-1.5 text-sm text-[#1C1917] leading-relaxed">
                  {summaryData.executiveNote}
                </p>
              </div>
            )}

            <div className="no-print flex flex-wrap items-center gap-1.5 p-1 bg-[#F4F0E8] rounded-lg w-fit">
              {[
                { id: 'semua', label: 'Tampilkan Semua' },
                {
                  id: 'improvements',
                  label: `Perlu Diperbaiki (${summaryData.improvements.length})`,
                },
                {
                  id: 'strengths',
                  label: `Kelebihan (${summaryData.strengths.length})`,
                },
                {
                  id: 'suggestions',
                  label: `Saran (${summaryData.suggestions.length})`,
                },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setCategoryFilter(pill.id as CategoryFilter)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    categoryFilter === pill.id
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-stone-600 hover:text-[#1C1917]'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Empty prompt state before generation */}
      {!summaryData && !generating && (
        <div className="bg-white border border-dashed border-stone-300 rounded-xl p-10 text-center space-y-2">
          <p className="font-serif text-lg font-semibold text-[#1C1917]">
            {totalInputs === 0
              ? 'Belum ada masukan tertulis untuk dirangkum'
              : 'Siap menyusun rangkuman & skala prioritas'}
          </p>
          <p className="text-sm text-stone-600 max-w-lg mx-auto">
            {totalInputs === 0
              ? 'Rangkuman otomatis akan aktif setelah ada orang tua/wali murid yang mengisi kolom Kelebihan, Perlu Diperbaiki, atau Saran.'
              : `Tersedia ${totalInputs} masukan tertulis (${selectedClass === 'Semua' ? 'seluruh kelas' : selectedClass}). Klik tombol "Buat Rangkuman AI" di atas untuk mengelompokkan komentar yang serupa dan mengurutkan prioritas dari yang terbanyak.`}
          </p>
        </div>
      )}

      {/* Ranked Priority Sections */}
      {summaryData && (
        <div className="space-y-6">
          {(categoryFilter === 'semua' || categoryFilter === 'improvements') &&
            renderSection(
              'improvements',
              'Skala Prioritas — Hal yang Perlu Diperbaiki',
              'Diurutkan dari keluhan atau kebutuhan perbaikan yang paling banyak disampaikan orang tua/wali murid.',
              summaryData.improvements,
              summaryData.totals.improvements,
              'bg-red-700',
              true
            )}

          {(categoryFilter === 'semua' || categoryFilter === 'strengths') &&
            renderSection(
              'strengths',
              'Rangkuman — Kelebihan Layanan Sekolah',
              'Aspek positif yang paling sering diapresiasi oleh orang tua/wali murid.',
              summaryData.strengths,
              summaryData.totals.strengths,
              'bg-[#14532D]',
              false
            )}

          {(categoryFilter === 'semua' || categoryFilter === 'suggestions') &&
            renderSection(
              'suggestions',
              'Skala Prioritas — Saran & Masukan Lainnya',
              'Usulan konstruktif yang dikelompokkan berdasarkan kemiripan topik dari terbanyak hingga paling sedikit.',
              summaryData.suggestions,
              summaryData.totals.suggestions,
              'bg-[#B45309]',
              true
            )}
        </div>
      )}
    </div>
  );
}
