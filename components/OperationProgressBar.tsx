import React from 'react';
import { Lang } from '../types';

export interface OperationProgressState {
  status: 'running' | 'success' | 'error';
  title: string;
  detail?: string;
  current?: number;
  total?: number;
  percent?: number;
}

interface OperationProgressBarProps {
  state: OperationProgressState | null;
  lang?: Lang;
  compact?: boolean;
  onDismiss?: () => void;
  className?: string;
}

export const OperationProgressBar: React.FC<OperationProgressBarProps> = ({
  state,
  lang = 'ar',
  compact = false,
  onDismiss,
  className = '',
}) => {
  if (!state) return null;

  const isRunning = state.status === 'running';
  const isSuccess = state.status === 'success';
  const isError = state.status === 'error';

  const hasCounts = typeof state.total === 'number' && state.total > 0;
  const safeTotal = hasCounts ? Math.max(1, state.total!) : 0;
  const safeCurrent = hasCounts ? Math.min(safeTotal, Math.max(0, state.current ?? 0)) : 0;

  let pct = 0;
  if (isSuccess) {
    pct = 100;
  } else if (typeof state.percent === 'number' && Number.isFinite(state.percent)) {
    pct = Math.max(0, Math.min(100, Math.round(state.percent)));
  } else if (hasCounts) {
    pct = Math.max(0, Math.min(100, Math.round((safeCurrent / safeTotal) * 100)));
  }

  const isIndeterminate = isRunning && !hasCounts && typeof state.percent !== 'number';

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className={`rounded-2xl border transition-all duration-300 text-start ${
        isSuccess
          ? 'bg-emerald-50/95 border-emerald-300 shadow-xs'
          : isError
          ? 'bg-rose-50/95 border-rose-300 shadow-xs'
          : 'bg-white border-emerald-300/80 shadow-md shadow-emerald-600/5'
      } ${compact ? 'px-3.5 py-2.5' : 'px-4 py-3.5'} ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`shrink-0 flex items-center justify-center rounded-xl ${
              compact ? 'w-7 h-7 text-xs' : 'w-9 h-9 text-sm'
            } ${
              isSuccess
                ? 'bg-emerald-600 text-white'
                : isError
                ? 'bg-rose-600 text-white'
                : 'bg-emerald-600/10 text-emerald-700 border border-emerald-200'
            }`}
          >
            {isRunning && <i className="fas fa-spinner fa-spin"></i>}
            {isSuccess && <i className="fas fa-check"></i>}
            {isError && <i className="fas fa-exclamation-triangle"></i>}
          </div>

          <div className="min-w-0">
            <div
              className={`font-black truncate ${compact ? 'text-xs' : 'text-[13px]'} ${
                isSuccess ? 'text-emerald-950' : isError ? 'text-rose-950' : 'text-slate-900'
              }`}
            >
              {state.title}
            </div>
            {state.detail && (
              <div
                className={`truncate mt-0.5 font-medium ${compact ? 'text-[10px]' : 'text-[11px]'} ${
                  isSuccess ? 'text-emerald-800/90' : isError ? 'text-rose-700' : 'text-slate-600'
                }`}
              >
                {state.detail}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasCounts && (
            <span
              dir="ltr"
              className={`font-mono font-black px-2 py-0.5 rounded-lg border tabular-nums ${
                compact ? 'text-[10px]' : 'text-xs'
              } ${
                isSuccess
                  ? 'bg-emerald-100/90 border-emerald-300 text-emerald-900'
                  : isError
                  ? 'bg-rose-100 border-rose-200 text-rose-800'
                  : 'bg-slate-100 border-slate-200 text-slate-800'
              }`}
            >
              {safeCurrent} / {safeTotal}
            </span>
          )}

          {!isIndeterminate && !isError && (
            <span
              dir="ltr"
              className={`font-mono font-black tabular-nums ${compact ? 'text-xs' : 'text-sm'} ${
                isSuccess ? 'text-emerald-700' : 'text-emerald-600'
              }`}
            >
              {pct}%
            </span>
          )}

          {!isRunning && onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={lang === 'ar' ? 'إخفاء' : 'Kapat'}
              className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-black/5 transition cursor-pointer"
            >
              <i className="fas fa-times text-[11px]"></i>
            </button>
          )}
        </div>
      </div>

      {/* Progress Track */}
      <div
        className={`w-full rounded-full overflow-hidden ${compact ? 'h-1.5 mt-2' : 'h-2.5 mt-2.5'} ${
          isError ? 'bg-rose-200/70' : 'bg-slate-200/80'
        }`}
      >
        {isIndeterminate ? (
          <div className="h-full w-2/5 rounded-full bg-gradient-to-l from-emerald-500 via-teal-400 to-emerald-600 animate-pulse" />
        ) : (
          <div
            className={`h-full rounded-full transition-all duration-300 ease-out ${
              isError
                ? 'bg-rose-500'
                : isSuccess
                ? 'bg-emerald-600'
                : 'bg-gradient-to-l from-emerald-500 via-teal-500 to-emerald-600'
            }`}
            style={{ width: `${Math.max(isRunning ? 4 : 0, pct)}%` }}
          />
        )}
      </div>
    </div>
  );
};
