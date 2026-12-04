import { useEffect, useState } from 'react';
import type { CheckIn, CollectionEntry } from '../api';
import { Icon, type IconName } from './Icon';
import { LOCALE, t } from '../lib/i18n';

/** Zahl zählt beim Anzeigen kurz hoch (ohne Animation bei „Bewegung reduzieren“) */
export function useCountUp(target: number, ms = 800) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!target || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return setV(target);
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      setV(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/** Eine Kachel: farbiges Icon, Zahl, Bezeichnung. Alle Kacheln einer Reihe sind gleich groß. */
export function StatTile({ icon, n, label, tone = 'amber' }: { icon: IconName; n: number; label: string; tone?: 'amber' | 'navy' | 'teal' }) {
  const v = useCountUp(n);
  return (
    <div className={`stat tone-${tone}`}>
      <span className="stat-ico" aria-hidden="true"><Icon name={icon} size={22} /></span>
      <div className="n">{v.toLocaleString(LOCALE)}</div>
      <div className="muted t-secondary">{label}</div>
    </div>
  );
}

const LEVELS: [number, string][] = [
  [0, 'Frischling'], [1, 'Gast'], [5, 'Stammgast'], [15, 'Tresenkenner'], [30, 'Kneipenprofi'], [60, 'Tresenlegende'], [100, 'Kneipenkönig'],
];
const LEVEL_NAMES: Record<string, string> = {
  Frischling: t('Frischling'), Gast: t('Gast'), Stammgast: t('Stammgast'), Tresenkenner: t('Tresenkenner'),
  Kneipenprofi: t('Kneipenprofi'), Tresenlegende: t('Tresenlegende'), Kneipenkönig: t('Kneipenkönig'),
};

/** Rang nach Zahl der Kneipen, mit Fortschritt bis zum nächsten Rang */
export function levelOf(pubs: number) {
  let i = 0;
  while (i + 1 < LEVELS.length && pubs >= LEVELS[i + 1][0]) i++;
  const next = LEVELS[i + 1];
  return {
    name: LEVEL_NAMES[LEVELS[i][1]],
    next: next ? LEVEL_NAMES[next[1]] : null,
    missing: next ? next[0] - pubs : 0,
    progress: next ? (pubs - LEVELS[i][0]) / (next[0] - LEVELS[i][0]) : 1,
  };
}

/**
 * Kennzahlen einer Sammlung. Hervorgehoben: wie viele verschiedene Kneipen gesammelt sind, mit Rang.
 * Darunter gleich große Kacheln: Check-ins (jeder Besuch zählt, auch dieselbe Kneipe mehrmals), Städte, Länder.
 */
export function StatsPanel({ entries }: { entries: CollectionEntry[] }) {
  const pubs = entries.length;
  const checkins = entries.reduce((n, e) => n + e.visits, 0);
  const cities = new Set(entries.map((e) => e.pub.city).filter(Boolean)).size;
  const countries = new Set(entries.map((e) => e.pub.country).filter(Boolean)).size;
  const lvl = levelOf(pubs);
  const shown = useCountUp(pubs, 900);
  return (
    <div className="stats-panel">
      <div className="stat-hero">
        <div className="stat-hero-top">
          <span className="stat-hero-icon" aria-hidden="true"><Icon name="pub" size={28} /></span>
          <span className="rank-pill">{lvl.name}</span>
        </div>
        <div className="n">{shown.toLocaleString(LOCALE)}</div>
        <div className="t-secondary hero-label">{t(pubs === 1 ? 'Kneipe gesammelt' : 'Kneipen gesammelt')}</div>
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(lvl.progress * 100)} aria-label={t('Fortschritt zum nächsten Rang')}>
          <span style={{ width: `${Math.max(4, lvl.progress * 100)}%` }} />
        </div>
        <div className="t-caption hero-next">{lvl.next ? t('Noch {n} bis {rank}', { n: lvl.missing, rank: lvl.next }) : t('Höchster Rang erreicht')}</div>
      </div>
      <div className="stats stats-3">
        <StatTile icon="checkin" n={checkins} label={t(checkins === 1 ? 'Check-in' : 'Check-ins')} tone="navy" />
        <StatTile icon="city" n={cities} label={t(cities === 1 ? 'Stadt' : 'Städte')} tone="teal" />
        <StatTile icon="countries" n={countries} label={t(countries === 1 ? 'Land' : 'Länder')} tone="amber" />
      </div>
    </div>
  );
}

/** Säulen: Check-ins der letzten 6 Monate */
export function MonthChart({ checkins }: { checkins: CheckIn[] }) {
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    return { key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString(LOCALE, { month: 'short' }), n: 0 };
  });
  for (const c of checkins) {
    const d = new Date(c.at);
    const m = months.find((x) => x.key === `${d.getFullYear()}-${d.getMonth()}`);
    if (m) m.n++;
  }
  const max = Math.max(1, ...months.map((m) => m.n));
  return (
    <div className="month-chart" role="img" aria-label={t('Check-ins der letzten 6 Monate: {list}', { list: months.map((m) => `${m.label} ${m.n}`).join(', ') })}>
      {months.map((m, i) => (
        <div className="bar-col" key={m.key}>
          <span className="bar-n">{m.n || ''}</span>
          <span className={`bar${i === months.length - 1 ? ' now' : ''}`} style={{ height: `${Math.max(4, (m.n / max) * 100)}%` }} />
          <span className="bar-l">{m.label}</span>
        </div>
      ))}
    </div>
  );
}
