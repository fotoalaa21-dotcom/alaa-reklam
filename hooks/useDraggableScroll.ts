import React, { useRef, useEffect, useState, useCallback } from 'react';

/**
 * React hook that enables smooth mouse click-and-drag scrolling
 * for horizontal scrollable containers without visible scrollbars or arrows.
 */
export function useDraggableScroll<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let isDown = false;
    let startX = 0;
    let scrollLeft = 0;

    const onMouseDown = (e: MouseEvent) => {
      isDown = true;
      startX = e.pageX - el.offsetLeft;
      scrollLeft = el.scrollLeft;
    };

    const onMouseLeave = () => {
      isDown = false;
    };

    const onMouseUp = () => {
      isDown = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - el.offsetLeft;
      const walk = (x - startX) * 1.8;
      el.scrollLeft = scrollLeft - walk;
    };

    el.addEventListener('mousedown', onMouseDown);
    el.addEventListener('mouseleave', onMouseLeave);
    el.addEventListener('mouseup', onMouseUp);
    el.addEventListener('mousemove', onMouseMove);

    return () => {
      el.removeEventListener('mousedown', onMouseDown);
      el.removeEventListener('mouseleave', onMouseLeave);
      el.removeEventListener('mouseup', onMouseUp);
      el.removeEventListener('mousemove', onMouseMove);
    };
  }, []);

  return ref;
}

/**
 * Tracks whether a horizontal scroll container can actually scroll backward (prev / start edge)
 * or forward (next / end edge). Works accurately in both RTL and LTR layouts:
 * - If all items fit without overflow (scrollWidth <= clientWidth), both arrows are hidden.
 * - Before scrolling away from the start edge, the start arrow (right arrow in RTL) is hidden.
 * - Once scrolled to the end edge, the end arrow (left arrow in RTL) is hidden.
 */
export function useHorizontalScrollArrows<T extends HTMLElement = HTMLDivElement>(
  ref: React.RefObject<T | null>,
  deps: any[] = []
) {
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const checkScroll = useCallback(() => {
    const el = ref.current;
    if (!el) {
      setCanScrollPrev(false);
      setCanScrollNext(false);
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 6) {
      setCanScrollPrev(false);
      setCanScrollNext(false);
      return;
    }
    const offsetFromStart = Math.abs(el.scrollLeft);
    setCanScrollPrev(offsetFromStart > 8);
    setCanScrollNext(offsetFromStart < maxScroll - 8);
  }, [ref]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    checkScroll();
    const timer1 = window.setTimeout(checkScroll, 60);
    const timer2 = window.setTimeout(checkScroll, 250);

    el.addEventListener('scroll', checkScroll, { passive: true });
    window.addEventListener('resize', checkScroll);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => checkScroll());
      ro.observe(el);
    }

    return () => {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      el.removeEventListener('scroll', checkScroll);
      window.removeEventListener('resize', checkScroll);
      if (ro) ro.disconnect();
    };
  }, [checkScroll, ...deps]);

  return { canScrollPrev, canScrollNext, checkScroll };
}
