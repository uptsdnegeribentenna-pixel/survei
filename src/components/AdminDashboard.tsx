import {
  Download,
  LogIn,
  LogOut,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  Pencil,
  Check,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  User,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ALL_STATEMENTS,
  FollowUpPlanRecord,
  FollowUpStatus,
  INDEX_GUIDELINES,
  OPEN_QUESTIONS,
  OVERALL_SATISFACTION_OPTIONS,
  RECOMMEND_OPTIONS,
  RELATIONSHIPS,
  SCHOOL_INFO,
  STUDENT_CLASSES,
  SURVEY_SECTIONS,
  SurveyResponseRecord,
  getSatisfactionCategory,
} from '../data/surveyInstrument';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../lib/firebase';
import {
  DEFAULT_SURVEY_SETTINGS,
  SurveySettingsData,
  fetchSurveySettings,
} from '../lib/surveySettings';

import { FeedbackSummaryPanel } from './FeedbackSummaryPanel';

const FOLLOW_UP_STATUSES: FollowUpStatus[] = [
  'Direncanakan',
  'Berjalan',
  'Selesai',
];

type AdminSubTab =
  | 'ringkasan'
  | 'butir'
  | 'masukan'
  | 'rangkuman_masukan'
  | 'tindak_lanjut'
  | 'pengaturan';

interface AiFollowUpOption {
  title: string;
  aspect: string;
  actionPlan: string;
  pic: string;
  timeline: string;
}

