import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MessageSquareText,
  RotateCcw,
  Send,
  ThumbsUp,
  Users,
  X,
} from 'lucide-react';
import { collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ALL_STATEMENTS,
  OPEN_QUESTIONS,
  OVERALL_SATISFACTION_OPTIONS,
  OpenQuestionsMap,
  OverallSatisfactionType,
  RECOMMEND_OPTIONS,
  RELATIONSHIPS,
  RecommendType,
  RelationshipType,
  SCHOOL_INFO,
  SCORE_SCALE,
  STUDENT_CLASSES,
  SURVEY_SECTIONS,
  ScoreKey,
  ScoresMap,
  StudentClass,
} from '../data/surveyInstrument';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import {
  DEFAULT_SURVEY_SETTINGS,
  SurveySettingsData,
  fetchSurveySettings,
} from '../lib/surveySettings';

interface SubmittedReceipt {
  referenceId: string;
  studentClass: StudentClass;
  relationship: RelationshipType;
  overallSatisfaction: OverallSatisfactionType;
  submittedAt: string;
}

const INITIAL_OPEN_QUESTIONS: OpenQuestionsMap = {
  strengths: '',
  improvements: '',
  expectations: '',
  suggestions: '',
};

export function SurveyForm() {
  const [respondentName, setRespondentName] = useState('');
  const [studentClass, setStudentClass] = useState<StudentClass | ''>('');
  const [relationship, setRelationship] = useState<RelationshipType | ''>('');
  const [scores, setScores] = useState<Partial<ScoresMap>>({});
  const [openQuestions, setOpenQuestions] = useState<OpenQuestionsMap>(INITIAL_OPEN_QUESTIONS);
  const [overallSatisfaction, setOverallSatisfaction] = useState<OverallSatisfactionType | ''>('');
  const [wouldRecommend, setWouldRecommend] = useState<RecommendType | ''>('');

  const [showFullIntro, setShowFullIntro] = useState(false);
  const [surveySettings, setSurveySettings] = useState<SurveySettingsData>(
    DEFAULT_SURVEY_SETTINGS
  );
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmittedReceipt | null>(null);
  const [showSuccessToast, setShowSuccessToast] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchSurveySettings().then((data) => {
      if (active) setSurveySettings(data);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!showSuccessToast) return;
    const timer = window.setTimeout(() => {
      setShowSuccessToast(false);
    }, 7500);
    return () => window.clearTimeout(timer);
  }, [showSuccessToast]);

  const answeredStatementsCount = useMemo(
    () => ALL_STATEMENTS.filter((s) => typeof scores[s.key] === 'number').length,
    [scores]
  );

  const requiredTotal = 29;
  const requiredCompleted =
    (studentClass ? 1 : 0) +
    (relationship ? 1 : 0) +
    answeredStatementsCount +
    (overallSatisfaction ? 1 : 0) +
    (wouldRecommend ? 1 : 0);

  const progressPct = Math.round((requiredCompleted / requiredTotal) * 100);

  const handleScoreSelect = (key: ScoreKey, val: number) => {
    setScores((prev) => ({ ...prev, [key]: val }));
    if (submitError) setSubmitError(null);
  };

  const handleOpenChange = (key: keyof OpenQuestionsMap, value: string) => {
    setOpenQuestions((prev) => ({
      ...prev,
      [key]: value.slice(0, 2000),
    }));
  };

  const findFirstMissingElementId = (): string | null => {
    if (!studentClass) return 'field-student-class';
    if (!relationship) return 'field-relationship';
    const missingStmt = ALL_STATEMENTS.find((s) => typeof scores[s.key] !== 'number');
    if (missingStmt) return `statement-${missingStmt.key}`;
    if (!overallSatisfaction) return 'field-overall-satisfaction';
    if (!wouldRecommend) return 'field-would-recommend';
    return null;
  };

  const handleReset = () => {
    setRespondentName('');
    setStudentClass('');
    setRelationship('');
    setScores({});
    setOpenQuestions(INITIAL_OPEN_QUESTIONS);
    setOverallSatisfaction('');
    setWouldRecommend('');
    setAttemptedSubmit(false);
    setSubmitError(null);
    setReceipt(null);
    setShowSuccessToast(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttemptedSubmit(true);
    setSubmitError(null);

    const firstMissingId = findFirstMissingElementId();
    if (firstMissingId) {
      const target = document.getElementById(firstMissingId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setSubmitError(
        `Masih ada ${requiredTotal - requiredCompleted} butir wajib yang belum dipilih.`
      );
      return;
    }

    if (!studentClass || !relationship || !overallSatisfaction || !wouldRecommend) {
      return;
    }

    const completeScores = {} as ScoresMap;
    let totalScore = 0;
    for (const stmt of ALL_STATEMENTS) {
      const val = Number(scores[stmt.key]);
      if (!Number.isInteger(val) || val < 1 || val > 5) {
        setSubmitError('Terdapat skor pernyataan yang tidak valid.');
        return;
      }
      completeScores[stmt.key] = val;
      totalScore += val;
    }

    setSubmitting(true);
    const colRef = collection(db, 'survey_responses');
    const newDocRef = doc(colRef);
    const path = `survey_responses/${newDocRef.id}`;

    const payload = {
      respondentName: respondentName.trim().slice(0, 120),
      studentClass,
      relationship,
      scores: completeScores,
      totalScore,
      maxScore: 125,
      openQuestions: {
        strengths: openQuestions.strengths.trim().slice(0, 2000),
        improvements: openQuestions.improvements.trim().slice(0, 2000),
        expectations: openQuestions.expectations.trim().slice(0, 2000),
        suggestions: openQuestions.suggestions.trim().slice(0, 2000),
      },
      overallSatisfaction,
      wouldRecommend,
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(newDocRef, payload);
      setReceipt({
        referenceId: newDocRef.id.slice(0, 10).toUpperCase(),
        studentClass,
        relationship,
        overallSatisfaction,
        submittedAt: new Intl.DateTimeFormat('id-ID', {
          dateStyle: 'long',
          timeStyle: 'short',
        }).format(new Date()),
      });
      setShowSuccessToast(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.toLowerCase().includes('permission')) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      setSubmitError(
        'Gagal mengirim jawaban ke server. Periksa koneksi internet Anda lalu coba klik Kirim lagi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (receipt) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-12">
        {showSuccessToast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md bg-[#0B5D34] text-white border border-white/15 rounded-xl shadow-lg px-4 py-3.5 flex items-start gap-3"
          >
            <CheckCircle2 className="w-5 h-5 text-[#FDE047] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs sm:text-sm leading-relaxed flex-1">
              Terima kasih atas partisipasi Bapak/Ibu. Masukan yang diberikan sangat berarti bagi kami untuk terus meningkatkan kualitas pelayanan pendidikan di UPT SD Negeri 029 Bentenna. 🙏
            </p>
            <button
              type="button"
              onClick={() => setShowSuccessToast(false)}
              aria-label="Tutup notifikasi"
              className="p-1 text-white/80 hover:text-white rounded-md cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="bg-[#F6FAF7] border border-[#0B5D34]/15 rounded-2xl shadow-xs p-7 sm:p-9 text-center">
          <div className="w-12 h-12 mx-auto rounded-full bg-[#E8F5EE] text-[#0B5D34] flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="mt-4 text-xs font-semibold tracking-widest uppercase text-[#0B5D34]">
            {SCHOOL_INFO.shortName}
          </p>
          <h1 className="mt-1.5 font-serif text-2xl sm:text-3xl font-semibold text-[#1C1917] [text-wrap:balance]">
            Jawaban Survei Berhasil Dikirim
          </h1>
          <p className="mt-2.5 text-sm text-stone-700 leading-relaxed">
            Terima kasih atas partisipasi Bapak/Ibu. Masukan yang diberikan sangat berarti bagi kami untuk terus meningkatkan kualitas pelayanan pendidikan di UPT SD Negeri 029 Bentenna. 🙏
          </p>

          <dl className="mt-6 pt-5 border-t border-stone-200 grid grid-cols-2 gap-y-3 gap-x-4 text-left text-sm">
            <div>
              <dt className="text-xs text-stone-500">Kode Referensi</dt>
              <dd className="mt-0.5 font-mono font-medium text-[#1C1917] tabular-nums">
                {receipt.referenceId}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500">Waktu Pengisian</dt>
              <dd className="mt-0.5 text-[#1C1917] tabular-nums">{receipt.submittedAt}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500">Kelas Anak</dt>
              <dd className="mt-0.5 font-medium text-[#1C1917]">{receipt.studentClass}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500">Hubungan</dt>
              <dd className="mt-0.5 font-medium text-[#1C1917]">{receipt.relationship}</dd>
            </div>
          </dl>

          <div className="mt-7 pt-5 border-t border-stone-200 flex justify-center">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#0B5D34] text-white rounded-lg hover:bg-[#094828] transition-colors cursor-pointer min-h-[42px]"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Isi Survei untuk Anak Lainnya</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div>
      {/* Atmospheric Emerald & Gold Curved Hero Backdrop */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#064024] via-[#0B5D34] to-[#15803D] h-40 sm:h-48">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'radial-gradient(circle at 18% 35%, rgba(250, 204, 21, 0.35), transparent 45%), radial-gradient(circle at 82% 25%, rgba(167, 243, 208, 0.35), transparent 50%)',
          }}
        />
        {/* Sweeping Gold & Light Wave Bottom Edge */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 w-full h-14 sm:h-20"
        >
          <path
            d="M0,44 C360,115 980,5 1440,68 L1440,120 L0,120 Z"
            fill="#EAB308"
            opacity="0.9"
          />
          <path
            d="M0,62 C390,124 980,18 1440,78 L1440,120 L0,120 Z"
            fill="#E9F2EC"
          />
        </svg>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 -mt-24 sm:-mt-28 pb-10 space-y-5"
      >
        {/* Floating Official School Header Card */}
        <header className="bg-[#F6FAF7] border border-[#0B5D34]/15 rounded-2xl shadow-sm p-5 sm:p-7">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-5">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white border border-emerald-950/10 p-1.5 flex items-center justify-center shrink-0">
              <img
                src={SCHOOL_INFO.logoPath}
                alt="Lambang UPT SD Negeri 029 Bentenna"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold tracking-wider uppercase text-[#0B5D34]">
                    {SCHOOL_INFO.name}
                  </p>
                  <p className="text-xs text-stone-500">
                    {SCHOOL_INFO.address} · Provinsi Sulawesi Selatan
                  </p>
                </div>
                <p className="font-mono text-xs font-medium text-stone-600 tabular-nums shrink-0">
                  {requiredCompleted}/{requiredTotal} terisi ({progressPct}%)
                </p>
              </div>

              <h1 className="mt-3 font-serif text-xl sm:text-2xl font-semibold text-[#1C1917] leading-snug [text-wrap:balance]">
                Survei Kepuasan Orang Tua/Wali Murid Tahun 2026
              </h1>
              <p className="mt-1.5 text-sm text-stone-600 leading-relaxed max-w-2xl">
                {surveySettings.shortSubtitle}
              </p>

              <button
                type="button"
                onClick={() => setShowFullIntro((v) => !v)}
                className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#EEF6F1] border border-[#0B5D34]/15 text-xs sm:text-sm font-semibold text-[#0B5D34] hover:bg-[#E4F2EA] transition-colors cursor-pointer min-h-[38px]"
              >
                <span>{showFullIntro ? 'Sembunyikan pengantar resmi' : 'Baca pengantar resmi'}</span>
                {showFullIntro ? (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              {showFullIntro && (
                <div className="mt-3.5 p-4 sm:p-5 rounded-xl bg-[#E7F2EB] border border-[#0B5D34]/15 space-y-3 text-sm sm:text-[15px] text-[#1C1917] leading-relaxed max-w-2xl">
                  {surveySettings.introText
                    .split(/\n+/)
                    .map((line) => line.trim())
                    .filter(Boolean)
                    .map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))}
                  <div className="pt-3 mt-1 border-t border-[#0B5D34]/15 text-sm text-[#1C1917]">
                    <p className="font-semibold">{surveySettings.dateLabel}</p>
                    <p className="text-stone-700">{surveySettings.principalTitle}</p>
                    {surveySettings.principalName.trim() ? (
                      <p className="mt-4 font-semibold underline underline-offset-4 text-[#1C1917]">
                        {surveySettings.principalName}
                      </p>
                    ) : (
                      <p className="mt-4 text-stone-500">(........................................)</p>
                    )}
                    {surveySettings.principalNip.trim() && (
                      <p className="text-xs sm:text-sm text-stone-700 font-mono">
                        {surveySettings.principalNip}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* B. Identitas Responden */}
        <section
          aria-labelledby="heading-identitas"
          className="bg-[#F6FAF7] border border-[#0B5D34]/15 rounded-2xl shadow-xs p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-[#E8F5EE] text-[#0B5D34] flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" aria-hidden="true" />
            </span>
            <h2
              id="heading-identitas"
              className="font-serif text-base sm:text-lg font-semibold text-[#0B5D34]"
            >
              Identitas Responden
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-5">
              <label
                htmlFor="respondent-name"
                className="block text-xs sm:text-sm font-medium text-[#1C1917]"
              >
                Nama orang tua/wali <span className="text-stone-400 font-normal">(opsional)</span>
              </label>
              <input
                id="respondent-name"
                type="text"
                value={respondentName}
                onChange={(e) => setRespondentName(e.target.value.slice(0, 120))}
                maxLength={120}
                placeholder="Boleh dikosongkan"
                className="mt-1.5 w-full px-3.5 py-2 bg-white border border-[#0B5D34]/20 rounded-lg text-sm text-[#1C1917] placeholder:text-stone-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5D34] min-h-[40px]"
              />
            </div>

            <div id="field-relationship" className="md:col-span-7">
              <p className="text-xs sm:text-sm font-medium text-[#1C1917]">
                Hubungan dengan murid <span className="text-red-700" aria-hidden="true">*</span>
              </p>
              <div
                role="radiogroup"
                aria-label="Hubungan dengan murid"
                className="mt-1.5 flex flex-wrap gap-2"
              >
                {RELATIONSHIPS.map((rel) => {
                  const active = relationship === rel;
                  return (
                    <button
                      key={rel}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setRelationship(rel);
                        if (submitError) setSubmitError(null);
                      }}
                      className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors cursor-pointer min-h-[40px] whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#0B5D34] text-white border-[#0B5D34]'
                          : attemptedSubmit && !relationship
                            ? 'bg-red-50/40 text-[#1C1917] border-red-300 hover:border-[#0B5D34]'
                            : 'bg-white text-[#1C1917] border-stone-200 hover:border-[#0B5D34] hover:bg-[#F8FAF9]'
                      }`}
                    >
                      {rel}
                    </button>
                  );
                })}
              </div>
              {attemptedSubmit && !relationship && (
                <p className="mt-1 text-xs text-red-700">Wajib dipilih.</p>
              )}
            </div>
          </div>

          <div id="field-student-class">
            <p className="text-xs sm:text-sm font-medium text-[#1C1917]">
              Kelas anak <span className="text-red-700" aria-hidden="true">*</span>
            </p>
            <div
              role="radiogroup"
              aria-label="Kelas anak"
              className="mt-1.5 flex flex-wrap gap-2"
            >
              {STUDENT_CLASSES.map((cls) => {
                const active = studentClass === cls;
                return (
                  <button
                    key={cls}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setStudentClass(cls);
                      if (submitError) setSubmitError(null);
                    }}
                    className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors cursor-pointer min-h-[40px] whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#0B5D34] text-white border-[#0B5D34]'
                        : attemptedSubmit && !studentClass
                          ? 'bg-red-50/40 text-[#1C1917] border-red-300 hover:border-[#0B5D34]'
                          : 'bg-white text-[#1C1917] border-stone-200 hover:border-[#0B5D34] hover:bg-[#F8FAF9]'
                    }`}
                  >
                    {cls}
                  </button>
                );
              })}
            </div>
            {attemptedSubmit && !studentClass && (
              <p className="mt-1 text-xs text-red-700">Wajib dipilih.</p>
            )}
          </div>
        </section>

        {/* D. Pernyataan Survei (25 Statements) */}
        <section aria-labelledby="heading-pernyataan" className="space-y-4 pt-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-full bg-[#E8F5EE] text-[#0B5D34] flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4" aria-hidden="true" />
              </span>
              <h2
                id="heading-pernyataan"
                className="font-serif text-lg sm:text-xl font-semibold text-[#0B5D34]"
              >
                Penilaian Layanan Sekolah (25 Pernyataan)
              </h2>
            </div>
            <p className="text-xs text-stone-600">
              5 Sangat Puas - 4 Puas - 3 Cukup - 2 Kurang - 1 Tidak Puas
            </p>
          </div>

          {SURVEY_SECTIONS.map((section) => {
            const sectionAnswered = section.statements.filter(
              (s) => typeof scores[s.key] === 'number'
            ).length;

            return (
              <div
                key={section.id}
                className="bg-[#F6FAF7] border border-[#0B5D34]/15 rounded-2xl shadow-xs overflow-hidden"
              >
                <div className="px-5 py-3 bg-[#0B5D34] text-white flex items-center justify-between gap-4">
                  <h3 className="font-serif text-sm sm:text-base font-semibold">
                    {section.title}
                  </h3>
                  <span className="font-mono text-xs font-medium text-white/95 tabular-nums whitespace-nowrap shrink-0">
                    {sectionAnswered}/{section.statements.length}
                  </span>
                </div>

                <div className="divide-y divide-[#0B5D34]/10">
                  {section.statements.map((stmt, stmtIndex) => {
                    const selectedScore = scores[stmt.key];
                    const selectedLabel = SCORE_SCALE.find(
                      (s) => s.value === selectedScore
                    )?.shortLabel;
                    const isMissing = attemptedSubmit && typeof selectedScore !== 'number';

                    return (
                      <div
                        key={stmt.key}
                        id={`statement-${stmt.key}`}
                        className={`px-4 py-3 sm:px-5 sm:py-3.5 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-2.5 md:gap-6 ${
                          isMissing
                            ? 'bg-red-50/60'
                            : stmtIndex % 2 === 1
                              ? 'bg-[#EDF5F0]/75'
                              : 'bg-[#F6FAF7]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <span className="font-mono text-xs sm:text-sm font-medium text-stone-500 tabular-nums pt-0.5 shrink-0 w-6">
                            {stmt.number}.
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm text-[#1C1917] leading-snug">
                              {stmt.text}
                            </p>
                            {isMissing && (
                              <p className="mt-0.5 text-xs text-red-700">
                                Pilih skor 1–5.
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between md:justify-end gap-2.5 shrink-0 pl-8 md:pl-0">
                          {selectedLabel && (
                            <span className="md:hidden text-xs font-medium text-[#0B5D34]">
                              {selectedLabel}
                            </span>
                          )}
                          <div
                            role="radiogroup"
                            aria-label={`Pernyataan ${stmt.number}: ${stmt.text}`}
                            className="inline-flex items-center gap-1.5"
                          >
                            {SCORE_SCALE.map((scale) => {
                              const isSelected = selectedScore === scale.value;
                              return (
                                <button
                                  key={scale.value}
                                  type="button"
                                  role="radio"
                                  aria-checked={isSelected}
                                  title={`${scale.value} - ${scale.label}`}
                                  aria-label={`${scale.value} (${scale.label})`}
                                  onClick={() => handleScoreSelect(stmt.key, scale.value)}
                                  className={`w-9 h-9 sm:w-10 sm:h-10 rounded-lg border font-mono text-sm font-semibold tabular-nums transition-colors cursor-pointer flex items-center justify-center shrink-0 ${
                                    isSelected
                                      ? 'bg-[#0B5D34] text-white border-[#0B5D34]'
                                      : isMissing
                                        ? 'bg-white text-[#1C1917] border-red-300 hover:border-[#0B5D34]'
                                        : 'bg-white text-[#1C1917] border-stone-200 hover:border-[#0B5D34] hover:bg-[#F8FAF9]'
                                  }`}
                                >
                                  {scale.value}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>

        {/* E. Pertanyaan Terbuka */}
        <section
          aria-labelledby="heading-terbuka"
          className="bg-[#F6FAF7] border border-[#0B5D34]/15 rounded-2xl shadow-xs p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-[#E8F5EE] text-[#0B5D34] flex items-center justify-center shrink-0">
              <MessageSquareText className="w-4 h-4" aria-hidden="true" />
            </span>
            <h2
              id="heading-terbuka"
              className="font-serif text-base sm:text-lg font-semibold text-[#0B5D34]"
            >
              Masukan & Saran (Opsional)
            </h2>
          </div>

          <div className="space-y-4">
            {OPEN_QUESTIONS.map((q) => (
              <div key={q.key}>
                <label
                  htmlFor={`open-${q.key}`}
                  className="block text-xs sm:text-sm font-medium text-[#1C1917] leading-snug"
                >
                  {q.number}. {q.label}
                </label>
                <textarea
                  id={`open-${q.key}`}
                  rows={2}
                  value={openQuestions[q.key]}
                  onChange={(e) => handleOpenChange(q.key, e.target.value)}
                  maxLength={2000}
                  placeholder={q.placeholder}
                  className="mt-1.5 w-full px-3.5 py-2 bg-white border border-[#0B5D34]/20 rounded-lg text-sm text-[#1C1917] placeholder:text-stone-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5D34] resize-y"
                />
              </div>
            ))}
          </div>
        </section>

        {/* F. Penilaian Umum */}
        <section
          aria-labelledby="heading-penilaian-umum"
          className="bg-[#F6FAF7] border border-[#0B5D34]/15 rounded-2xl shadow-xs p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-[#E8F5EE] text-[#0B5D34] flex items-center justify-center shrink-0">
              <ThumbsUp className="w-4 h-4" aria-hidden="true" />
            </span>
            <h2
              id="heading-penilaian-umum"
              className="font-serif text-base sm:text-lg font-semibold text-[#0B5D34]"
            >
              Penilaian Umum
            </h2>
          </div>

          <div id="field-overall-satisfaction">
            <p className="text-xs sm:text-sm font-medium text-[#1C1917]">
              1. Tingkat kepuasan keseluruhan terhadap layanan sekolah <span className="text-red-700" aria-hidden="true">*</span>
            </p>
            <div
              role="radiogroup"
              aria-label="Tingkat kepuasan keseluruhan"
              className="mt-2 flex flex-wrap gap-2"
            >
              {OVERALL_SATISFACTION_OPTIONS.map((option) => {
                const active = overallSatisfaction === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setOverallSatisfaction(option);
                      if (submitError) setSubmitError(null);
                    }}
                    className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors cursor-pointer min-h-[40px] whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#0B5D34] text-white border-[#0B5D34]'
                        : attemptedSubmit && !overallSatisfaction
                          ? 'bg-red-50/40 text-[#1C1917] border-red-300 hover:border-[#0B5D34]'
                          : 'bg-white text-[#1C1917] border-stone-200 hover:border-[#0B5D34] hover:bg-[#F8FAF9]'
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
            {attemptedSubmit && !overallSatisfaction && (
              <p className="mt-1 text-xs text-red-700">Wajib dipilih.</p>
            )}
          </div>

          <div id="field-would-recommend">
            <p className="text-xs sm:text-sm font-medium text-[#1C1917]">
              2. Bersedia merekomendasikan {SCHOOL_INFO.shortName} kepada masyarakat?{' '}
              <span className="text-red-700" aria-hidden="true">*</span>
            </p>
            <div
              role="radiogroup"
              aria-label="Kesediaan merekomendasikan sekolah"
              className="mt-2 flex flex-wrap gap-2"
            >
              {RECOMMEND_OPTIONS.map((option) => {
                const active = wouldRecommend === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setWouldRecommend(option);
                      if (submitError) setSubmitError(null);
                    }}
                    className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors cursor-pointer min-h-[40px] whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#0B5D34] text-white border-[#0B5D34]'
                        : attemptedSubmit && !wouldRecommend
                          ? 'bg-red-50/40 text-[#1C1917] border-red-300 hover:border-[#0B5D34]'
                          : 'bg-white text-[#1C1917] border-stone-200 hover:border-[#0B5D34] hover:bg-[#F8FAF9]'
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
            {attemptedSubmit && !wouldRecommend && (
              <p className="mt-1 text-xs text-red-700">Wajib dipilih.</p>
            )}
          </div>

          <div className="pt-4 border-t border-stone-200">
            {submitError && (
              <div
                role="alert"
                className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2.5 text-xs sm:text-sm text-red-800"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-red-700" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs text-stone-500 tabular-nums">
                Terisi {requiredCompleted} dari {requiredTotal} butir wajib
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#0B5D34] text-white text-sm font-semibold rounded-lg hover:bg-[#094828] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? 'Mengirim...' : 'Kirim Jawaban Survei'}</span>
              </button>
            </div>
          </div>
        </section>
      </form>
    </div>
  );
}
