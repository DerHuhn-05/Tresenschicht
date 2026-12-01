import { useEffect, useRef, useState } from 'react';

/** Unsichtbare Markierung am Listenende: meldet, wenn sie in die Nähe des sichtbaren Bereichs kommt */
export function Sentinel({ onVisible, active = true }: { onVisible: () => void; active?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onVisible);
  cb.current = onVisible;
  useEffect(() => {
    const el = ref.current;
    if (!el || !active || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && cb.current(), { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [active]);
  return active ? <div ref={ref} aria-hidden="true" style={{ height: 1 }} /> : null;
}

/**
 * Lange Listen schrittweise zeichnen: erst `step` Einträge, beim Scrollen die nächsten.
 * Zusammen mit `content-visibility` (CSS .list.long) bleibt auch eine Sammlung mit Hunderten Kneipen flüssig.
 */
export function useIncremental<T>(items: T[], step = 40) {
  const [n, setN] = useState(step);
  return {
    visible: items.length > n ? items.slice(0, n) : items,
    more: items.length > n ? <Sentinel onVisible={() => setN((x) => x + step)} /> : null,
  };
}