export function AdminDashboard() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [responses, setResponses] = useState<SurveyResponseRecord[]>([]);
  const [followUpPlans, setFollowUpPlans] = useState<FollowUpPlanRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [selectedClass, setSelectedClass] = useState<string>('Semua');
  const [activeTab, setActiveTab] = useState<AdminSubTab>('ringkasan');
  const [openQuestionTab, setOpenQuestionTab] = useState<
    'strengths' | 'improvements' | 'expectations' | 'suggestions'
  >('improvements');
  const [confirmDeleteResponseId, setConfirmDeleteResponseId] = useState<
    string | null
  >(null);

  // Follow-up plan form state (Bagian H)
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planAspect, setPlanAspect] = useState('');
  const [planAction, setPlanAction] = useState('');
  const [planPic, setPlanPic] = useState('');
  const [planTimeline, setPlanTimeline] = useState('');
  const [planStatus, setPlanStatus] = useState<FollowUpStatus>('Direncanakan');
  const [savingPlan, setSavingPlan] = useState(false);
  const [planFormError, setPlanFormError] = useState<string | null>(null);
  const [aiOptions, setAiOptions] = useState<AiFollowUpOption[]>([]);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [selectedAiOptionIndex, setSelectedAiOptionIndex] = useState<number | null>(null);

  // Survey intro & principal settings state
  const [settingsForm, setSettingsForm] = useState<SurveySettingsData>(
    DEFAULT_SURVEY_SETTINGS
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const formatAuthError = (error: unknown): string => {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: string }).code)
        : '';
    const hostname =
      typeof window !== 'undefined' ? window.location.hostname : '';

    if (code === 'auth/unauthorized-domain') {
      return `Domain "${hostname}" belum terdaftar di Firebase Authentication. Tambahkan domain ini di Firebase Console → Authentication → Settings → Authorized domains (atau buka Dasbor Hasil lewat tautan resmi aplikasi).`;
    }
    if (code === 'auth/popup-blocked') {
      return 'Jendela login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba masuk lagi.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Koneksi jaringan bermasalah saat menghubungi server login Google. Periksa internet Anda.';
    }
    return `Gagal masuk dengan akun Google${code ? ` (${code})` : ''}. Silakan coba lagi.`;
  };

  // Monitor auth state & verify admin role
  useEffect(() => {
    getRedirectResult(auth).catch((error) => {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : '';
      if (code && code !== 'auth/popup-closed-by-user') {
        setAuthError(formatAuthError(error));
      }
    });

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setIsAuthorizedAdmin(false);
        setAuthReady(true);
        return;
      }

      if (
        currentUser.emailVerified &&
        currentUser.email?.toLowerCase() === SCHOOL_INFO.adminEmail.toLowerCase()
      ) {
        setIsAuthorizedAdmin(true);
        setAuthReady(true);
        return;
      }

      try {
        const adminDoc = await getDoc(doc(db, 'admins', currentUser.uid));
        setIsAuthorizedAdmin(adminDoc.exists());
      } catch {
        setIsAuthorizedAdmin(false);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  const loadDashboardData = useCallback(async () => {
    if (!authReady || !isAuthorizedAdmin) return;
    setLoadingData(true);
    setDataError(null);

    try {
      const respQuery = query(
        collection(db, 'survey_responses'),
        orderBy('createdAt', 'desc'),
        limit(500)
      );
      const respSnap = await getDocs(respQuery);
      const loadedResponses: SurveyResponseRecord[] = respSnap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          respondentName: String(raw.respondentName ?? ''),
          studentClass: raw.studentClass,
          relationship: raw.relationship,
          scores: raw.scores,
          totalScore: Number(raw.totalScore ?? 0),
          maxScore: Number(raw.maxScore ?? 125),
          openQuestions: {
            strengths: String(raw.openQuestions?.strengths ?? ''),
            improvements: String(raw.openQuestions?.improvements ?? ''),
            expectations: String(raw.openQuestions?.expectations ?? ''),
            suggestions: String(raw.openQuestions?.suggestions ?? ''),
          },
          overallSatisfaction: raw.overallSatisfaction,
          wouldRecommend: raw.wouldRecommend,
          createdAt: raw.createdAt?.toDate ? raw.createdAt.toDate() : null,
        };
      });
      setResponses(loadedResponses);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.toLowerCase().includes('permission')) {
        handleFirestoreError(error, OperationType.LIST, 'survey_responses');
      }
      setDataError('Gagal memuat data respons survei.');
    }

    try {
      const plansQuery = query(
        collection(db, 'follow_up_plans'),
        orderBy('orderIndex', 'asc'),
        limit(100)
      );
      const plansSnap = await getDocs(plansQuery);
      const loadedPlans: FollowUpPlanRecord[] = plansSnap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          aspect: String(raw.aspect ?? ''),
          actionPlan: String(raw.actionPlan ?? ''),
          pic: String(raw.pic ?? ''),
          timeline: String(raw.timeline ?? ''),
          status: raw.status ?? 'Direncanakan',
          orderIndex: Number(raw.orderIndex ?? 1),
          createdAt: raw.createdAt?.toDate ? raw.createdAt.toDate() : null,
          updatedAt: raw.updatedAt?.toDate ? raw.updatedAt.toDate() : null,
        };
      });
      setFollowUpPlans(loadedPlans);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.toLowerCase().includes('permission')) {
        handleFirestoreError(error, OperationType.LIST, 'follow_up_plans');
      }
    }

    try {
      const loadedSettings = await fetchSurveySettings();
      setSettingsForm(loadedSettings);
    } finally {
      setLoadingData(false);
    }
  }, [authReady, isAuthorizedAdmin]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        return;
      }
      if (
        code === 'auth/popup-blocked' &&
        typeof window !== 'undefined' &&
        window.self === window.top
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectError) {
          setAuthError(formatAuthError(redirectError));
          return;
        }
      }
      setAuthError(formatAuthError(error));
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setResponses([]);
    setFollowUpPlans([]);
  };

  const filteredResponses = useMemo(() => {
    if (selectedClass === 'Semua') return responses;
    return responses.filter((r) => r.studentClass === selectedClass);
  }, [responses, selectedClass]);

  // Exact Section G Calculation: Indeks Kepuasan = (Total Skor yang Diperoleh / Total Skor Maksimal) * 100
  const metrics = useMemo(() => {
    const count = filteredResponses.length;
    const totalScoreSum = filteredResponses.reduce(
      (acc, r) => acc + r.totalScore,
      0
    );
    const maxScoreSum = filteredResponses.reduce(
      (acc, r) => acc + r.maxScore,
      0
    );
    const satisfactionIndex =
      maxScoreSum > 0 ? (totalScoreSum / maxScoreSum) * 100 : 0;
    const category =
      count > 0 ? getSatisfactionCategory(satisfactionIndex) : null;

    const recommendYesCount = filteredResponses.filter(
      (r) => r.wouldRecommend === 'Ya'
    ).length;
    const recommendRate = count > 0 ? (recommendYesCount / count) * 100 : 0;

    const sectionStats = SURVEY_SECTIONS.map((sec) => {
      const itemCount = sec.statements.length;
      let secObtained = 0;
      const secMax = count * itemCount * 5;
      for (const r of filteredResponses) {
        for (const st of sec.statements) {
          secObtained += Number(r.scores?.[st.key] ?? 0);
        }
      }
      const indexValue = secMax > 0 ? (secObtained / secMax) * 100 : 0;
      const meanValue = count > 0 ? secObtained / (count * itemCount) : 0;
      return {
        ...sec,
        indexValue,
        meanValue,
        category: count > 0 ? getSatisfactionCategory(indexValue) : null,
      };
    });

    const itemStats = ALL_STATEMENTS.map((st) => {
      let obtained = 0;
      for (const r of filteredResponses) {
        obtained += Number(r.scores?.[st.key] ?? 0);
      }
      const max = count * 5;
      const indexValue = max > 0 ? (obtained / max) * 100 : 0;
      const meanValue = count > 0 ? obtained / count : 0;
      return {
        ...st,
        indexValue,
        meanValue,
        category: count > 0 ? getSatisfactionCategory(indexValue) : null,
      };
    });

    return {
      count,
      totalScoreSum,
      maxScoreSum,
      satisfactionIndex,
      category,
      recommendYesCount,
      recommendRate,
      sectionStats,
      itemStats,
    };
  }, [filteredResponses]);

  const handleDeleteResponse = async (id: string) => {
    const path = `survey_responses/${id}`;
    try {
      await deleteDoc(doc(db, 'survey_responses', id));
      setResponses((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteResponseId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const handleOpenNewPlan = (prefillAspect = '') => {
    setEditingPlanId(null);
    setPlanAspect(prefillAspect);
    setPlanAction('');
    setPlanPic('');
    setPlanTimeline('');
    setPlanStatus('Direncanakan');
    setPlanFormError(null);
    setAiOptions([]);
    setAiError(null);
    setSelectedAiOptionIndex(null);
    setShowPlanForm(true);
  };

  const handleEditPlan = (plan: FollowUpPlanRecord) => {
    setEditingPlanId(plan.id);
    setPlanAspect(plan.aspect);
    setPlanAction(plan.actionPlan);
    setPlanPic(plan.pic);
    setPlanTimeline(plan.timeline);
    setPlanStatus(plan.status);
    setPlanFormError(null);
    setAiOptions([]);
    setAiError(null);
    setSelectedAiOptionIndex(null);
    setShowPlanForm(true);
  };

  const handleGenerateAiOptions = async () => {
    if (!auth.currentUser) {
      setAiError('Sesi login admin tidak ditemukan. Silakan masuk kembali.');
      return;
    }

    setGeneratingAi(true);
    setAiError(null);
    setPlanFormError(null);
    setSelectedAiOptionIndex(null);

    const requestAi = async (forceRefreshToken: boolean) => {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('AUTH_MISSING');
      }
      const idToken = await currentUser.getIdToken(forceRefreshToken);
      const topLowestIndicators =
        metrics.count > 0
          ? [...metrics.itemStats]
              .sort((a, b) => a.indexValue - b.indexValue)
              .slice(0, 3)
              .map((item) => ({
                number: item.number,
                text: item.text,
                indexValue: Number.isFinite(item.indexValue)
                  ? Number(item.indexValue.toFixed(2))
                  : 0,
              }))
          : [];

      const improvementComments = filteredResponses
        .map((r) => String(r.openQuestions?.improvements ?? '').trim())
        .filter((text) => text.length > 0)
        .slice(0, 10);

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 45000);
      try {
        return await fetch('/api/ai/follow-up-options', {
          method: 'POST',
          credentials: 'same-origin',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            aspect: planAspect.trim(),
            existingAction: planAction.trim(),
            lowestIndicators: topLowestIndicators,
            improvementComments,
          }),
        });
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    try {
      let response = await requestAi(false);
      if (response.status === 401 && auth.currentUser) {
        response = await requestAi(true);
      }

      const contentType = response.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = isJson
        ? ((await response.json().catch(() => ({}))) as {
            options?: AiFollowUpOption[];
            error?: string;
          })
        : {};

      if (!response.ok) {
        if (data.error) {
          setAiError(data.error);
          return;
        }
        if (response.status === 404 || response.status === 405) {
          const host = typeof window !== 'undefined' ? window.location.hostname : '';
          setAiError(
            `Endpoint AI (/api/ai/follow-up-options) belum aktif di "${host}" (kode ${response.status}). Silakan sinkronkan dan deploy ulang versi terbaru proyek ini ke Vercel (atau buka lewat tautan aplikasi utama).`
          );
          return;
        }
        setAiError(
          `Gagal menyusun opsi tindak lanjut dengan AI (kode ${response.status}). Silakan coba lagi.`
        );
        return;
      }

      if (!isJson) {
        setAiError(
          'Server mengembalikan halaman non-JSON (kemungkinan sesi preview perlu dimuat ulang atau alamat ini tidak menjalankan server AI). Muat ulang halaman lalu coba kembali.'
        );
        return;
      }

      const validOptions = Array.isArray(data.options) ? data.options : [];
      if (validOptions.length === 0) {
        setAiError('AI tidak mengembalikan opsi yang valid. Silakan coba lagi.');
        return;
      }

      setAiOptions(validOptions);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setAiError('Waktu permintaan ke layanan AI habis. Silakan coba klik Generate AI kembali.');
      } else if (error instanceof Error && error.message === 'AUTH_MISSING') {
        setAiError('Sesi login admin tidak ditemukan. Silakan masuk kembali.');
      } else {
        setAiError(
          'Tidak dapat terhubung ke layanan AI. Periksa koneksi internet atau muat ulang halaman lalu coba lagi.'
        );
      }
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleApplyAiOption = (option: AiFollowUpOption, index: number) => {
    setPlanAspect(option.aspect);
    setPlanAction(option.actionPlan);
    setPlanPic(option.pic);
    setPlanTimeline(option.timeline);
    setSelectedAiOptionIndex(index);
    setPlanFormError(null);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const aspect = planAspect.trim().slice(0, 200);
    const actionPlan = planAction.trim().slice(0, 500);
    const pic = planPic.trim().slice(0, 150);
    const timeline = planTimeline.trim().slice(0, 100);

    if (
      aspect.length < 2 ||
      actionPlan.length < 2 ||
      pic.length < 2 ||
      timeline.length < 2
    ) {
      setPlanFormError(
        'Semua kolom rencana tindak lanjut wajib diisi minimal 2 karakter.'
      );
      return;
    }

    setSavingPlan(true);
    setPlanFormError(null);

    try {
      if (editingPlanId) {
        const path = `follow_up_plans/${editingPlanId}`;
        const existingPlan = followUpPlans.find((p) => p.id === editingPlanId);
        await updateDoc(doc(db, 'follow_up_plans', editingPlanId), {
          aspect,
          actionPlan,
          pic,
          timeline,
          status: planStatus,
          orderIndex: existingPlan?.orderIndex ?? 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        const nextOrder =
          followUpPlans.length > 0
            ? Math.max(...followUpPlans.map((p) => p.orderIndex)) + 1
            : 1;
        const docRef = doc(collection(db, 'follow_up_plans'));
        await setDoc(docRef, {
          aspect,
          actionPlan,
          pic,
          timeline,
          status: planStatus,
          orderIndex: nextOrder,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setShowPlanForm(false);
      await loadDashboardData();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.toLowerCase().includes('permission')) {
        handleFirestoreError(
          error,
          editingPlanId ? OperationType.UPDATE : OperationType.CREATE,
          editingPlanId ? `follow_up_plans/${editingPlanId}` : 'follow_up_plans'
        );
      }
      setPlanFormError('Gagal menyimpan rencana tindak lanjut.');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    const path = `follow_up_plans/${planId}`;
    try {
      await deleteDoc(doc(db, 'follow_up_plans', planId));
      setFollowUpPlans((prev) => prev.filter((p) => p.id !== planId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const shortSubtitle = settingsForm.shortSubtitle.trim().slice(0, 300);
    const introText = settingsForm.introText.trim().slice(0, 3000);
    const dateLabel = settingsForm.dateLabel.trim().slice(0, 120);
    const principalTitle = settingsForm.principalTitle.trim().slice(0, 150);
    const principalName = settingsForm.principalName.trim().slice(0, 150);
    const principalNip = settingsForm.principalNip.trim().slice(0, 60);

    if (
      shortSubtitle.length < 2 ||
      introText.length < 10 ||
      dateLabel.length < 2 ||
      principalTitle.length < 2
    ) {
      setSettingsMessage({
        type: 'error',
        text: 'Kalimat ringkas, teks pengantar resmi, tempat/tanggal, dan jabatan kepala sekolah wajib diisi.',
      });
      return;
    }

    setSavingSettings(true);
    setSettingsMessage(null);
    const path = 'survey_settings/default';

    try {
      await setDoc(doc(db, 'survey_settings', 'default'), {
        shortSubtitle,
        introText,
        dateLabel,
        principalTitle,
        principalName,
        principalNip,
        updatedAt: serverTimestamp(),
      });
      setSettingsForm({
        shortSubtitle,
        introText,
        dateLabel,
        principalTitle,
        principalName,
        principalNip,
      });
      setSettingsMessage({
        type: 'success',
        text: 'Perubahan pengantar, tanggal, dan identitas kepala sekolah berhasil disimpan.',
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.toLowerCase().includes('permission')) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
      setSettingsMessage({
        type: 'error',
        text: 'Gagal menyimpan pengaturan. Pastikan koneksi stabil lalu coba lagi.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleResetSettingsToDefault = () => {
    setSettingsForm(DEFAULT_SURVEY_SETTINGS);
    setSettingsMessage(null);
  };

  const handleExportCsv = () => {
    if (filteredResponses.length === 0) return;

    const escapeCsv = (val: string | number) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = [
      'ID',
      'Waktu Pengisian',
      'Nama Orang Tua/Wali',
      'Kelas Anak',
      'Hubungan',
      ...ALL_STATEMENTS.map((s) => `P${s.number}`),
      'Total Skor',
      'Skor Maksimal',
      'Indeks Individu',
      'Kepuasan Keseluruhan',
      'Bersedia Merekomendasikan',
      'Kelebihan',
      'Perlu Diperbaiki',
      'Harapan',
      'Saran',
    ];

    const rows = filteredResponses.map((r) => {
      const dateStr = r.createdAt
        ? new Intl.DateTimeFormat('id-ID', {
            dateStyle: 'short',
            timeStyle: 'short',
          }).format(r.createdAt)
        : '';
      const indIndex = ((r.totalScore / r.maxScore) * 100).toFixed(2);
      return [
        r.id,
        dateStr,
        r.respondentName || '(Anonim)',
        r.studentClass,
        r.relationship,
        ...ALL_STATEMENTS.map((s) => r.scores?.[s.key] ?? ''),
        r.totalScore,
        r.maxScore,
        indIndex,
        r.overallSatisfaction,
        r.wouldRecommend,
        r.openQuestions.strengths,
        r.openQuestions.improvements,
        r.openQuestions.expectations,
        r.openQuestions.suggestions,
      ]
        .map(escapeCsv)
        .join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Hasil-Survei-Kepuasan-UPT-SDN-029-Bentenna-2026-${selectedClass}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!authReady) {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-16 text-center">
        <p className="text-sm text-stone-600">Memeriksa sesi autentikasi...</p>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border border-stone-200 rounded-xl p-8 sm:p-10">
          <p className="text-xs tracking-widest uppercase text-stone-500">
            Dasbor Evaluasi Sekolah · {SCHOOL_INFO.shortName}
          </p>
          <h1 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold text-[#1C1917] [text-wrap:balance]">
            Masuk untuk Melihat Hasil Survei & Rencana Tindak Lanjut
          </h1>
          <p className="mt-3 text-sm sm:text-base text-stone-600 leading-relaxed">
            Demi menjaga kerahasiaan masukan dan identitas orang tua/wali murid, rekapitulasi hasil survei hanya dapat diakses menggunakan akun Google resmi sekolah ({SCHOOL_INFO.adminEmail}).
          </p>

          {authError && (
            <p className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {authError}
            </p>
          )}

          <div className="mt-7">
            <button
              type="button"
              onClick={handleSignIn}
              className="inline-flex items-center gap-2.5 px-5 py-3 bg-[#14532D] text-white text-sm font-semibold rounded-lg hover:bg-[#166534] transition-colors cursor-pointer min-h-[44px]"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              <span>Masuk dengan Google</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!isAuthorizedAdmin) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border border-stone-200 rounded-xl p-8">
          <p className="text-xs tracking-widest uppercase text-stone-500">
            Akses Terbatas
          </p>
          <h1 className="mt-2 font-serif text-2xl font-semibold text-[#1C1917]">
            Akun Tidak Memiliki Izin Admin
          </h1>
          <p className="mt-3 text-sm text-stone-600 leading-relaxed">
            Anda masuk sebagai <span className="font-mono text-[#1C1917]">{user.email}</span>. Rekapitulasi hasil survei hanya dapat dibuka oleh akun admin sekolah (<span className="font-mono text-[#1C1917]">{SCHOOL_INFO.adminEmail}</span>).
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-stone-300 bg-[#FBF9F5] text-[#1C1917] rounded-lg hover:bg-stone-100 transition-colors cursor-pointer min-h-[44px]"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Keluar & Ganti Akun</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  const lowestItems = [...metrics.itemStats]
    .sort((a, b) => a.indexValue - b.indexValue)
    .slice(0, 3);

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Header & Controls */}
      <div className="bg-white border border-stone-200 rounded-xl p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <p className="text-xs tracking-widest uppercase text-stone-500">
              Bagian G & H · Pengolahan Hasil Survei Tahun 2026
            </p>
            <h1 className="mt-1.5 font-serif text-2xl sm:text-3xl font-semibold text-[#1C1917]">
              Rekapitulasi Kepuasan Orang Tua/Wali Murid
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-stone-500">
              {SCHOOL_INFO.name} · Masuk sebagai {user.email}
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadDashboardData()}
              disabled={loadingData}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium border border-stone-300 bg-[#FBF9F5] text-[#1C1917] rounded-lg hover:bg-stone-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              <RefreshCw
                className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Muat Ulang</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredResponses.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium border border-stone-300 bg-[#FBF9F5] text-[#1C1917] rounded-lg hover:bg-stone-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Ekspor CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium bg-[#14532D] text-white rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>Cetak Laporan</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-stone-600 hover:text-[#1C1917] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Keluar</span>
            </button>
          </div>
        </div>

        {/* Class Filter Strip */}
        <div className="no-print mt-6 pt-5 border-t border-stone-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F4F0E8] rounded-lg">
            {['Semua', ...STUDENT_CLASSES].map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => setSelectedClass(cls)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedClass === cls
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-stone-600 hover:text-[#1C1917]'
                }`}
              >
                {cls === 'Semua' ? 'Semua Kelas' : cls}
              </button>
            ))}
          </div>

          {/* Sub-navigation Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F4F0E8] rounded-lg">
            {[
              { id: 'ringkasan', label: 'Ringkasan Indeks' },
              { id: 'butir', label: 'Analisis 25 Butir' },
              { id: 'masukan', label: 'Masukan & Data' },
              { id: 'rangkuman_masukan', label: 'Rangkuman Masukan' },
              { id: 'tindak_lanjut', label: 'Rencana Tindak Lanjut' },
              { id: 'pengaturan', label: 'Pengaturan Teks' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as AdminSubTab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[#14532D] text-white'
                    : 'text-stone-700 hover:text-[#1C1917]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {dataError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {dataError}
        </div>
      )}

      {/* KPI Strip (Full-width row) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-stone-500">Total Responden</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#1C1917] tabular-nums">
            {metrics.count}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {selectedClass === 'Semua' ? 'Seluruh kelas 1–6' : `Filter ${selectedClass}`}
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-stone-500">
            Indeks Kepuasan (Bagian G)
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#14532D] tabular-nums">
            {metrics.count > 0 ? metrics.satisfactionIndex.toFixed(2) : '—'}
          </p>
          <p className="mt-1 text-xs font-medium text-stone-700">
            {metrics.category ? `Kategori: ${metrics.category}` : 'Belum ada data'}
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-stone-500">
            Skor Diperoleh ÷ Maksimal
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#1C1917] tabular-nums">
            {metrics.totalScoreSum.toLocaleString('id-ID')} /{' '}
            {metrics.maxScoreSum.toLocaleString('id-ID')}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            25 butir × maks skor 5 per responden
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-stone-500">
            Bersedia Merekomendasikan
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#1C1917] tabular-nums">
            {metrics.count > 0 ? `${metrics.recommendRate.toFixed(1)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-stone-500 tabular-nums">
            {metrics.recommendYesCount} dari {metrics.count} menjawab Ya
          </p>
        </div>
      </div>

      {/* Empty State */}
      {!loadingData &&
        metrics.count === 0 &&
        activeTab !== 'tindak_lanjut' &&
        activeTab !== 'pengaturan' && (
        <div className="bg-white border border-stone-200 rounded-xl p-10 text-center">
          <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
            Belum Ada Jawaban Survei{selectedClass !== 'Semua' ? ` untuk ${selectedClass}` : ''}
          </h2>
          <p className="mt-2 text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
            Bagikan tautan survei kepada orang tua/wali murid melalui menu Bagikan Link. Jawaban yang masuk akan otomatis dihitung berdasarkan rumus Indeks Kepuasan Bagian G.
          </p>
        </div>
      )}

      {/* TAB 1: Ringkasan Indeks */}
      {activeTab === 'ringkasan' && metrics.count > 0 && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* 5 Dimensi Layanan */}
            <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-6 sm:p-7">
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                Indeks Kepuasan Per Aspek Layanan
              </h2>
              <p className="mt-1 text-xs text-stone-500">
                Dihitung dari rata-rata skor tiap dimensi pada Bagian D.
              </p>

              <div className="mt-6 space-y-5">
                {metrics.sectionStats.map((sec) => (
                  <div key={sec.id}>
                    <div className="flex items-baseline justify-between gap-4 text-sm">
                      <span className="font-medium text-[#1C1917]">{sec.title}</span>
                      <span className="font-mono text-xs sm:text-sm font-semibold text-[#14532D] tabular-nums whitespace-nowrap shrink-0">
                        {sec.indexValue.toFixed(2)} · {sec.category}
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 bg-stone-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#14532D] rounded-full"
                        style={{ width: `${Math.min(100, sec.indexValue)}%` }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-stone-500 font-mono tabular-nums">
                      Rata-rata skor: {sec.meanValue.toFixed(2)} / 5.00
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Bagian G Guideline Table */}
            <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-6 sm:p-7">
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                G. Pedoman Pengolahan Hasil Survei
              </h2>
              <p className="mt-2 font-mono text-xs bg-[#FBF9F5] border border-stone-200 rounded-lg p-3 text-[#1C1917]">
                Indeks Kepuasan = (Total Skor yang Diperoleh ÷ Total Skor Maksimal) × 100
              </p>

              <table className="mt-4 w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-[#14532D] text-white text-left">
                    <th className="px-3.5 py-2 font-medium rounded-tl-md">Nilai Indeks</th>
                    <th className="px-3.5 py-2 font-medium rounded-tr-md">Kategori</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 border-x border-b border-stone-200">
                  {INDEX_GUIDELINES.map((g) => {
                    const isCurrent = metrics.category === g.category;
                    return (
                      <tr
                        key={g.category}
                        className={isCurrent ? 'bg-[#14532D]/10 font-semibold' : ''}
                      >
                        <td className="px-3.5 py-2 font-mono tabular-nums text-[#1C1917]">
                          {g.range}
                        </td>
                        <td className="px-3.5 py-2 text-[#1C1917]">
                          {g.category}
                          {isCurrent ? ' (Capaian Saat Ini)' : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-stone-500 leading-relaxed">
                Catatan: Kategori tersebut merupakan pedoman internal yang diusulkan untuk evaluasi sekolah, bukan standar penilaian nasional.
              </p>
            </div>
          </div>

          {/* Sebaran Responden & Penilaian Umum */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white border border-stone-200 rounded-xl p-6">
              <h3 className="font-serif text-lg font-semibold text-[#1C1917]">
                Sebaran Kelas Anak
              </h3>
              <dl className="mt-4 divide-y divide-stone-100 text-sm">
                {STUDENT_CLASSES.map((cls) => {
                  const total = filteredResponses.filter(
                    (r) => r.studentClass === cls
                  ).length;
                  return (
                    <div
                      key={cls}
                      className="py-2 flex items-center justify-between"
                    >
                      <dt className="text-stone-700">{cls}</dt>
                      <dd className="font-mono font-medium text-[#1C1917] tabular-nums">
                        {total}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl p-6">
              <h3 className="font-serif text-lg font-semibold text-[#1C1917]">
                Hubungan Responden
              </h3>
              <dl className="mt-4 divide-y divide-stone-100 text-sm">
                {RELATIONSHIPS.map((rel) => {
                  const total = filteredResponses.filter(
                    (r) => r.relationship === rel
                  ).length;
                  return (
                    <div
                      key={rel}
                      className="py-2.5 flex items-center justify-between"
                    >
                      <dt className="text-stone-700">{rel}</dt>
                      <dd className="font-mono font-medium text-[#1C1917] tabular-nums">
                        {total}
                      </dd>
                    </div>
                  );
                })}
              </dl>

              <h3 className="mt-6 pt-4 border-t border-stone-200 font-serif text-lg font-semibold text-[#1C1917]">
                Kesediaan Rekomendasi (F.2)
              </h3>
              <dl className="mt-3 divide-y divide-stone-100 text-sm">
                {RECOMMEND_OPTIONS.map((opt) => {
                  const total = filteredResponses.filter(
                    (r) => r.wouldRecommend === opt
                  ).length;
                  return (
                    <div
                      key={opt}
                      className="py-2 flex items-center justify-between"
                    >
                      <dt className="text-stone-700">{opt}</dt>
                      <dd className="font-mono font-medium text-[#1C1917] tabular-nums">
                        {total}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl p-6">
              <h3 className="font-serif text-lg font-semibold text-[#1C1917]">
                Penilaian Umum (F.1)
              </h3>
              <dl className="mt-4 divide-y divide-stone-100 text-sm">
                {OVERALL_SATISFACTION_OPTIONS.map((opt) => {
                  const total = filteredResponses.filter(
                    (r) => r.overallSatisfaction === opt
                  ).length;
                  return (
                    <div
                      key={opt}
                      className="py-2.5 flex items-center justify-between"
                    >
                      <dt className="text-stone-700">{opt}</dt>
                      <dd className="font-mono font-medium text-[#1C1917] tabular-nums">
                        {total}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Analisis 25 Butir */}
      {activeTab === 'butir' && metrics.count > 0 && (
        <div className="space-y-6">
          <div className="bg-white border border-stone-200 rounded-xl p-6 sm:p-7">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-200">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                  Prioritas Peningkatan (3 Indikator Terendah)
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-stone-600">
                  Klik "Buat Tindak Lanjut" untuk menambahkan indikator ke Bagian H.
                </p>
              </div>
            </div>

            <div className="mt-4 divide-y divide-stone-200">
              {lowestItems.map((item) => (
                <div
                  key={item.key}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <span className="font-mono text-sm font-semibold text-[#14532D] tabular-nums shrink-0">
                      #{String(item.number).padStart(2, '0')}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-[#1C1917]">
                        {item.text}
                      </p>
                      <p className="mt-1 font-mono text-xs text-stone-500 tabular-nums">
                        Indeks {item.indexValue.toFixed(2)} · Rata-rata {item.meanValue.toFixed(2)} / 5.00 · {item.category}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('tindak_lanjut');
                      handleOpenNewPlan(item.text);
                    }}
                    className="no-print px-3.5 py-2 text-xs font-medium border border-stone-300 bg-[#FBF9F5] text-[#1C1917] rounded-lg hover:border-[#14532D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Buat Tindak Lanjut
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-stone-200">
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                Rincian Skor Seluruh 25 Pernyataan
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-[#14532D] text-white text-left">
                    <th className="px-4 py-3 font-medium w-14">No.</th>
                    <th className="px-4 py-3 font-medium">Pernyataan Survei</th>
                    <th className="px-4 py-3 font-medium text-right w-28">Rata-rata</th>
                    <th className="px-4 py-3 font-medium text-right w-28">Indeks</th>
                    <th className="px-4 py-3 font-medium w-36">Kategori</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {metrics.itemStats.map((item) => (
                    <tr key={item.key} className="hover:bg-[#FBF9F5]">
                      <td className="px-4 py-3 font-mono text-stone-600 tabular-nums">
                        {item.number}
                      </td>
                      <td className="px-4 py-3 text-[#1C1917]">{item.text}</td>
                      <td className="px-4 py-3 font-mono text-right text-[#1C1917] tabular-nums">
                        {item.meanValue.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 font-mono text-right font-semibold text-[#14532D] tabular-nums">
                        {item.indexValue.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-stone-700">{item.category}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Masukan Terbuka & Daftar Responden */}
      {activeTab === 'masukan' && metrics.count > 0 && (
        <div className="space-y-6">
          <div className="bg-white border border-stone-200 rounded-xl p-6 sm:p-7">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-200">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                  Jawaban Pertanyaan Terbuka (Bagian E)
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-stone-600">
                  Kumpulan masukan kualitatif dari orang tua dan wali murid.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F4F0E8] rounded-lg">
                {[
                  { key: 'strengths', label: '1. Kelebihan' },
                  { key: 'improvements', label: '2. Perlu Diperbaiki' },
                  { key: 'expectations', label: '3. Harapan' },
                  { key: 'suggestions', label: '4. Saran' },
                ].map((q) => (
                  <button
                    key={q.key}
                    type="button"
                    onClick={() =>
                      setOpenQuestionTab(
                        q.key as
                          | 'strengths'
                          | 'improvements'
                          | 'expectations'
                          | 'suggestions'
                      )
                    }
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      openQuestionTab === q.key
                        ? 'bg-white text-[#1C1917] shadow-xs'
                        : 'text-stone-600 hover:text-[#1C1917]'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4">
              <p className="text-sm font-medium text-[#14532D] mb-4">
                {OPEN_QUESTIONS.find((q) => q.key === openQuestionTab)?.label}
              </p>

              {(() => {
                const entries = filteredResponses.filter(
                  (r) => r.openQuestions[openQuestionTab].trim().length > 0
                );
                if (entries.length === 0) {
                  return (
                    <p className="py-8 text-center text-sm text-stone-500">
                      Belum ada jawaban tertulis pada pertanyaan ini.
                    </p>
                  );
                }
                return (
                  <div className="divide-y divide-stone-200">
                    {entries.map((entry) => (
                      <div key={entry.id} className="py-4">
                        <p className="text-sm text-[#1C1917] leading-relaxed">
                          "{entry.openQuestions[openQuestionTab]}"
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                          <span>{entry.respondentName || 'Responden Anonim'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.relationship}</span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.studentClass}</span>
                          {entry.createdAt && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {new Intl.DateTimeFormat('id-ID', {
                                  dateStyle: 'medium',
                                }).format(entry.createdAt)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Individual Responses Table */}
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-stone-200">
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                Daftar Responden Masuk
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-[#14532D] text-white text-left">
                    <th className="px-4 py-3 font-medium">Waktu</th>
                    <th className="px-4 py-3 font-medium">Nama Orang Tua/Wali</th>
                    <th className="px-4 py-3 font-medium">Kelas</th>
                    <th className="px-4 py-3 font-medium">Hubungan</th>
                    <th className="px-4 py-3 font-medium text-right">Skor</th>
                    <th className="px-4 py-3 font-medium">Penilaian Umum</th>
                    <th className="no-print px-4 py-3 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {filteredResponses.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FBF9F5]">
                      <td className="px-4 py-3 font-mono text-xs text-stone-600 tabular-nums whitespace-nowrap">
                        {r.createdAt
                          ? new Intl.DateTimeFormat('id-ID', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            }).format(r.createdAt)
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-[#1C1917]">
                        {r.respondentName || 'Anonim'}
                      </td>
                      <td className="px-4 py-3 text-stone-700 whitespace-nowrap">
                        {r.studentClass}
                      </td>
                      <td className="px-4 py-3 text-stone-700 whitespace-nowrap">
                        {r.relationship}
                      </td>
                      <td className="px-4 py-3 font-mono text-right font-medium text-[#1C1917] tabular-nums whitespace-nowrap">
                        {r.totalScore}/{r.maxScore}
                      </td>
                      <td className="px-4 py-3 text-stone-700 whitespace-nowrap">
                        {r.overallSatisfaction}
                      </td>
                      <td className="no-print px-4 py-3 text-right whitespace-nowrap">
                        {confirmDeleteResponseId === r.id ? (
                          <span className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleDeleteResponse(r.id)}
                              className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteResponseId(null)}
                              className="text-xs text-stone-500 hover:underline cursor-pointer"
                            >
                              Batal
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteResponseId(r.id)}
                            aria-label="Hapus respons"
                            className="p-1.5 text-stone-400 hover:text-red-700 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: Rangkuman & Skala Prioritas Masukan */}
      {activeTab === 'rangkuman_masukan' && (
        <FeedbackSummaryPanel
          responses={filteredResponses}
          selectedClass={selectedClass}
          settings={settingsForm}
          onCreateFollowUp={(prefillAspect) => {
            setActiveTab('tindak_lanjut');
            handleOpenNewPlan(prefillAspect);
          }}
        />
      )}

      {/* TAB 4: Bagian H. Rencana Tindak Lanjut */}
      {activeTab === 'tindak_lanjut' && (
        <div className="bg-white border border-stone-200 rounded-xl p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-200">
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                H. Rencana Tindak Lanjut
              </h2>
              <p className="mt-1 text-sm text-stone-600 max-w-2xl">
                Hasil survei dianalisis untuk mengidentifikasi aspek pelayanan yang telah berjalan baik dan aspek yang masih perlu ditingkatkan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleOpenNewPlan()}
              className="no-print inline-flex items-center gap-2 px-4 py-2.5 bg-[#14532D] text-white text-sm font-medium rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Tambah Rencana</span>
            </button>
          </div>

          {showPlanForm && (
            <form
              onSubmit={handleSavePlan}
              className="mt-6 p-5 sm:p-6 bg-[#FBF9F5] border border-stone-200 rounded-xl space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-serif text-lg font-semibold text-[#1C1917]">
                  {editingPlanId ? 'Edit Rencana Tindak Lanjut' : 'Tambah Rencana Tindak Lanjut'}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleGenerateAiOptions()}
                    disabled={generatingAi}
                    className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-[#14532D]/35 text-[#14532D] text-xs sm:text-sm font-medium rounded-lg hover:bg-[#14532D]/5 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
                  >
                    {generatingAi ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Menyusun Opsi...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span>{aiOptions.length > 0 ? 'Generate Ulang AI' : 'Generate AI'}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPlanForm(false);
                      setAiOptions([]);
                      setAiError(null);
                      setSelectedAiOptionIndex(null);
                    }}
                    aria-label="Tutup formulir"
                    className="p-1.5 text-stone-500 hover:text-[#1C1917] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <p className="text-xs text-stone-600">
                Klik <span className="font-medium text-[#14532D]">Generate AI</span> untuk mendapatkan 3 opsi rekomendasi berdasarkan aspek yang Anda ketik{metrics.count > 0 ? ', indikator survei terendah, dan masukan orang tua' : ''}. Semua hasil tetap dapat diedit sebelum disimpan.
              </p>

              {aiError && (
                <div
                  role="alert"
                  className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700"
                >
                  {aiError}
                </div>
              )}

              {aiOptions.length > 0 && (
                <div className="p-4 bg-white border border-[#14532D]/20 rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#14532D]">
                      Pilih salah satu opsi AI untuk diisikan ke formulir (dapat diedit kembali):
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setAiOptions([]);
                        setSelectedAiOptionIndex(null);
                      }}
                      className="text-xs text-stone-500 hover:text-[#1C1917] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Tutup Opsi
                    </button>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                    {aiOptions.map((opt, idx) => {
                      const isSelected = selectedAiOptionIndex === idx;
                      return (
                        <div
                          key={`${opt.title}-${idx}`}
                          className={`p-3.5 rounded-lg border flex flex-col justify-between gap-3 transition-colors ${
                            isSelected
                              ? 'bg-[#EEF6F1] border-[#14532D]'
                              : 'bg-[#FBF9F5] border-stone-200 hover:border-[#14532D]/50'
                          }`}
                        >
                          <div className="space-y-1.5 text-xs">
                            <p className="font-semibold text-[#14532D]">
                              {opt.title}
                            </p>
                            <p className="font-medium text-[#1C1917] leading-snug">
                              {opt.aspect}
                            </p>
                            <p className="text-stone-700 leading-relaxed">
                              {opt.actionPlan}
                            </p>
                            <p className="pt-1 text-stone-500">
                              {opt.pic} · {opt.timeline}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleApplyAiOption(opt, idx)}
                            className={`w-full px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
                              isSelected
                                ? 'bg-[#14532D] text-white border-[#14532D]'
                                : 'bg-white text-[#14532D] border-[#14532D]/30 hover:bg-[#14532D] hover:text-white'
                            }`}
                          >
                            {isSelected ? 'Opsi Digunakan' : 'Gunakan Opsi Ini'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {planFormError && (
                <p className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {planFormError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-700">
                    Aspek yang perlu ditingkatkan
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={planAspect}
                    onChange={(e) => setPlanAspect(e.target.value)}
                    placeholder="Contoh: Kebersihan fasilitas sanitasi dan toilet sekolah"
                    className="mt-1.5 w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-lg text-sm text-[#1C1917]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-700">
                    Rencana tindak lanjut
                  </label>
                  <textarea
                    rows={2}
                    required
                    maxLength={500}
                    value={planAction}
                    onChange={(e) => setPlanAction(e.target.value)}
                    placeholder="Contoh: Penjadwalan piket kebersihan rutin dan perbaikan saluran air toilet murid"
                    className="mt-1.5 w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-lg text-sm text-[#1C1917]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700">
                    Penanggung jawab
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={150}
                    value={planPic}
                    onChange={(e) => setPlanPic(e.target.value)}
                    placeholder="Contoh: Wakasek Sarpras / Penjaga Sekolah"
                    className="mt-1.5 w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-lg text-sm text-[#1C1917]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700">
                    Waktu pelaksanaan & evaluasi
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={planTimeline}
                    onChange={(e) => setPlanTimeline(e.target.value)}
                    placeholder="Contoh: Januari – Maret 2027"
                    className="mt-1.5 w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-lg text-sm text-[#1C1917]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700">
                    Status
                  </label>
                  <select
                    value={planStatus}
                    onChange={(e) => setPlanStatus(e.target.value as FollowUpStatus)}
                    className="mt-1.5 w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-lg text-sm text-[#1C1917]"
                  >
                    {FOLLOW_UP_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowPlanForm(false)}
                  className="px-4 py-2 text-sm font-medium text-stone-600 hover:text-[#1C1917] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#14532D] text-white text-sm font-medium rounded-lg hover:bg-[#166534] disabled:opacity-60 cursor-pointer"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>{savingPlan ? 'Menyimpan...' : 'Simpan Rencana'}</span>
                </button>
              </div>
            </form>
          )}

          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-[#14532D] text-white text-left">
                  <th className="px-4 py-3 font-medium w-12">No.</th>
                  <th className="px-4 py-3 font-medium">Aspek yang perlu ditingkatkan</th>
                  <th className="px-4 py-3 font-medium">Rencana tindak lanjut</th>
                  <th className="px-4 py-3 font-medium">Penanggung jawab</th>
                  <th className="px-4 py-3 font-medium">Waktu</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="no-print px-4 py-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 border-x border-b border-stone-200">
                {followUpPlans.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-stone-500"
                    >
                      Belum ada rencana tindak lanjut yang dicatat. Klik "Tambah Rencana" untuk menyusun tindak lanjut hasil survei.
                    </td>
                  </tr>
                ) : (
                  followUpPlans.map((plan, idx) => (
                    <tr key={plan.id} className="hover:bg-[#FBF9F5]">
                      <td className="px-4 py-3 font-mono tabular-nums text-stone-600">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#1C1917]">
                        {plan.aspect}
                      </td>
                      <td className="px-4 py-3 text-stone-700">{plan.actionPlan}</td>
                      <td className="px-4 py-3 text-stone-700">{plan.pic}</td>
                      <td className="px-4 py-3 text-stone-700 whitespace-nowrap">
                        {plan.timeline}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#14532D] whitespace-nowrap">
                        {plan.status}
                      </td>
                      <td className="no-print px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditPlan(plan)}
                            aria-label="Edit rencana"
                            className="p-1.5 text-stone-500 hover:text-[#14532D] cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeletePlan(plan.id)}
                            aria-label="Hapus rencana"
                            className="p-1.5 text-stone-400 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: Pengaturan Kalimat Pengantar, Tanggal & Identitas Kepala Sekolah */}
      {activeTab === 'pengaturan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-6 sm:p-7 space-y-5"
          >
            <div className="pb-4 border-b border-stone-200">
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                Pengaturan Pengantar, Tanggal & Kepala Sekolah
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                Ubah teks pengantar survei, tempat dan tanggal surat, serta nama/NIP kepala sekolah yang tampil di formulir survei dan laporan cetak.
              </p>
            </div>

            {settingsMessage && (
              <div
                role="status"
                className={`p-3.5 rounded-lg border text-sm ${
                  settingsMessage.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {settingsMessage.text}
              </div>
            )}

            <div>
              <label
                htmlFor="setting-short-subtitle"
                className="block text-xs font-medium text-stone-700"
              >
                Kalimat Ringkas di Kartu Judul Formulir
              </label>
              <textarea
                id="setting-short-subtitle"
                rows={2}
                required
                maxLength={300}
                value={settingsForm.shortSubtitle}
                onChange={(e) =>
                  setSettingsForm((prev) => ({
                    ...prev,
                    shortSubtitle: e.target.value,
                  }))
                }
                className="mt-1.5 w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-stone-300 rounded-lg text-sm text-[#1C1917]"
              />
            </div>

            <div>
              <label
                htmlFor="setting-intro-text"
                className="block text-xs font-medium text-stone-700"
              >
                Kalimat Pengantar Resmi (Bagian A)
              </label>
              <textarea
                id="setting-intro-text"
                rows={6}
                required
                maxLength={3000}
                value={settingsForm.introText}
                onChange={(e) =>
                  setSettingsForm((prev) => ({
                    ...prev,
                    introText: e.target.value,
                  }))
                }
                className="mt-1.5 w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-stone-300 rounded-lg text-sm text-[#1C1917] leading-relaxed"
              />
              <p className="mt-1 text-xs text-stone-500">
                Pisahkan paragraf dengan baris baru (Enter).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="setting-date-label"
                  className="block text-xs font-medium text-stone-700"
                >
                  Tempat & Tanggal
                </label>
                <input
                  id="setting-date-label"
                  type="text"
                  required
                  maxLength={120}
                  value={settingsForm.dateLabel}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({
                      ...prev,
                      dateLabel: e.target.value,
                    }))
                  }
                  placeholder="Contoh: Bentenna, Desember 2026"
                  className="mt-1.5 w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-stone-300 rounded-lg text-sm text-[#1C1917]"
                />
              </div>

              <div>
                <label
                  htmlFor="setting-principal-title"
                  className="block text-xs font-medium text-stone-700"
                >
                  Jabatan Penandatangan
                </label>
                <input
                  id="setting-principal-title"
                  type="text"
                  required
                  maxLength={150}
                  value={settingsForm.principalTitle}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({
                      ...prev,
                      principalTitle: e.target.value,
                    }))
                  }
                  placeholder="Contoh: Kepala UPT SD Negeri 029 Bentenna"
                  className="mt-1.5 w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-stone-300 rounded-lg text-sm text-[#1C1917]"
                />
              </div>

              <div>
                <label
                  htmlFor="setting-principal-name"
                  className="block text-xs font-medium text-stone-700"
                >
                  Nama Kepala Sekolah
                </label>
                <input
                  id="setting-principal-name"
                  type="text"
                  maxLength={150}
                  value={settingsForm.principalName}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({
                      ...prev,
                      principalName: e.target.value,
                    }))
                  }
                  placeholder="Contoh: Hj. Hasnah, S.Pd., M.Pd."
                  className="mt-1.5 w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-stone-300 rounded-lg text-sm text-[#1C1917]"
                />
              </div>

              <div>
                <label
                  htmlFor="setting-principal-nip"
                  className="block text-xs font-medium text-stone-700"
                >
                  NIP Kepala Sekolah (opsional)
                </label>
                <input
                  id="setting-principal-nip"
                  type="text"
                  maxLength={60}
                  value={settingsForm.principalNip}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({
                      ...prev,
                      principalNip: e.target.value,
                    }))
                  }
                  placeholder="Contoh: NIP. 19720514 199603 2 004"
                  className="mt-1.5 w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-stone-300 rounded-lg text-sm text-[#1C1917]"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleResetSettingsToDefault}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-stone-600 hover:text-[#1C1917] cursor-pointer"
              >
                Kembalikan ke Teks Bawaan
              </button>
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#14532D] text-white text-sm font-semibold rounded-lg hover:bg-[#166534] disabled:opacity-60 cursor-pointer min-h-[42px]"
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
              </button>
            </div>
          </form>

          {/* Live Preview */}
          <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-6 sm:p-7">
            <p className="text-xs font-medium tracking-widest uppercase text-stone-500">
              Pratinjau Tampilan Formulir
            </p>
            <h3 className="mt-1 font-serif text-lg font-semibold text-[#1C1917]">
              Survei Kepuasan Orang Tua/Wali Murid Tahun 2026
            </h3>
            <p className="mt-2 text-sm text-stone-600 leading-relaxed">
              {settingsForm.shortSubtitle}
            </p>

            <div className="mt-5 pt-5 border-t border-stone-200 space-y-2.5 text-xs sm:text-sm text-stone-700 leading-relaxed">
              {settingsForm.introText
                .split(/\n+/)
                .map((line) => line.trim())
                .filter(Boolean)
                .map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
            </div>

            <div className="mt-6 pt-4 border-t border-stone-100 text-sm text-[#1C1917]">
              <p className="font-medium">{settingsForm.dateLabel}</p>
              <p className="text-stone-600">{settingsForm.principalTitle}</p>
              {settingsForm.principalName.trim() ? (
                <p className="mt-6 font-semibold underline underline-offset-4">
                  {settingsForm.principalName}
                </p>
              ) : (
                <p className="mt-6 text-stone-400">(........................................)</p>
              )}
              {settingsForm.principalNip.trim() && (
                <p className="text-xs font-mono text-stone-600">
                  {settingsForm.principalNip}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Printable Official Signature Block (visible on print) */}
      <div className="hidden print:flex justify-end pt-8 pr-6">
        <div className="text-sm text-[#1C1917]">
          <p>{settingsForm.dateLabel}</p>
          <p>{settingsForm.principalTitle}</p>
          <p className="mt-12 font-semibold underline underline-offset-4">
            {settingsForm.principalName.trim() || '(........................................)'}
          </p>
          {settingsForm.principalNip.trim() && (
            <p className="text-xs font-mono">{settingsForm.principalNip}</p>
          )}
        </div>
      </div>
    </section>
  );
}
