import type { CheckIn } from '../api';
import { formatDate } from '../lib/format';
import { t } from '../lib/i18n';

/** Kachel im eigenen Feed: dein Foto, sonst ein blaues Platzhalterbild mit dem App-Zeichen */
export function PhotoTile({ c, onClick }: { c: CheckIn; onClick: () => void }) {
  const url = c.details?.photoUrl;
  return (
    <button className="photo-tile" onClick={onClick} aria-label={t('{pub}, {date}', { pub: c.pub.name, date: formatDate(c.at) })}>
      {url ? (
        <img src={url} alt="" loading="lazy" decoding="async" />
      ) : (
        <span className="photo-ph" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.5 9.5 5 4.5h14l1.5 5a2.83 2.83 0 0 1-5.67 0 2.83 2.83 0 0 1-5.66 0 2.83 2.83 0 0 1-5.67 0Z" fill="#F5A31A" stroke="#F5A31A" />
            <path d="M5 12.5v7h14v-7" />
            <path d="M10 19.5v-3.5a2 2 0 0 1 4 0v3.5" />
          </svg>
        </span>
      )}
      <span className="photo-cap">{c.pub.name}</span>
    </button>
  );
}
