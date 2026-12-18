import { MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ShareLinkPanel } from './components/ShareLinkPanel';
import { SurveyForm } from './components/SurveyForm';
import { AppView, TopBar } from './components/TopBar';
import { SCHOOL_INFO } from './data/surveyInstrument';

function getInitialView(): AppView {
  if (typeof window === 'undefined') return 'survey';
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  if (view === 'share' || view === 'admin') return view;
  return 'survey';
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>(getInitialView);
  const surveyUrl =
    typeof window !== 'undefined' ? window.location.origin : '';

  const handleChangeView = (view: AppView) => {
    setActiveView(view);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (view === 'survey') {
        url.searchParams.delete('view');
      } else {
        url.searchParams.set('view', view);
      }
      window.history.replaceState({}, '', url.toString());
    }
  };

  useEffect(() => {
    const onPopState = () => setActiveView(getInitialView());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#E9F2EC] text-[#1C1917]">
        <TopBar
          activeView={activeView}
          onChangeView={handleChangeView}
          surveyUrl={surveyUrl}
        />

        <main className="flex-1">
          {activeView === 'survey' && <SurveyForm />}
          {activeView === 'share' && (
            <ShareLinkPanel
              surveyUrl={surveyUrl}
              onOpenSurvey={() => handleChangeView('survey')}
            />
          )}
          {activeView === 'admin' && <AdminDashboard />}
        </main>

        {/* Emerald & Gold Curved School Footer */}
        <footer className="no-print relative mt-8 overflow-hidden bg-gradient-to-r from-[#064024] via-[#0B5D34] to-[#15803D] text-white">
          <svg
            aria-hidden="true"
            viewBox="0 0 1440 56"
            preserveAspectRatio="none"
            className="block w-full h-7 sm:h-10"
          >
            <path
              d="M0,0 L1440,0 L1440,34 C1040,6 420,54 0,20 Z"
              fill="#E9F2EC"
            />
            <path
              d="M0,20 C420,54 1040,6 1440,34 L1440,42 C1040,14 420,62 0,28 Z"
              fill="#EAB308"
            />
          </svg>

          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-full bg-white border-2 border-[#FACC15]/80 p-1 flex items-center justify-center shrink-0 shadow-xs">
                <img
                  src={SCHOOL_INFO.logoPath}
                  alt="Lambang UPT SD Negeri 029 Bentenna"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <p className="font-serif text-base sm:text-lg font-semibold leading-tight text-white">
                  {SCHOOL_INFO.shortName}
                </p>
                <p className="text-xs sm:text-sm italic text-[#FDE047]">
                  Mendidik Dengan Hati
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:items-end gap-1.5 text-xs sm:text-sm text-white/90">
              <div className="inline-flex items-center gap-1.5 font-medium">
                <span>Baebunta, Luwu Utara</span>
                <MapPin className="w-4 h-4 text-[#FDE047]" aria-hidden="true" />
              </div>
              <div className="flex items-center gap-3 text-xs text-white/80">
                <button
                  type="button"
                  onClick={() => handleChangeView('share')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Bagikan Link Survei
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => handleChangeView('admin')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Dasbor Sekolah
                </button>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
