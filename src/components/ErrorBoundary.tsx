import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Terjadi kesalahan pada aplikasi.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage =
        'Terjadi kendala saat memuat atau menyimpan data. Silakan muat ulang halaman.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          if (String(parsed.error).toLowerCase().includes('permission')) {
            friendlyMessage =
              'Akses ditolak oleh aturan keamanan database. Pastikan Anda masuk dengan akun admin sekolah yang berwenang.';
          } else {
            friendlyMessage = parsed.error;
          }
        }
      } catch {
        // Not JSON, keep friendly message
      }

      return (
        <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-stone-200 rounded-xl p-8">
            <p className="text-xs font-medium tracking-widest uppercase text-stone-500">
              UPT SD Negeri 029 Bentenna
            </p>
            <h1 className="mt-2 font-serif text-2xl font-semibold text-[#1C1917]">
              Terjadi Gangguan Sistem
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-stone-600">
              {friendlyMessage}
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2.5 text-sm font-medium bg-[#14532D] text-white rounded-lg hover:bg-[#166534] transition-colors cursor-pointer"
              >
                Muat Ulang Halaman
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
