import React, { ReactNode } from 'react';
import { logSystemErrorToFirestore } from '../firebaseService';
import { Lang } from '../types';
import {
  isFirestoreStorageQuotaCrash,
  purgeFirestoreAndBloatedStorage,
} from '../utils/storageSafety';
import { detectDeviceLanguage } from '../utils/localeFormat';
import { Error500Page } from './Error500Page';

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

  private static readonly STAFF_ROLES = new Set([
    'super_admin',
    'admin',
    'sales',
    'production',
    'finance',
    'support',
    'content_manager',
    'warehouse',
    'accountant',
    'cashier',
    'designer',
    'marketing',
    'viewer',
  ]);

  private syncAdminState = () => {
    try {
      const cached =
        localStorage.getItem('alaa_logged_in_user') ||
        sessionStorage.getItem('alaa_logged_in_user') ||
        localStorage.getItem('currentUser') ||
        localStorage.getItem('alaa_user');
      if (cached) {
        const u = JSON.parse(cached);
        const isStaff = Boolean(
          u?.isAdmin || (typeof u?.role === 'string' && GlobalErrorBoundary.STAFF_ROLES.has(u.role))
        );
        if (this.state.isAdmin !== isStaff) {
          this.setState({ isAdmin: isStaff });
        }
        return;
      }
    } catch (_) {}
    if (this.state.isAdmin) {
      this.setState({ isAdmin: false });
    }
  };

  public override componentDidMount() {
    this.syncAdminState();
    window.addEventListener('alaa-user-changed', this.syncAdminState);
    window.addEventListener('alaa-session-cleared', this.syncAdminState);
    window.addEventListener('storage', this.syncAdminState);
    window.addEventListener('unhandledrejection', this.handleUnhandledRejection);
  }

  public override componentWillUnmount() {
    window.removeEventListener('alaa-user-changed', this.syncAdminState);
    window.removeEventListener('alaa-session-cleared', this.syncAdminState);
    window.removeEventListener('storage', this.syncAdminState);
    window.removeEventListener('unhandledrejection', this.handleUnhandledRejection);
  }

  private handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    try {
      const reason = event.reason;
      const message = reason instanceof Error ? reason.message : String(reason || 'Unhandled Promise Rejection');
      const stack = reason instanceof Error ? reason.stack : undefined;
      const lowerMsg = message.toLowerCase();
      const lowerStack = String(stack || '').toLowerCase();

      // Ignore harmless Vite dev-mode HMR WebSocket closures (HMR is intentionally disabled in preview)
      if (
        lowerMsg.includes('websocket closed without opened') ||
        lowerMsg.includes('failed to connect to websocket') ||
        lowerStack.includes('@vite/client')
      ) {
        return;
      }

      // Auto-recover from browser localStorage QuotaExceededError / Firestore b815 assertion
      if (isFirestoreStorageQuotaCrash(reason)) {
        event.preventDefault();
        purgeFirestoreAndBloatedStorage(true);
        console.warn('[GlobalErrorBoundary] Cleared bloated localStorage / Firestore keys after QuotaExceededError.');
        return;
      }

      // Auto-log genuine unhandled promise rejections to system_logs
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
    // If dynamic chunk loading or Vite dep re-optimization mismatched React chunks, auto-reload cleanly first
    const errMsg = (error?.message || '').toLowerCase();
    const isStaleChunkOrDepHashError =
      errMsg.includes('failed to fetch dynamically imported module') ||
      errMsg.includes('error loading dynamically imported module') ||
      errMsg.includes('loading chunk') ||
      errMsg.includes('chunkloaderror') ||
      errMsg.includes('importing a module script failed') ||
      errMsg.includes('outdated optimize dep') ||
      errMsg.includes('unable to preload css') ||
      errMsg.includes('invalid hook call') ||
      errMsg.includes("reading 'usestate'") ||
      errMsg.includes("reading 'usecontext'") ||
      errMsg.includes("reading 'useref'") ||
      errMsg.includes("reading 'useeffect'") ||
      errMsg.includes("reading 'usememo'") ||
      errMsg.includes("reading 'usecallback'") ||
      errMsg.includes("reading 'usereducer'");

    if (isStaleChunkOrDepHashError) {
      try {
        const raw = sessionStorage.getItem('alaa_chunk_reload_meta');
        const now = Date.now();
        let meta = { count: 0, ts: 0 };
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.ts === 'number' && now - parsed.ts < 60000) {
            meta = parsed;
          }
        }
        if (meta.count < 2) {
          sessionStorage.setItem('alaa_chunk_reload_meta', JSON.stringify({ count: meta.count + 1, ts: now }));
          window.location.reload();
          return;
        }
      } catch (_) {
        // Fall through to Error500Page if sessionStorage is unavailable
      }
    }

    // If Firestore b815 or localStorage QuotaExceededError occurs, purge stale keys & recover automatically
    if (isFirestoreStorageQuotaCrash(error)) {
      purgeFirestoreAndBloatedStorage(true);
      try {
        const lastRecovery = Number(sessionStorage.getItem('alaa_quota_recovery_ts') || '0');
        if (Date.now() - lastRecovery > 15000) {
          sessionStorage.setItem('alaa_quota_recovery_ts', String(Date.now()));
          window.location.reload();
          return;
        }
      } catch (_) {}
    }

    console.error("GlobalErrorBoundary captured critical error:", error, errorInfo);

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
    purgeFirestoreAndBloatedStorage(true);
    try {
      sessionStorage.removeItem('alaa_chunk_reload_attempted');
      sessionStorage.removeItem('alaa_chunk_reload_meta');
    } catch (_) {}
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false, error: null });
    window.location.href = '/';
  };

  public override render() {
    if (this.state.hasError) {
      const hashStr = window.location.hash || '';
      const savedLang = localStorage.getItem('alaa_lang') as Lang | null;
      const currentLang: Lang =
        this.props.lang ||
        (hashStr.includes('/tr') ? 'tr' : hashStr.includes('/en') ? 'en' : hashStr.includes('/ar') ? 'ar' : null) ||
        (savedLang === 'ar' || savedLang === 'tr' || savedLang === 'en' ? savedLang : detectDeviceLanguage());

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
