import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class GlobalErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("GlobalErrorBoundary caught an unhandled error:", error, errorInfo);
  }

  private handleReset = () => {
    localStorage.removeItem('alaa_cart'); // Clear potentially corrupted state if needed, or just reload
    window.location.hash = '';
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      // Simple language detection from url, localstorage or browser language
      const isTurkish = 
        window.location.hash.includes('tr') || 
        navigator.language.startsWith('tr') ||
        localStorage.getItem('alaa_lang') === 'tr';

      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 font-sans">
          <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-xl p-8 text-center space-y-6 animate-scale-up">
            {/* Visual Indicator */}
            <div className="w-20 h-20 bg-rose-50 border border-rose-100 text-rose-500 rounded-3xl flex items-center justify-center text-4xl mx-auto shadow-sm">
              ⚠️
            </div>

            {/* Bilingual Message Block */}
            <div className="space-y-3">
              <h1 className="text-2xl font-black text-slate-800 tracking-tight">
                {isTurkish ? 'Bir Hata Oluştu' : 'حدث خطأ غير متوقع'}
              </h1>
              <p className="text-slate-500 text-sm leading-relaxed">
                {isTurkish
                  ? 'Uygulama yüklenirken beklenmedik bir durum oluştu. Lütfen sayfayı yenileyerek tekrar deneyiniz.'
                  : 'عذراً، حدث خطأ أثناء تشغيل التطبيق. يرجى إعادة تحميل الصفحة للمحاولة مرة أخرى.'}
              </p>
            </div>

            {/* Error Detail - Small & Clean */}
            {this.state.error && (
              <div className="p-3 bg-slate-50 border border-slate-150 rounded-xl text-slate-500 text-[10px] font-mono break-all max-h-24 overflow-y-auto text-start">
                {this.state.error.toString()}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col gap-3">
              <button
                onClick={this.handleReset}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-extrabold py-3 px-4 rounded-xl shadow-md transition hover:-translate-y-0.5 active:scale-95 text-xs"
              >
                {isTurkish ? 'Yeniden Yükle 🔄' : 'إعادة تحميل التطبيق 🔄'}
              </button>
              
              <button
                onClick={() => {
                  window.location.href = '/';
                }}
                className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 px-4 rounded-xl transition text-xs"
              >
                {isTurkish ? 'Ana Sayfaya Git' : 'الذهاب إلى الصفحة الرئيسية'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default GlobalErrorBoundary;
