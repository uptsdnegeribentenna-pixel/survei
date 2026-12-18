import { CheckCircle2, AlertCircle, RotateCcw } from 'lucide-react';
import { collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import React, { useMemo, useState } from 'react';
import {
  ALL_STATEMENTS,
  INTRO_PARAGRAPHS,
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

  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmittedReceipt | null>(null);

  const answeredStatementsCount = useMemo(
    () => ALL_STATEMENTS.filter((s) => typeof scores[s.key] === 'number').length,
    [scores]
  );

  const requiredTotal = 29; // 2 identitas wajib + 25 pernyataan + 2 penilaian umum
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
        `Masih ada ${requiredTotal - requiredCompleted} butir wajib yang belum dipilih. Mohon lengkapi bagian yang ditandai sebelum mengirim.`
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
      <section className="max-w-2xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="bg-white border border-stone-200 rounded-xl p-8 sm:p-10 text-center">
          <div className="w-12 h-12 mx-auto rounded-full bg-[#14532D]/10 text-[#14532D] flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="mt-5 text-xs tracking-widest uppercase text-stone-500">
            {SCHOOL_INFO.name}
          </p>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-[#1C1917] [text-wrap:balance]">
            Terima Kasih Atas Partisipasi Bapak/Ibu
          </h1>
          <p className="mt-3 text-base text-stone-600 leading-relaxed max-w-lg mx-auto">
            Jawaban Survei Kepuasan Orang Tua/Wali Murid Tahun 2026 telah tersimpan dengan baik dan akan menjadi bahan evaluasi peningkatan mutu layanan sekolah.
          </p>

          <dl className="mt-8 pt-6 border-t border-stone-200 grid grid-cols-2 gap-y-4 gap-x-6 text-left text-sm">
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

          <div className="mt-8 pt-6 border-t border-stone-200 flex justify-center">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#14532D] text-white rounded-lg hover:bg-[#166534] transition-colors cursor-pointer min-h-[44px]"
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
    <form onSubmit={handleSubmit} noValidate className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      {/* Official School Letterhead / Kop Surat */}
      <header className="bg-white border border-stone-200 rounded-xl p-6 sm:p-10">
        <div className="text-center pb-6 border-b-2 border-[#14532D]">
          <p className="text-xs sm:text-sm font-semibold tracking-wider uppercase text-stone-700">
            {SCHOOL_INFO.government}
          </p>
          <p className="mt-1 font-serif text-2xl sm:text-3xl font-bold tracking-tight text-[#14532D]">
            {SCHOOL_INFO.name}
          </p>
          <p className="mt-1 text-xs sm:text-sm text-stone-600">
            {SCHOOL_INFO.address}
          </p>
        </div>

        <div className="pt-6 text-center">
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1C1917] leading-snug [text-wrap:balance] mx-auto max-w-2xl">
            Instrumen Survei Kepuasan Orang Tua/Wali Murid Terhadap Layanan Sekolah Tahun 2026
          </h1>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-stone-500">
            <span>25 Pernyataan Skala 1–5</span>
            <span aria-hidden="true">·</span>
            <span>4 Pertanyaan Terbuka</span>
            <span aria-hidden="true">·</span>
            <span>Identitas Opsional</span>
            <span aria-hidden="true">·</span>
            <span>{SCHOOL_INFO.dateLabel}</span>
          </div>
        </div>

        {/* Section A. Pengantar Survei */}
        <div className="mt-8 pt-8 border-t border-stone-200">
          <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#14532D]">
            A. Pengantar Survei
          </h2>
          <div className="mt-4 space-y-3 text-sm sm:text-base text-stone-700 leading-relaxed max-w-2xl">
            {INTRO_PARAGRAPHS.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
          <div className="mt-6 text-sm text-stone-700">
            <p className="font-medium text-[#1C1917]">{SCHOOL_INFO.dateLabel}</p>
            <p className="text-stone-600">{SCHOOL_INFO.principalTitle}</p>
          </div>
        </div>
      </header>

      {/* Progress Indicator */}
      <div className="mt-6 bg-white border border-stone-200 rounded-xl px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center justify-between sm:justify-start gap-3 text-sm">
          <span className="font-medium text-[#1C1917]">Kelengkapan Pengisian</span>
          <span className="font-mono text-xs text-stone-600 tabular-nums">
            {requiredCompleted} / {requiredTotal} butir wajib ({progressPct}%)
          </span>
        </div>
        <div className="w-full sm:w-56 h-2 bg-stone-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#14532D] transition-transform duration-200 origin-left"
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>
      </div>

      {/* Section B. Identitas Responden */}
      <section
        aria-labelledby="heading-identitas"
        className="mt-6 bg-white border border-stone-200 rounded-xl p-6 sm:p-8"
      >
        <h2
          id="heading-identitas"
          className="font-serif text-lg sm:text-xl font-semibold text-[#14532D]"
        >
          B. Identitas Responden
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Nama orang tua/wali tidak wajib diisi. Kelas anak dan hubungan dengan peserta didik wajib dipilih untuk keperluan rekapitulasi sekolah.
        </p>

        <div className="mt-6 space-y-6">
          {/* 1. Nama */}
          <div>
            <label
              htmlFor="respondent-name"
              className="block text-sm font-medium text-[#1C1917]"
            >
              1. Nama orang tua/wali <span className="text-stone-500 font-normal">(boleh dikosongkan)</span>
            </label>
            <input
              id="respondent-name"
              type="text"
              value={respondentName}
              onChange={(e) => setRespondentName(e.target.value.slice(0, 120))}
              maxLength={120}
              placeholder="Contoh: Ibu Rahmawati (opsional)"
              className="mt-2 w-full max-w-md px-3.5 py-2.5 bg-[#FBF9F5] border border-stone-300 rounded-lg text-sm text-[#1C1917] placeholder:text-stone-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] min-h-[44px]"
            />
          </div>

          {/* 2. Kelas anak */}
          <div id="field-student-class">
            <p className="text-sm font-medium text-[#1C1917]">
              2. Kelas anak <span className="text-red-700" aria-hidden="true">*</span>
            </p>
            {attemptedSubmit && !studentClass && (
              <p className="mt-1 text-xs font-medium text-red-700">
                Mohon pilih kelas anak terlebih dahulu.
              </p>
            )}
            <div
              role="radiogroup"
              aria-label="Kelas anak"
              className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5"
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
                    className={`px-3 py-2.5 text-sm font-medium rounded-lg border transition-colors cursor-pointer min-h-[44px] whitespace-nowrap ${
                      active
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : attemptedSubmit && !studentClass
                          ? 'bg-red-50/40 text-[#1C1917] border-red-300 hover:border-[#14532D]'
                          : 'bg-[#FBF9F5] text-[#1C1917] border-stone-300 hover:border-[#14532D]'
                    }`}
                  >
                    {cls}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Hubungan */}
          <div id="field-relationship">
            <p className="text-sm font-medium text-[#1C1917]">
              3. Hubungan dengan peserta didik <span className="text-red-700" aria-hidden="true">*</span>
            </p>
            {attemptedSubmit && !relationship && (
              <p className="mt-1 text-xs font-medium text-red-700">
                Mohon pilih hubungan dengan peserta didik.
              </p>
            )}
            <div
              role="radiogroup"
              aria-label="Hubungan dengan peserta didik"
              className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-lg"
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
                    className={`px-4 py-2.5 text-sm font-medium rounded-lg border transition-colors cursor-pointer min-h-[44px] whitespace-nowrap ${
                      active
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : attemptedSubmit && !relationship
                          ? 'bg-red-50/40 text-[#1C1917] border-red-300 hover:border-[#14532D]'
                          : 'bg-[#FBF9F5] text-[#1C1917] border-stone-300 hover:border-[#14532D]'
                    }`}
                  >
                    {rel}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Section C. Petunjuk Pengisian */}
      <section
        aria-labelledby="heading-petunjuk"
        className="mt-6 bg-white border border-stone-200 rounded-xl p-6 sm:p-8"
      >
        <h2
          id="heading-petunjuk"
          className="font-serif text-lg sm:text-xl font-semibold text-[#14532D]"
        >
          C. Petunjuk Pengisian
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Pilih satu skor penilaian (5 sampai 1) yang paling sesuai dengan pengalaman Bapak/Ibu pada setiap pernyataan berikut.
        </p>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {SCORE_SCALE.map((item) => (
            <div
              key={item.value}
              className="px-3.5 py-2.5 bg-[#FBF9F5] border border-stone-200 rounded-lg flex items-center sm:flex-col sm:items-start gap-2 sm:gap-0.5"
            >
              <span className="font-mono text-base font-semibold text-[#14532D] tabular-nums">
                Skor {item.value}
              </span>
              <span className="text-xs sm:text-sm text-stone-700 font-medium">
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Section D. Pernyataan Survei (5 Sections, 25 Statements) */}
      <section aria-labelledby="heading-pernyataan" className="mt-6 space-y-6">
        <div className="px-1">
          <h2
            id="heading-pernyataan"
            className="font-serif text-xl sm:text-2xl font-semibold text-[#14532D]"
          >
            D. Pernyataan Survei
          </h2>
          <p className="mt-1 text-sm text-stone-600">
            Seluruh 25 pernyataan terbagi dalam 5 aspek layanan sekolah.
          </p>
        </div>

        {SURVEY_SECTIONS.map((section) => {
          const sectionAnswered = section.statements.filter(
            (s) => typeof scores[s.key] === 'number'
          ).length;

          return (
            <div
              key={section.id}
              className="bg-white border border-stone-200 rounded-xl overflow-hidden"
            >
              <div className="px-6 py-4 bg-[#14532D] text-white flex items-center justify-between gap-4">
                <h3 className="font-serif text-base sm:text-lg font-semibold">
                  {section.title}
                </h3>
                <span className="font-mono text-xs text-white/90 tabular-nums whitespace-nowrap shrink-0">
                  {sectionAnswered}/{section.statements.length}
                </span>
              </div>

              <div className="divide-y divide-stone-200">
                {section.statements.map((stmt) => {
                  const selectedScore = scores[stmt.key];
                  const isMissing = attemptedSubmit && typeof selectedScore !== 'number';

                  return (
                    <div
                      key={stmt.key}
                      id={`statement-${stmt.key}`}
                      className={`p-5 sm:p-6 transition-colors ${
                        isMissing ? 'bg-red-50/40' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span className="font-mono text-sm font-semibold text-[#14532D] tabular-nums pt-0.5 shrink-0 w-7">
                          {String(stmt.number).padStart(2, '0')}.
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm sm:text-base text-[#1C1917] font-medium leading-relaxed">
                            {stmt.text}
                          </p>
                          {isMissing && (
                            <p className="mt-1 text-xs font-medium text-red-700">
                              Mohon pilih salah satu skor (5–1) untuk pernyataan nomor {stmt.number}.
                            </p>
                          )}

                          <div
                            role="radiogroup"
                            aria-label={`Pernyataan ${stmt.number}: ${stmt.text}`}
                            className="mt-4 grid grid-cols-5 gap-2"
                          >
                            {SCORE_SCALE.map((scale) => {
                              const isSelected = selectedScore === scale.value;
                              return (
                                <button
                                  key={scale.value}
                                  type="button"
                                  role="radio"
                                  aria-checked={isSelected}
                                  onClick={() => handleScoreSelect(stmt.key, scale.value)}
                                  className={`px-2 py-2.5 rounded-lg border text-center transition-colors cursor-pointer min-h-[48px] flex flex-col items-center justify-center gap-0.5 ${
                                    isSelected
                                      ? 'bg-[#14532D] text-white border-[#14532D]'
                                      : isMissing
                                        ? 'bg-white text-[#1C1917] border-red-300 hover:border-[#14532D]'
                                        : 'bg-[#FBF9F5] text-[#1C1917] border-stone-200 hover:border-[#14532D]'
                                  }`}
                                >
                                  <span className="font-mono text-sm sm:text-base font-semibold tabular-nums leading-none">
                                    {scale.value}
                                  </span>
                                  <span
                                    className={`text-[10px] sm:text-xs leading-tight ${
                                      isSelected ? 'text-white/90' : 'text-stone-600'
                                    }`}
                                  >
                                    {scale.shortLabel}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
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

      {/* Section E. Pertanyaan Terbuka */}
      <section
        aria-labelledby="heading-terbuka"
        className="mt-6 bg-white border border-stone-200 rounded-xl p-6 sm:p-8"
      >
        <h2
          id="heading-terbuka"
          className="font-serif text-lg sm:text-xl font-semibold text-[#14532D]"
        >
          E. Pertanyaan Terbuka
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Masukan dan saran Bapak/Ibu sangat berarti bagi kemajuan layanan UPT SD Negeri 029 Bentenna.
        </p>

        <div className="mt-6 space-y-6">
          {OPEN_QUESTIONS.map((q) => (
            <div key={q.key}>
              <label
                htmlFor={`open-${q.key}`}
                className="block text-sm sm:text-base font-medium text-[#1C1917] leading-relaxed"
              >
                {q.number}. {q.label}
              </label>
              <textarea
                id={`open-${q.key}`}
                rows={3}
                value={openQuestions[q.key]}
                onChange={(e) => handleOpenChange(q.key, e.target.value)}
                maxLength={2000}
                placeholder={q.placeholder}
                className="mt-2 w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-stone-300 rounded-lg text-sm text-[#1C1917] placeholder:text-stone-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] resize-y"
              />
              <div className="mt-1 flex justify-end">
                <span className="font-mono text-xs text-stone-400 tabular-nums">
                  {openQuestions[q.key].length} / 2000
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section F. Penilaian Umum */}
      <section
        aria-labelledby="heading-penilaian-umum"
        className="mt-6 bg-white border border-stone-200 rounded-xl p-6 sm:p-8"
      >
        <h2
          id="heading-penilaian-umum"
          className="font-serif text-lg sm:text-xl font-semibold text-[#14532D]"
        >
          F. Penilaian Umum
        </h2>

        <div className="mt-6 space-y-7">
          {/* F.1 */}
          <div id="field-overall-satisfaction">
            <p className="text-sm sm:text-base font-medium text-[#1C1917] leading-relaxed">
              1. Secara keseluruhan, bagaimana tingkat kepuasan Bapak/Ibu terhadap pelayanan UPT SD Negeri 029 Bentenna?{' '}
              <span className="text-red-700" aria-hidden="true">*</span>
            </p>
            {attemptedSubmit && !overallSatisfaction && (
              <p className="mt-1 text-xs font-medium text-red-700">
                Mohon pilih tingkat kepuasan keseluruhan.
              </p>
            )}
            <div
              role="radiogroup"
              aria-label="Tingkat kepuasan keseluruhan"
              className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2.5"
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
                    className={`px-3 py-2.5 text-sm font-medium rounded-lg border transition-colors cursor-pointer min-h-[44px] whitespace-nowrap ${
                      active
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : attemptedSubmit && !overallSatisfaction
                          ? 'bg-red-50/40 text-[#1C1917] border-red-300 hover:border-[#14532D]'
                          : 'bg-[#FBF9F5] text-[#1C1917] border-stone-300 hover:border-[#14532D]'
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>

          {/* F.2 */}
          <div id="field-would-recommend">
            <p className="text-sm sm:text-base font-medium text-[#1C1917] leading-relaxed">
              2. Apakah Bapak/Ibu bersedia merekomendasikan UPT SD Negeri 029 Bentenna kepada masyarakat sebagai tempat pendidikan anak?{' '}
              <span className="text-red-700" aria-hidden="true">*</span>
            </p>
            {attemptedSubmit && !wouldRecommend && (
              <p className="mt-1 text-xs font-medium text-red-700">
                Mohon pilih salah satu jawaban.
              </p>
            )}
            <div
              role="radiogroup"
              aria-label="Kesediaan merekomendasikan sekolah"
              className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-md"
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
                    className={`px-4 py-2.5 text-sm font-medium rounded-lg border transition-colors cursor-pointer min-h-[44px] whitespace-nowrap ${
                      active
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : attemptedSubmit && !wouldRecommend
                          ? 'bg-red-50/40 text-[#1C1917] border-red-300 hover:border-[#14532D]'
                          : 'bg-[#FBF9F5] text-[#1C1917] border-stone-300 hover:border-[#14532D]'
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Error Summary + Submit Action */}
      <div className="mt-6 bg-white border border-stone-200 rounded-xl p-6 sm:p-8">
        {submitError && (
          <div
            role="alert"
            className="mb-5 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3 text-sm text-red-800"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-xs sm:text-sm text-stone-600">
            Pastikan seluruh butir wajib bertanda bintang (<span className="text-red-700">*</span>) dan 25 pernyataan telah terisi.
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-3 bg-[#14532D] text-white text-sm sm:text-base font-semibold rounded-lg hover:bg-[#166534] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[48px]"
          >
            {submitting ? 'Mengirim Jawaban...' : 'Kirim Jawaban Survei'}
          </button>
        </div>
      </div>
    </form>
  );
}
