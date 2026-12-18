import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { SCHOOL_INFO } from '../data/surveyInstrument';

export type AppView = 'survey' | 'share' | 'admin';

interface TopBarProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  surveyUrl: string;
}

export function TopBar({ activeView, onChangeView, surveyUrl }: TopBarProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(surveyUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      const input = document.createElement('input');
      input.value = surveyUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <header className="no-print bg-white border-b border-emerald-950/10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onChangeView('survey')}
          className="font-serif text-base sm:text-lg font-semibold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0 hover:text-[#0B5D34] transition-colors cursor-pointer text-left"
        >
          UPT SD Negeri 029 Bentenna
        </button>

        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600"
        >
          <button
            type="button"
            onClick={() => onChangeView('survey')}
            className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'survey'
                ? 'border-[#0B5D34] text-[#0B5D34] font-semibold'
                : 'border-transparent hover:text-[#1C1917]'
            }`}
          >
            Formulir Survei
          </button>
          <button
            type="button"
            onClick={() => onChangeView('share')}
            className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'share'
                ? 'border-[#0B5D34] text-[#0B5D34] font-semibold'
                : 'border-transparent hover:text-[#1C1917]'
            }`}
          >
            Bagikan Link
          </button>
          <button
            type="button"
            onClick={() => onChangeView('admin')}
            className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'admin'
                ? 'border-[#0B5D34] text-[#0B5D34] font-semibold'
                : 'border-transparent hover:text-[#1C1917]'
            }`}
          >
            Dasbor Hasil
          </button>
          <a
            href={SCHOOL_INFO.pdfPath}
            target="_blank"
            rel="noopener noreferrer"
            className="py-1.5 border-b-2 border-transparent hover:text-[#1C1917] transition-colors whitespace-nowrap shrink-0"
          >
            Dokumen Asli
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium bg-[#0B5D34] text-white rounded-lg hover:bg-[#094828] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Link Disalin</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Salin Link</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <div className="md:hidden border-t border-stone-200/70 px-4 py-2 flex items-center justify-between gap-2 overflow-x-auto bg-white">
        <button
          type="button"
          onClick={() => onChangeView('survey')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === 'survey'
              ? 'bg-[#0B5D34] text-white'
              : 'text-stone-700 hover:bg-stone-100'
          }`}
        >
          Formulir Survei
        </button>
        <button
          type="button"
          onClick={() => onChangeView('share')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === 'share'
              ? 'bg-[#0B5D34] text-white'
              : 'text-stone-700 hover:bg-stone-100'
          }`}
        >
          Bagikan Link
        </button>
        <button
          type="button"
          onClick={() => onChangeView('admin')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === 'admin'
              ? 'bg-[#0B5D34] text-white'
              : 'text-stone-700 hover:bg-stone-100'
          }`}
        >
          Dasbor Hasil
        </button>
      </div>
    </header>
  );
}
