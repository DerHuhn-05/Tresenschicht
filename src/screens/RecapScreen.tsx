import { useEffect, useMemo, useState } from 'react';
import { api, type CheckIn, type CollectionEntry } from '../api';
import { Icon, type IconName } from '../components/Icon';
import { SkeletonStats } from '../components/Skeleton';
import { StatTile } from '../components/Stats';
import { Empty, Page } from '../components/ui';
import { LOCALE, t } from '../lib/i18n';
import { recapYear } from '../lib/recap';
import { useApp } from '../state/app';

const top = <K extends string>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0];
const count = <T, K extends string>(list: T[], key: (x: T) => K | undefined) => {
  const m = new Map<K, number>();
  for (const x of list) { const k = key(x); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
  return m;
};

function Card({ tone, icon, kicker, big, text, onClick }: { tone: string; icon: IconName; kicker: string; big: string; text?: string; onClick?: () => void }) {
  const inner = (
    <>
      <span className="recap-ico" aria-hidden="true"><Icon name={icon} size={28} /></span>
      <span className="t-caption recap-kicker">{kicker}</span>
      <span className="recap-big">{big}</span>
      {text && <span className="recap-text">{text}</span>}
    </>
  );
  return onClick
    ? <button className={`recap-card tone-${tone}`} onClick={onClick}>{inner}</button>
    : <div className={`recap-card tone-${tone}`}>{inner}</div>;
}

/** Jahresrückblick aus den eigenen Check-ins des Vorjahres; erst ab dem neuen Jahr verfügbar */
export function RecapScreen() {
  const app = useApp();
  const year = recapYear();
  const [all, setAll] = useState<CheckIn[] | null>(null);
  const [entries, setEntries] = useState<CollectionEntry[]>([]);
  useEffect(() => {
    api.checkIns().then(setAll).catch(() => setAll([]));
    api.collection().then(setEntries).catch(() => {});
  }, []);

  const r = useMemo(() => {
    if (!all || !year) return null;
    const list = all.filter((c) => new Date(c.at).getFullYear() === year);
    if (!list.length) return null;
    const pubs = count(list, (c) => c.pub.id);
    const topPubId = top(pubs)![0];
    const topPub = list.find((c) => c.pub.id === topPubId)!.pub;
    const city = top(count(list, (c) => c.pub.city || undefined));
    const month = top(count(list, (c) => String(new Date(c.at).getMonth()) as string));
    const day = top(count(list, (c) => String(new Date(c.at).getDay()) as string));
    const drink = top(count(list, (c) => c.details?.drink || undefined));
    return {
      n: list.length,
      pubs: pubs.size,
      fresh: entries.filter((e) => new Date(e.firstAt).getFullYear() === year).length,
      cities: new Set(list.map((c) => c.pub.city).filter(Boolean)).size,
      countries: new Set(list.map((c) => c.pub.country).filter(Boolean)).size,
      topPub, topPubN: pubs.get(topPubId)!, city, drink,
      month: month && new Date(2000, +month[0], 1).toLocaleDateString(LOCALE, { month: 'long' }),
      monthN: month?.[1] ?? 0,
      day: day && new Date(2000, 0, 2 + +day[0]).toLocaleDateString(LOCALE, { weekday: 'long' }),
    };
  }, [all, entries, year]);

  return (
    <Page onBack={app.pop} title={year ? t('Rückblick {year}', { year: String(year) }) : t('Rückblick')}>
      {!year ? (
        <Empty icon="stats" title={t('Noch nicht verfügbar')} text={t('Dein erster Jahresrückblick erscheint 2027.')} />
      ) : !all ? (
        <SkeletonStats />
      ) : !r ? (
        <Empty icon="beer" title={t('Keine Check-ins in {year}', { year: String(year) })} text={t('Im nächsten Jahr gibt es mehr zu erzählen.')} />
      ) : (
        <section className="section recap">
          <Card tone="navy" icon="checkin" kicker={t('Dein Jahr {year}', { year: String(year) })} big={t(r.n === 1 ? '{n} Check-in' : '{n} Check-ins', { n: r.n })}
            text={t('in {p} verschiedenen Kneipen, {f} davon neu für dich.', { p: r.pubs, f: r.fresh })} />
          <div className="stats stats-3">
            <StatTile icon="checkin" n={r.pubs} label={t(r.pubs === 1 ? 'Kneipe' : 'Kneipen')} tone="navy" />
            <StatTile icon="city" n={r.cities} label={t(r.cities === 1 ? 'Stadt' : 'Städte')} tone="teal" />
            <StatTile icon="countries" n={r.countries} label={t(r.countries === 1 ? 'Land' : 'Länder')} tone="amber" />
          </div>
          <Card tone="amber" icon="badge" kicker={t('Deine Stammkneipe')} big={r.topPub.name} text={t(r.topPubN === 1 ? '{n} Besuch' : '{n} Besuche', { n: r.topPubN })} onClick={() => app.push({ kind: 'pub', id: r.topPub.id })} />
          {r.city && <Card tone="teal" icon="city" kicker={t('Deine Stadt')} big={r.city[0]} text={t(r.city[1] === 1 ? '{n} Check-in' : '{n} Check-ins', { n: r.city[1] })} />}
          {r.month && r.day && <Card tone="navy" icon="stats" kicker={t('Dein stärkster Monat')} big={r.month} text={t('{n} Check-ins, am liebsten am {day}.', { n: r.monthN, day: r.day })} />}
          {r.drink && <Card tone="amber" icon="beer" kicker={t('Dein Lieblingsgetränk')} big={r.drink[0]} text={t(r.drink[1] === 1 ? '{n} Mal bestellt' : '{n} Mal bestellt', { n: r.drink[1] })} />}
        </section>
      )}
    </Page>
  );
}
