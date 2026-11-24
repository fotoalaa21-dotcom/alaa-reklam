import React, { ReactNode } from 'react';
import { logSystemErrorToFirestore } from '../firebaseService';
import { Error500Page } from './Error500Page';
import { Lang } from '../types';

export interface Props {
  children?: ReactNode;
  key?: React.Key;
  lang?: Lang;
}

export interface State {
  hasError: boolean;
  error: Error | null;
  errorId: string;
  isAdmin: boolean;
}

export class GlobalErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    const generatedId = `ERR-${Math.floor(100000 + Math.random() * 900000)}`;
    this.state = {
      hasError: false,
      error: null,
      errorId: generatedId,
      isAdmin: false,
    };
  }

  public static getDerivedStateFromError(error: Error): Partial<State> {
    const errorId = `ERR-${Math.floor(100000 + Math.random() * 900000)}`;
    return { hasError: true, error, errorId };
  }

  public override componentDidMount() {
    // Check if current user is admin from cached profile
    try {
      const cached = localStorage.getItem('alaa_logged_in_user') || localStorage.getItem('currentUser') || localStorage.getItem('alaa_user');
      if (cached) {
        const u = JSON.parse(cached);
        if (u?.isAdmin || (u?.role && ['super_admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse'].includes(u.role))) {
          this.setState({ isAdmin: true });
        }
      }
    } catch (_) {}

    // Global listener for unhandled promise rejections
    window.addEventListener('unhandledrejection', this.handleUnhandledRejection);
  }

  public override componentWillUnmount() {
    window.removeEventListener('unhandledrejection', this.handleUnhandledRejection);
  }

  private handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    try {
      const reason = event.reason;
      const message = reason instanceof Error ? reason.message : String(reason || 'Unhandled Promise Rejection');
      const stack = reason instanceof Error ? reason.stack : undefined;
      
      // Auto-log unhandled promise rejection to system_logs
      logSystemErrorToFirestore({
        type: 'unhandled_rejection',
        message: message,
        stack: stack,
        url: window.location.href,
        pathname: window.location.pathname + window.location.hash
      });
    } catch (e) {
      console.warn("Could not log unhandled rejection:", e);
    }
  };

  public override componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("GlobalErrorBoundary captured critical error:", error, errorInfo);

    // If dynamic chunk loading failed (e.g. Vite dev server refresh or network drop), attempt auto-reload once
    const errMsg = (error?.message || '').toLowerCase();
    if (
      errMsg.includes('failed to fetch dynamically imported module') ||
      errMsg.includes('error loading dynamically imported module') ||
      errMsg.includes('loading chunk') ||
      errMsg.includes('importing a module script failed') ||
      errMsg.includes('outdated optimize dep') ||
      errMsg.includes('unable to preload css')
    ) {
      const lastAttempt = sessionStorage.getItem('alaa_chunk_reload_attempted');
      const now = Date.now();
      if (!lastAttempt || now - parseInt(lastAttempt, 10) > 10000) {
        sessionStorage.setItem('alaa_chunk_reload_attempted', now.toString());
        window.location.reload();
        return;
      }
    }
    
    // Automatically log critical error to Firestore 'system_logs' collection
    try {
      logSystemErrorToFirestore({
        id: this.state.errorId,
        type: 'react_error',
        message: error.message || 'React component crash',
        stack: error.stack,
        componentStack: errorInfo.componentStack || undefined,
        url: window.location.href,
        pathname: window.location.pathname + window.location.hash,
        errorName: error.name || 'ComponentError'
      });
    } catch (logErr) {
      console.warn("Could not log react error to system_logs:", logErr);
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
    sessionStorage.removeItem('alaa_chunk_reload_attempted');
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false, error: null });
    window.location.href = '/';
  };

  public override render() {
    if (this.state.hasError) {
      const currentLang: Lang = 
        this.props.lang || 
        (window.location.hash.includes('tr') || 
         navigator.language.startsWith('tr') ||
         localStorage.getItem('alaa_lang') === 'tr' ? 'tr' : 'ar');

      return (
        <Error500Page
          lang={currentLang}
          errorId={this.state.errorId}
          onRetry={this.handleReset}
          onGoHome={this.handleGoHome}
          isAdmin={this.state.isAdmin}
          technicalError={this.state.error}
        />
      );
    }

    return this.props.children as React.ReactElement;
  }
}

export default GlobalErrorBoundary;
