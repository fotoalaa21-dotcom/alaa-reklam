import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ChevronUp, ChevronDown, Check } from 'lucide-react';
import { Lang } from '../types';

interface MobileKeyboardBarProps {
  lang: Lang;
}

const EXCLUDED_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

function isEditableField(el: EventTarget | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.getAttribute('data-no-kbd-bar') === 'true') return false;

  if (el instanceof HTMLInputElement) {
    if (el.disabled || el.readOnly) return false;
    const type = (el.type || 'text').toLowerCase();
    return !EXCLUDED_INPUT_TYPES.has(type);
  }
  if (el instanceof HTMLTextAreaElement) {
    return !el.disabled && !el.readOnly;
  }
  if (el.isContentEditable) {
    return true;
  }
  return false;
}

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getNavigationScope(activeEl: HTMLElement): ParentNode {
  const modal = activeEl.closest('[role="dialog"], [aria-modal="true"], .fixed.inset-0');
  if (modal) return modal;
  const form = activeEl.closest('form');
  if (form) return form;
  return document;
}

function getNavigableFields(activeEl: HTMLElement): HTMLElement[] {
  const scope = getNavigationScope(activeEl);
  const selector = 'input, textarea, [contenteditable="true"]';
  const candidates = Array.from(scope.querySelectorAll<HTMLElement>(selector));
  return candidates.filter((el) => isEditableField(el) && isElementVisible(el));
}

function isMobileOrTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const isCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return isCoarse || window.innerWidth <= 900;
}

function applySmartKeyboardHints(el: HTMLElement, hasNext: boolean) {
  if (el instanceof HTMLInputElement) {
    const type = (el.type || 'text').toLowerCase();
    const meta = `${el.name || ''} ${el.id || ''} ${el.placeholder || ''}`.toLowerCase();

    if (!el.getAttribute('inputmode')) {
      if (type === 'tel' || /phone|tel|هاتف|جوال|موبايل|telefon|whatsapp|واتساب/.test(meta)) {
        el.setAttribute('inputmode', 'tel');
      } else if (type === 'number') {
        el.setAttribute('inputmode', 'decimal');
      } else if (type === 'email') {
        el.setAttribute('inputmode', 'email');
      }
    }

    if (!el.getAttribute('enterkeyhint')) {
      if (type === 'search' || /search|بحث|ara/.test(meta)) {
        el.setAttribute('enterkeyhint', 'search');
      } else if (hasNext) {
        el.setAttribute('enterkeyhint', 'next');
      } else {
        el.setAttribute('enterkeyhint', 'done');
      }
    }
  }
}

