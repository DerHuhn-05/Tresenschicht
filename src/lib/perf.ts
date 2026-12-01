// Tempo echter Nutzer messen, anonym und ohne fremden Dienst:
// Ladezeiten der Seite und Antwortzeiten des Servers, einmal je Sitzung an die eigene Datenbank (perf_samples).
// Keine Nutzer-ID, keine Standorte, keine Inhalte.

type Calls = { n: number; errors: number; timeouts: number; ms: number[] };
const calls = new Map<string, Calls>();
const marks: Record<string, number> = {};
let sent = false;

/** Name der Anfrage aus der Adresse: rpc/collection, rest/notifications, functions/push, storage, auth */
function bucket(url: string) {
  const m = /\/(rest|functions|storage|auth)\/v1\/(rpc\/)?([a-z_-]+)/i.exec(url);
  if (!m) return 'other';
  if (m[1] === 'rest') return m[2] ? `rpc/${m[3]}` : `rest/${m[3]}`;
  return m[1] === 'functions' ? `functions/${m[3]}` : m[1];
}

export function recordCall(url: string, ms: number, outcome: 'ok' | 'error' | 'timeout') {
  const k = bucket(url);
  const c = calls.get(k) ?? { n: 0, errors: 0, timeouts: 0, ms: [] };
  c.n++;
  if (outcome === 'error') c.errors++;
  if (outcome === 'timeout') c.timeouts++;
  if (c.ms.length < 200) c.ms.push(Math.round(ms));
  calls.set(k, c);
}

/** Zeitpunkt seit Seitenstart merken, z. B. „Karte sichtbar“ (nur das erste Mal zählt) */
export function mark(name: string) {
  if (!(name in marks)) marks[name] = Math.round(performance.now());
}

const pct = (a: number[], p: number) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};

let lcp = 0;
let fcp = 0;
try {
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (lcp = Math.round(e.startTime)))).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => e.name === 'first-contentful-paint' && (fcp = Math.round(e.startTime)))).observe({ type: 'paint', buffered: true });
} catch {
  /* ältere Browser */
}

/** Zusammenfassung dieser Sitzung */
export function snapshot() {
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const api: Record<string, unknown> = {};
  for (const [k, c] of calls) api[k] = { n: c.n, errors: c.errors, timeouts: c.timeouts, p50: pct(c.ms, 50), p95: pct(c.ms, 95), max: c.ms.length ? Math.max(...c.ms) : null };
  const conn = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection;
  return {
    page: nav ? { ttfb: Math.round(nav.responseStart), domReady: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd) } : null,
    fcp: fcp || null,
    lcp: lcp || null,
    marks,
    api,
    device: {
      ios: /OS (\d+)[_\d]* like Mac OS X/.exec(navigator.userAgent)?.[1] ?? null,
      standalone: (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches,
      net: conn?.effectiveType ?? null,
      width: Math.round(innerWidth),
    },
  };
}

/** Einmal je Sitzung senden: wenn die App in den Hintergrund geht oder nach zwei Minuten */
export function startReporting(send: (data: ReturnType<typeof snapshot>) => void) {
  const go = () => {
    if (sent || !calls.size) return;
    sent = true;
    try {
      send(snapshot());
    } catch {
      /* Messen darf die App nie stören */
    }
  };
  const timer = setTimeout(go, 120_000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(timer);
      go();
    }
  });
}
