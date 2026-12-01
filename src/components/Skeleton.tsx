import { t } from '../lib/i18n';

// Platzhalter in der Form des späteren Inhalts, solange Daten laden. Für VoiceOver: „Lädt“.

function Bar({ w = '100%', h = 14, r }: { w?: number | string; h?: number; r?: number }) {
  return <span className="sk" style={{ width: w, height: h, borderRadius: r }} />;
}

/** Listenzeilen (Icon oder Profilbild, Titel, Unterzeile) */
export function SkeletonRows({ n = 4, avatar = false }: { n?: number; avatar?: boolean }) {
  return (
    <div className="list sk-wrap" role="status" aria-label={t('Lädt')}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="list-row" style={{ cursor: 'default' }}>
          <Bar w={avatar ? 40 : 24} h={avatar ? 40 : 24} r={avatar ? 999 : 6} />
          <div className="grow" style={{ display: 'grid', gap: 8 }}>
            <Bar w={`${55 + ((i * 17) % 30)}%`} h={16} />
            <Bar w={`${35 + ((i * 23) % 30)}%`} h={12} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Kennzahlen: große Kachel und drei kleine */
export function SkeletonStats() {
  return (
    <div className="stats-panel sk-wrap" role="status" aria-label={t('Lädt')}>
      <div className="stat-hero" style={{ borderColor: 'var(--border-subtle)', background: 'var(--surface)' }}>
        <Bar w={56} h={56} r={999} />
        <div style={{ display: 'grid', gap: 10, flex: 1 }}>
          <Bar w={60} h={36} />
          <Bar w="50%" h={14} />
        </div>
      </div>
      <div className="stats stats-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="stat" style={{ gap: 8 }}>
            <Bar w={20} h={20} r={6} />
            <Bar w={36} h={26} />
            <Bar w="70%" h={12} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Beiträge im Feed */
export function SkeletonFeed({ n = 3 }: { n?: number }) {
  return (
    <div className="sk-wrap" role="status" aria-label={t('Lädt')}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} style={{ marginBottom: 12 }}>
          <div className="row-gap" style={{ padding: '4px 0 8px' }}>
            <Bar w={32} h={32} r={999} />
            <Bar w={80} h={12} />
          </div>
          <div className="feed-item" style={{ display: 'grid', gap: 10 }}>
            <Bar w="70%" h={16} />
            <Bar w="40%" h={12} />
            {i === 0 && <Bar h={180} r={12} />}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Kneipenseite: Symbol, Name, Kacheln, Adresse, Karte */
export function SkeletonPub() {
  return (
    <div className="sk-wrap" role="status" aria-label={t('Lädt')} style={{ display: 'grid', gap: 14 }}>
      <Bar w={32} h={32} r={8} />
      <Bar w="75%" h={34} />
      <Bar w={150} h={28} r={999} />
      <div className="pub-stats" style={{ marginTop: 0 }}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="pub-stat" style={{ gap: 8 }}>
            <Bar w={20} h={20} r={6} />
            <Bar w={44} h={22} />
            <Bar w="80%" h={11} />
          </div>
        ))}
      </div>
      <Bar w="60%" h={16} />
      <Bar h={180} r={12} />
    </div>
  );
}

/** Profilkopf eines anderen Nutzers */
export function SkeletonProfile() {
  return (
    <div className="sk-wrap" role="status" aria-label={t('Lädt')} style={{ display: 'grid', gap: 12 }}>
      <Bar w={96} h={96} r={999} />
      <Bar w="55%" h={30} />
      <Bar w="35%" h={14} />
      <div style={{ marginTop: 12 }}><SkeletonStats /></div>
    </div>
  );
}
