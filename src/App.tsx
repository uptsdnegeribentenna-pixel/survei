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
      <div className="min-h-screen flex flex-col bg-[#FBF9F5] text-[#1C1917]">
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

        <footer className="no-print border-t border-stone-200 bg-[#FBF9F5] py-6 px-4 sm:px-6 mt-12">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-stone-500">
            <p>
              {SCHOOL_INFO.shortName} · {SCHOOL_INFO.address}
            </p>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => handleChangeView('share')}
                className="hover:text-[#1C1917] transition-colors cursor-pointer"
              >
                Bagikan Link Survei
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => handleChangeView('admin')}
                className="hover:text-[#1C1917] transition-colors cursor-pointer"
              >
                Dasbor Sekolah
              </button>
            </div>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
