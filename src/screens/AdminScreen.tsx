import { useEffect, useState } from 'react';
import { ADMIN_PAGE, api, type AdminCounts, type PubEdit, type ReportItem } from '../api';
import { Icon } from '../components/Icon';
import { Sentinel } from '../components/LongList';
import { SkeletonFeed } from '../components/Skeleton';
import { Confirm, Empty, Page } from '../components/ui';
import { formatDate, PUB_TYPE_LABEL, relativeTime } from '../lib/format';
import { t } from '../lib/i18n';
import { useApp } from '../state/app';

type View = 'offen' | 'erledigt' | 'meldungen';
type Kind = PubEdit['kind'];

const KIND_LABEL: Record<Kind, string> = { neu: t('Neue Kneipe'), aenderung: t('Änderung'), geschlossen: t('Geschlossen gemeldet') };
const KIND_ICON = { neu: 'pin-add', aenderung: 'edit', geschlossen: 'flag' } as const;

/**
 * Admin-Bereich: alle Anfragen zu Kneipen (neu, Änderung, geschlossen), offen und erledigt, sowie Meldungen.
 * Zugriff: nur mit is_admin. Die App blendet die Seite sonst aus; der Server liefert fremde Anfragen ohnehin nur Admins.
 */
export function AdminScreen() {
  const app = useApp();
  const [view, setView] = useState<View>('offen');
  const [kind, setKind] = useState<Kind | null>(null);
  const [items, setItems] = useState<PubEdit[] | null>(null);
  const [end, setEnd] = useState(false);
  const [counts, setCounts] = useState<AdminCounts | null>(null);
  const [reports, setReports] = useState<ReportItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [clearAsk, setClearAsk] = useState(false);

  const loadCounts = () => api.adminCounts().then(setCounts).catch(() => {});
  const load = () => {
    setItems(null);
    if (view === 'meldungen') {
      api.reportQueue().then(setReports).catch((e) => app.notify((e as Error).message, 'error'));
      return;
    }
    api.adminEdits({ status: view, kind }).then((l) => {
      setItems(l);
      setEnd(l.length < ADMIN_PAGE);
    }).catch((e) => {
      setItems([]);
      app.notify((e as Error).message, 'error');
    });
  };
  useEffect(() => {
    if (!app.user?.isAdmin) return;
    load();
    loadCounts();
    api.purgeOldEdits().catch(() => {}); // erledigte Anfragen: nur die letzten 5 bleiben
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, kind]);

  function more() {
    if (!items?.length || end || view === 'meldungen') return;
    api.adminEdits({ status: view, kind, before: items[items.length - 1].at }).then((l) => {
      setItems((x) => [...(x ?? []), ...l]);
      setEnd(l.length < ADMIN_PAGE);
    }).catch(() => setEnd(true));
  }

  async function decide(e: PubEdit, accept: boolean) {
    setBusy(e.id);
    // sofort aus der Liste „Offen“ nehmen
    setItems((x) => x?.filter((y) => y.id !== e.id) ?? null);
    try {
      await api.review(e.id, accept);
      app.notify(accept ? t('Angenommen.') : t('Abgelehnt.'), 'success');
      app.bump();
      loadCounts();
    } catch (err) {
      app.notify((err as Error).message, 'error');
      load();
    } finally {
      setBusy(null);
    }
  }

  if (!app.user?.isAdmin) {
    return (
      <Page onBack={app.pop} title={t('Kneipen genehmigen')}>
        <Empty icon="lock" title={t('Kein Zugriff')} text={t('Diese Seite gibt es nur für Admins. Den Admin-Status vergibt man in Supabase.')} />
      </Page>
    );
  }

  return (
    <Page onBack={app.pop} title={t('Kneipen genehmigen')} subtle>
      <h1 className="t-h2">{t('Kneipen genehmigen')}</h1>
      <p className="muted t-secondary" style={{ marginTop: 4 }}>{t('Anfragen zu Kneipen und gemeldete Beiträge. Deine eigenen Änderungen gelten sofort.')}</p>

      <div className="segmented" role="tablist" aria-label={t('Ansicht')} style={{ marginTop: 16 }}>
        {(['offen', 'erledigt', 'meldungen'] as View[]).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}>
            {v === 'offen' ? t('Offen') : v === 'erledigt' ? t('Verlauf') : t('Meldungen')}
            {v !== 'erledigt' && !!counts?.[v === 'offen' ? 'offen' : 'reports'] && <span className="seg-count">{counts[v === 'offen' ? 'offen' : 'reports']}</span>}
          </button>
        ))}
      </div>
      {view !== 'meldungen' && (
        <div className="chips chips-small" role="group" aria-label={t('Art')} style={{ marginTop: 12 }}>
          {([null, 'neu', 'aenderung', 'geschlossen'] as (Kind | null)[]).map((k) => (
            <button key={k ?? 'alle'} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k ? KIND_LABEL[k] : t('Alle')}
            </button>
          ))}
        </div>
      )}

      <div style={{ marginTop: 16 }}>
        {view === 'meldungen' ? (
          !reports ? <SkeletonFeed n={2} /> : reports.length === 0 ? (
            <Empty icon="flag" title={t('Keine Meldungen.')} text={t('Gemeldete Fotos und Texte erscheinen hier.')} />
          ) : (
            reports.map((r) => (
              <div className="feed-item" key={r.id}>
                <p className="t-caption muted">{t('Gemeldet von @{name}', { name: r.reporter })} · {relativeTime(r.at)}</p>
                <h3 className="t-body-strong" style={{ marginTop: 4 }}>{t('@{name} im {pub}', { name: r.author, pub: r.pubName })}</h3>
                {(r.drink || r.bartender) && <p className="t-secondary muted">{[r.drink && t(r.drink), r.bartender && `${t('Barkeeper')}: ${r.bartender}`].filter(Boolean).join(' · ')}</p>}
                {r.note && <p style={{ marginTop: 4 }}>{r.note}</p>}
                {r.photoUrl && <img className="feed-photo" src={r.photoUrl} alt={t('Gemeldetes Foto von {name}', { name: r.author })} loading="lazy" decoding="async" />}
                {!r.note && !r.photoUrl && !r.drink && !r.bartender && <p className="muted t-secondary">{t('Der Beitrag hat keinen Text und kein Foto mehr.')}</p>}
                <div className="row-gap" style={{ marginTop: 12 }}>
                  <button className="btn btn-danger" onClick={async () => { await api.resolveReport(r, true); app.notify(t('Text und Foto entfernt.'), 'success'); load(); loadCounts(); }}>{t('Inhalt entfernen')}</button>
                  <button className="btn btn-secondary" onClick={async () => { await api.resolveReport(r, false); load(); loadCounts(); }}>{t('Meldung verwerfen')}</button>
                </div>
              </div>
            ))
          )
        ) : !items ? <SkeletonFeed n={3} /> : items.length === 0 ? (
          <Empty icon="success" title={view === 'offen' ? t('Nichts zu prüfen.') : t('Noch nichts erledigt.')} text={view === 'offen' ? t('Neue Anfragen erscheinen hier und kommen als Mitteilung.') : t('Hier stehen die letzten 5 entschiedenen Anfragen. Ältere werden automatisch gelöscht.')} />
        ) : (
          <>
            {view === 'erledigt' && (
              <button className="btn btn-secondary btn-block" style={{ marginBottom: 16 }} onClick={() => setClearAsk(true)}>
                <Icon name="close" size={20} />{t('Verlauf leeren')}
              </button>
            )}
            {items.map((e) => <EditCard key={e.id} e={e} busy={busy === e.id} onDecide={view === 'offen' ? (a) => decide(e, a) : undefined} />)}
            <Sentinel onVisible={more} active={!end} />
          </>
        )}
      </div>
      {clearAsk && (
        <Confirm
          title={t('Verlauf leeren?')}
          text={t('Alle entschiedenen Anfragen und erledigten Meldungen werden endgültig gelöscht. Offene bleiben.')}
          confirm={t('Verlauf leeren')}
          danger
          onCancel={() => setClearAsk(false)}
          onConfirm={async () => {
            setClearAsk(false);
            try {
              const n = await api.adminClearHistory();
              app.notify(t('{n} Einträge gelöscht.', { n }), 'success');
              load();
              loadCounts();
            } catch (e) {
              app.notify((e as Error).message, 'error');
            }
          }}
        />
      )}
    </Page>
  );
}