export const MobileKeyboardBar: React.FC<MobileKeyboardBarProps> = ({ lang }) => {
  const [isVisible, setIsVisible] = useState(false);
  const [keyboardOffsetBottom, setKeyboardOffsetBottom] = useState(0);
  const [navState, setNavState] = useState({ index: 0, total: 1 });
  const activeElRef = useRef<HTMLElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const labels =
    lang === 'ar'
      ? { prev: 'السابق', next: 'التالي', done: 'تم' }
      : lang === 'tr'
        ? { prev: 'Önceki', next: 'Sonraki', done: 'Tamam' }
        : { prev: 'Prev', next: 'Next', done: 'Done' };

  const syncPositionAndNav = useCallback((target?: HTMLElement | null) => {
    const el = target ?? activeElRef.current;
    if (!el || !el.isConnected || !isMobileOrTouchViewport()) {
      setIsVisible(false);
      return;
    }

    const vv = window.visualViewport;
    if (vv) {
      const bottomGap = Math.max(0, window.innerHeight - (vv.offsetTop + vv.height));
      setKeyboardOffsetBottom(bottomGap);
    } else {
      setKeyboardOffsetBottom(0);
    }

    const fields = getNavigableFields(el);
    const idx = fields.indexOf(el);
    const total = Math.max(1, fields.length);
    const safeIdx = idx >= 0 ? idx : 0;

    setNavState({ index: safeIdx, total });
    applySmartKeyboardHints(el, safeIdx < total - 1);
    setIsVisible(true);
  }, []);

  useEffect(() => {
    const handleFocusIn = (e: FocusEvent) => {
      if (!isMobileOrTouchViewport()) return;
      if (!isEditableField(e.target)) return;

      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }

      const el = e.target;
      activeElRef.current = el;
      syncPositionAndNav(el);

      // Re-sync after mobile keyboard animation completes
      window.setTimeout(() => {
        if (activeElRef.current === el) {
          syncPositionAndNav(el);
        }
      }, 280);
    };

    const handleFocusOut = () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      hideTimerRef.current = window.setTimeout(() => {
        if (!isEditableField(document.activeElement)) {
          activeElRef.current = null;
          setIsVisible(false);
          setKeyboardOffsetBottom(0);
        }
      }, 120);
    };

    const handleViewportChange = () => {
      if (!activeElRef.current) return;
      syncPositionAndNav(activeElRef.current);
    };

    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    window.visualViewport?.addEventListener('resize', handleViewportChange);
    window.visualViewport?.addEventListener('scroll', handleViewportChange);

    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      window.visualViewport?.removeEventListener('resize', handleViewportChange);
      window.visualViewport?.removeEventListener('scroll', handleViewportChange);
    };
  }, [syncPositionAndNav]);

  const moveFocus = (delta: -1 | 1) => {
    const current = activeElRef.current;
    if (!current) return;

    const fields = getNavigableFields(current);
    const curIdx = fields.indexOf(current);
    const nextIdx = curIdx + delta;
    if (curIdx < 0 || nextIdx < 0 || nextIdx >= fields.length) return;

    const nextEl = fields[nextIdx];
    activeElRef.current = nextEl;
    nextEl.focus({ preventScroll: true });
    try {
      nextEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch {
      nextEl.scrollIntoView();
    }
    window.setTimeout(() => syncPositionAndNav(nextEl), 80);
  };

  const handleDone = () => {
    const current = activeElRef.current || (document.activeElement as HTMLElement | null);
    if (current && typeof current.blur === 'function') {
      current.blur();
    }
    activeElRef.current = null;
    setIsVisible(false);
    setKeyboardOffsetBottom(0);
  };

  if (!isVisible) return null;

  const canPrev = navState.index > 0;
  const canNext = navState.index < navState.total - 1;
  const keepFocus = (e: React.SyntheticEvent) => {
    e.preventDefault();
  };

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      style={{ bottom: `${keyboardOffsetBottom}px` }}
      className="fixed inset-x-0 z-[1000090] md:hidden bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(15,23,42,0.12)] px-3 py-2 flex items-center justify-between gap-2"
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onPointerDown={keepFocus}
          onMouseDown={keepFocus}
          onClick={() => moveFocus(-1)}
          disabled={!canPrev}
          aria-label={labels.prev}
          className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 text-xs font-black flex items-center gap-1 disabled:opacity-35 active:scale-95 transition cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronUp className="w-4 h-4" />
          <span>{labels.prev}</span>
        </button>

        <button
          type="button"
          onPointerDown={keepFocus}
          onMouseDown={keepFocus}
          onClick={() => moveFocus(1)}
          disabled={!canNext}
          aria-label={labels.next}
          className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 text-xs font-black flex items-center gap-1 disabled:opacity-35 active:scale-95 transition cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronDown className="w-4 h-4" />
          <span>{labels.next}</span>
        </button>

        {navState.total > 1 && (
          <span
            dir="ltr"
            className="text-[11px] font-mono font-black text-slate-500 px-1.5 tabular-nums"
          >
            {navState.index + 1}/{navState.total}
          </span>
        )}
      </div>

      <button
        type="button"
        onPointerDown={keepFocus}
        onMouseDown={keepFocus}
        onClick={handleDone}
        className="h-9 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
      >
        <Check className="w-4 h-4" />
        <span>{labels.done}</span>
      </button>
    </div>
  );
};

export default MobileKeyboardBar;
