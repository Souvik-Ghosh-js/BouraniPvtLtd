'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

const START_EVENT = 'bourani:progress-start';

/** Call before a programmatic router.push() to show the top loading bar. */
export function startProgress() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(START_EVENT));
}

/**
 * Thin brand-coloured bar at the very top of the window. Starts the instant a
 * same-site link is clicked (so the click always gives feedback, even while the
 * next page is still compiling/downloading) and completes when the route changes.
 */
export default function TopProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [width, setWidth] = useState(0);
  const [visible, setVisible] = useState(false);
  const loading = useRef(false);
  const timers = useRef<number[]>([]);

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  const start = () => {
    if (loading.current) return;
    loading.current = true;
    clear();
    setVisible(true);
    setWidth(8);
    timers.current.push(window.setTimeout(() => setWidth(35), 60));
    timers.current.push(window.setTimeout(() => setWidth(65), 600));
    timers.current.push(window.setTimeout(() => setWidth(85), 2000));
    timers.current.push(window.setTimeout(() => setWidth(93), 6000));
  };

  const done = () => {
    if (!loading.current) return;
    loading.current = false;
    clear();
    setWidth(100);
    timers.current.push(window.setTimeout(() => setVisible(false), 250));
    timers.current.push(window.setTimeout(() => setWidth(0), 550));
  };

  // Route changed → finish
  useEffect(() => {
    done();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, search]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.('a');
      if (!a || !a.href || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      start();
    };
    const onStart = () => start();
    document.addEventListener('click', onClick, true);
    window.addEventListener(START_EVENT, onStart);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener(START_EVENT, onStart);
      clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px] print:hidden" style={{ opacity: visible ? 1 : 0, transition: 'opacity 300ms ease' }}>
      <div
        className="h-full rounded-r-full bg-gradient-to-r from-brand-600 via-brand-500 to-gold-400 shadow-[0_0_10px_rgb(201_63_102/0.6)]"
        style={{ width: `${width}%`, transition: width === 0 ? 'none' : 'width 500ms cubic-bezier(0.23,1,0.32,1)' }}
      />
    </div>
  );
}