/** Vorher → Nachher, mit durchgestrichenem alten Wert */
function Change({ label, from, to }: { label: string; from?: string; to: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {from !== undefined && <del className="muted">{from || t('leer')}</del>}
        {from !== undefined && <span aria-label={t('wird zu')}> → </span>}
        <strong>{to || t('leer')}</strong>
      </dd>
    </div>
  );
}

/** Eine Anfrage mit allen Angaben, Status und (wenn offen) Entscheidung */
function EditCard({ e, busy, onDecide }: { e: PubEdit; busy: boolean; onDecide?: (accept: boolean) => void }) {
  const app = useApp();
  const p = e.proposal;
  const name = e.kind === 'neu' ? p.name : e.pub?.name;
  const lat = p.lat ?? e.pub?.lat;
  const lon = p.lon ?? e.pub?.lon;
  const map = lat != null && lon != null ? `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=19/${lat}/${lon}` : null;
  return (
    <article className="feed-item admin-card">
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <p className="t-caption muted row-gap" style={{ gap: 6 }}>
          <Icon name={KIND_ICON[e.kind]} size={16} />
          {KIND_LABEL[e.kind]} · {t('von @{name}', { name: e.username })} · <span title={formatDate(e.at)}>{relativeTime(e.at)}</span>
        </p>
        <span className={`status-tag ${e.status}`}>{e.status === 'offen' ? t('offen') : e.status === 'angenommen' ? t('angenommen') : t('abgelehnt')}</span>
      </div>
      <h2 className="t-h3" style={{ marginTop: 4 }}>{name || '–'}</h2>

      <dl className="admin-facts">
        {e.kind === 'neu' && (
          <>
            <div><dt>{t('Art')}</dt><dd>{PUB_TYPE_LABEL[p.type ?? 'kneipe']}</dd></div>
            <div><dt>{t('Adresse')}</dt><dd>{[p.address, p.city].filter(Boolean).join(', ') || '–'}</dd></div>
            {p.addressVerified !== undefined && (
              <div>
                <dt>OpenStreetMap</dt>
                <dd className={`addr-state ${p.addressVerified ? 'ok' : 'warn'}`} style={{ marginTop: 0 }}>
                  <Icon name={p.addressVerified ? 'success' : 'warning'} size={16} />
                  {p.addressVerified ? t('Adresse in OpenStreetMap gefunden') : t('Adresse nicht bestätigt, bitte genau prüfen')}
                </dd>
              </div>
            )}
          </>
        )}
        {e.kind === 'aenderung' && (
          <>
            {/* alter Wert wird beim Einreichen gemerkt, so bleibt die Änderung auch nach der Entscheidung sichtbar */}
            {p.name && <Change label={t('Name')} from={p.vorher?.name ?? (e.status === 'offen' ? e.pub?.name : undefined)} to={p.name} />}
            {p.openingHours !== undefined && p.openingHours !== null && <Change label={t('Öffnungszeiten')} from={p.vorher?.openingHours ?? (e.status === 'offen' ? e.pub?.openingHours ?? '' : undefined)} to={p.openingHours} />}
          </>
        )}
        {e.kind === 'geschlossen' && e.pub && <div><dt>{t('Adresse')}</dt><dd>{[e.pub.address, e.pub.city].filter(Boolean).join(', ') || '–'}</dd></div>}
        {e.status !== 'offen' && e.reviewer && <div><dt>{t('Entschieden von')}</dt><dd>@{e.reviewer}</dd></div>}
      </dl>

      {p.photoUrl && <img className="feed-photo" src={p.photoUrl} alt={t('Foto von {name}', { name: name ?? '' })} loading="lazy" decoding="async" />}

      <div className="row-gap" style={{ marginTop: 12 }}>
        {map && <a className="btn btn-text" style={{ paddingLeft: 0 }} href={map} target="_blank" rel="noreferrer"><Icon name="map" size={18} /> {t('Auf der Karte ansehen')}</a>}
        {e.pub && e.status !== 'abgelehnt' && <button className="btn btn-text" onClick={() => app.push({ kind: 'pub', id: e.pub!.id })}>{t('Zur Kneipe')}</button>}
      </div>
      {onDecide && (
        <div className="row-gap" style={{ marginTop: 4 }}>
          <button className="btn btn-primary" disabled={busy} onClick={() => onDecide(true)}>{t('Annehmen')}</button>
          <button className="btn btn-secondary" disabled={busy} onClick={() => onDecide(false)}>{t('Ablehnen')}</button>
        </div>
      )}
    </article>
  );
}
