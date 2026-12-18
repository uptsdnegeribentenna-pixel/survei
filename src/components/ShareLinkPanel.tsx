import { Check, Copy, Download, ExternalLink, Printer } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { useRef, useState } from 'react';
import { SCHOOL_INFO } from '../data/surveyInstrument';

interface ShareLinkPanelProps {
  surveyUrl: string;
  onOpenSurvey: () => void;
}

export function ShareLinkPanel({ surveyUrl, onOpenSurvey }: ShareLinkPanelProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const qrWrapperRef = useRef<HTMLDivElement>(null);

  const whatsappBroadcastText = `Yth. Bapak/Ibu Orang Tua/Wali Murid
${SCHOOL_INFO.shortName}

Dalam rangka meningkatkan kualitas pelayanan pendidikan di ${SCHOOL_INFO.shortName}, kami mengundang Bapak/Ibu untuk berpartisipasi mengisi *Survei Kepuasan Orang Tua/Wali Murid Tahun 2026*.

Identitas responden tidak wajib dicantumkan. Penilaian, masukan, dan saran Bapak/Ibu akan menjadi bahan evaluasi perbaikan mutu layanan sekolah.

Silakan isi survei melalui tautan resmi berikut:
${surveyUrl}

Atas partisipasi dan kerja sama Bapak/Ibu, kami ucapkan terima kasih.

Hormat kami,
Kepala ${SCHOOL_INFO.shortName}`;

  const copyText = async (text: string, type: 'link' | 'message') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    if (type === 'link') {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } else {
      setCopiedMessage(true);
      window.setTimeout(() => setCopiedMessage(false), 2200);
    }
  };

  const handleDownloadQR = () => {
    const canvas = qrWrapperRef.current?.querySelector('canvas');
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = url;
    link.download = 'QR-Survei-Kepuasan-UPT-SDN-029-Bentenna-2026.png';
    link.click();
  };

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-12">
      <div className="mb-8 pb-6 border-b border-stone-200">
        <p className="text-xs tracking-widest uppercase text-stone-500">
          Distribusi Tautan Survei · Tahun 2026
        </p>
        <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold text-[#1C1917] [text-wrap:balance]">
          Bagikan Link Survei ke Orang Tua dan Wali Murid
        </h1>
        <p className="mt-3 text-base text-stone-600 max-w-2xl leading-relaxed">
          Gunakan tautan resmi, pesan pengantar grup WhatsApp paguyuban kelas, atau kode QR berikut agar orang tua/wali murid dapat mengisi kuesioner langsung dari ponsel tanpa perlu login.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Official URL Card */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 sm:p-7">
            <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
              Tautan Resmi Survei Online
            </h2>
            <p className="mt-1.5 text-sm text-stone-600">
              Tautan ini membuka langsung formulir survei untuk diisi orang tua atau wali murid.
            </p>

            <div className="mt-4 flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                readOnly
                value={surveyUrl}
                aria-label="Tautan resmi survei"
                onClick={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 px-3.5 py-2.5 bg-[#FBF9F5] border border-stone-300 rounded-lg font-mono text-xs sm:text-sm text-[#1C1917] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D]"
              />
              <button
                type="button"
                onClick={() => copyText(surveyUrl, 'link')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#14532D] text-white text-sm font-medium rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Tautan Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Salin Link</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-4 pt-4 border-t border-stone-200/80 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onOpenSurvey}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#14532D] hover:underline cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
                <span>Pratinjau Formulir Survei</span>
              </button>
            </div>
          </div>

          {/* WhatsApp Broadcast Template */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                  Templat Pesan Grup WhatsApp
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  Siap dibagikan ke grup paguyuban Kelas 1 sampai Kelas 6.
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText(whatsappBroadcastText, 'message')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-stone-300 bg-[#FBF9F5] text-[#1C1917] rounded-lg hover:bg-stone-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
              >
                {copiedMessage ? (
                  <>
                    <Check className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                    <span>Pesan Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Salin Pesan</span>
                  </>
                )}
              </button>
            </div>

            <pre className="mt-4 p-4 bg-[#FBF9F5] border border-stone-200 rounded-lg text-xs sm:text-sm text-stone-800 whitespace-pre-wrap font-sans leading-relaxed">
              {whatsappBroadcastText}
            </pre>
          </div>
        </div>

        {/* Printable QR Card */}
        <div className="lg:col-span-5">
          <div className="bg-white border border-stone-200 rounded-xl p-6 sm:p-8 text-center print-break-inside-avoid">
            <div className="w-16 h-16 mx-auto mb-3 flex items-center justify-center">
              <img
                src={SCHOOL_INFO.logoPath}
                alt="Lambang UPT SD Negeri 029 Bentenna"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <p className="text-xs font-medium tracking-widest uppercase text-stone-500">
              {SCHOOL_INFO.government}
            </p>
            <h2 className="mt-1 font-serif text-xl font-semibold text-[#14532D]">
              {SCHOOL_INFO.name}
            </h2>
            <p className="mt-1 text-xs text-stone-600">{SCHOOL_INFO.address}</p>

            <div className="my-6 py-6 border-y border-stone-200 flex flex-col items-center">
              <div
                ref={qrWrapperRef}
                className="p-4 bg-white border border-stone-200 rounded-xl inline-block"
              >
                <QRCodeCanvas
                  value={surveyUrl}
                  size={200}
                  level="M"
                  fgColor="#14532D"
                  bgColor="#FFFFFF"
                />
              </div>
              <p className="mt-4 text-sm font-medium text-[#1C1917]">
                Pindai Kode QR untuk Mengisi Survei 2026
              </p>
              <p className="mt-1 text-xs text-stone-500 max-w-xs">
                Arahkan kamera ponsel atau pemindai QR ke gambar di atas untuk membuka formulir survei kepuasan orang tua/wali murid.
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleDownloadQR}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#14532D] text-white rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Unduh QR</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-stone-300 bg-[#FBF9F5] text-[#1C1917] rounded-lg hover:bg-stone-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                <span>Cetak Poster QR</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
