import React, { ReactNode } from 'react';

export interface Props {
  children?: ReactNode;
  key?: React.Key;
}

export interface State {
  hasError: boolean;
  error: Error | null;
  countdown: number;
  autoReloadActive: boolean;
}

export class GlobalErrorBoundary extends React.Component<Props, State> {
  private timer: any = null;

  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      countdown: 4,
      autoReloadActive: true,
    };
  }

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error, countdown: 4, autoReloadActive: true };
  }

  public override componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("GlobalErrorBoundary caught an unhandled error:", error, errorInfo);
    this.startAutoReloadTimer();
  }

  private startAutoReloadTimer = () => {
    if (this.timer) clearInterval(this.timer);
    
    this.setState({ countdown: 4, autoReloadActive: true });

    this.timer = setInterval(() => {
      this.setState((prev) => {
        if (prev.countdown <= 1) {
          clearInterval(this.timer);
          this.handleReset();
          return { countdown: 0 };
        }
        return { countdown: prev.countdown - 1 };
      });
    }, 1000);
  };

  private cancelAutoReload = () => {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.setState({ autoReloadActive: false });
  };

  public override componentWillUnmount() {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  private handleReset = () => {
    if (this.timer) clearInterval(this.timer);
    sessionStorage.removeItem('alaa_chunk_reload_attempted');
    window.location.reload();
  };

  public override render() {
    if (this.state.hasError) {
      const isTurkish = 
        window.location.hash.includes('tr') || 
        navigator.language.startsWith('tr') ||
        localStorage.getItem('alaa_lang') === 'tr';

      const isOfflineOnly = !navigator.onLine;

      return (
        <div className="min-h-screen bg-slate-900/95 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 font-sans">
          <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-2xl p-7 sm:p-8 text-center space-y-5 animate-scale-up">
            {/* Visual Icon */}
            <div className="w-16 h-16 bg-amber-50 border border-amber-200 text-amber-500 rounded-2xl flex items-center justify-center text-3xl mx-auto shadow-inner">
              {isOfflineOnly ? '📶' : '⚠️'}
            </div>

            {/* Title & Desc */}
            <div className="space-y-2">
              <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
                {isOfflineOnly 
                  ? (isTurkish ? 'Bağlantı Hatası' : 'ضعف في الاتصال بالإنترنت') 
                  : (isTurkish ? 'Uygulama Güncelleniyor...' : 'جاري تحديث واستعادة التطبيق...')}
              </h1>
              <p className="text-slate-600 text-xs sm:text-sm font-bold leading-relaxed">
                {isTurkish
                  ? 'Sayfa otomatik olarak yenileniyor. Lütfen bekleyin...'
                  : 'حدث تحديث في النظام، سيتم إعادة تحميل الصفحة وتنشيط المتجر تلقائياً.'}
              </p>
            </div>

            {/* Countdown Badge */}
            {this.state.autoReloadActive && this.state.countdown > 0 && (
              <div className="bg-blue-50 border border-blue-200/80 rounded-2xl p-3.5 flex items-center justify-center gap-2.5 text-blue-900 font-black text-xs animate-pulse">
                <i className="fas fa-spinner fa-spin text-blue-600"></i>
                <span>
                  {isTurkish
                    ? `${this.state.countdown} saniye içinde otomatik yenileniyor...`
                    : `إعادة التحميل التلقائي خلال ${this.state.countdown} ثوانٍ... ⏳`}
                </span>
              </div>
            )}

            {/* Error Detail */}
            {this.state.error && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-500 text-[10px] font-mono break-all max-h-20 overflow-y-auto text-start select-all">
                {this.state.error.toString()}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                onClick={this.handleReset}
                className="w-full bg-blue-600 hover:bg-blue-700 active:scale-98 text-white font-black py-3 px-4 rounded-xl shadow-md transition text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <i className="fas fa-sync-alt"></i>
                <span>{isTurkish ? 'Hemen Yeniden Yükle 🔄' : 'إعادة تحميل التطبيق الآن 🔄'}</span>
              </button>

              <div className="flex items-center gap-2">
                {this.state.autoReloadActive && (
                  <button
                    onClick={this.cancelAutoReload}
                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold py-2.5 px-3 rounded-xl transition text-xs cursor-pointer"
                  >
                    {isTurkish ? 'Durdur' : 'إيقاف المؤقت'}
                  </button>
                )}
                
                <button
                  onClick={() => {
                    window.location.href = '/';
                  }}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 px-3 rounded-xl transition text-xs cursor-pointer"
                >
                  {isTurkish ? 'Ana Sayfa' : 'الصفحة الرئيسية'}
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children as React.ReactElement;
  }
}

export default GlobalErrorBoundary;
