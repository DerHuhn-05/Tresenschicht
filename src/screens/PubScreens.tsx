import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type CheckIn, type FriendAtPub, type PubTopEntry, type Pub, type PubCategory, type PubFeature, type PubType } from '../api';
import { Icon, type IconName } from '../components/Icon';
import { Avatar, Confirm, Field, Notice, Page, PhotoPicker, Sheet } from '../components/ui';
import { formatDate, formatDistance, plural, PUB_TYPE_LABEL, relativeTime, routeLinks } from '../lib/format';
import { distanceM, type LatLon } from '../lib/geo';
import { GPS_ALLOWANCE_M, MAX_ACCURACY_M, RADIUS_M, REFUSAL_TEXT } from '../lib/rules';
import { PubMap, type PubMapHandle } from '../map/LazyMap';
import { metersBetween, placeLabel, reverseAddress, sameAddress, searchAddress, streetLine, type Place } from '../lib/geocode';
import markerLight from '../assets/pub-marker.svg';
import { useApp } from '../state/app';
import { t } from '../lib/i18n';
import { SkeletonPub } from '../components/Skeleton';

export const typeIcon = (ty: PubType): IconName => (ty === 'bar' ? 'bar' : ty === 'biergarten' ? 'biergarten' : 'pub');

export const FEATURE_LABEL: Record<PubFeature, string> = {
  outdoor: t('Außenbereich'),
  darts: t('Dart'),
  cards: t('Kartenzahlung'),
  wheelchair: t('Rollstuhlgerecht'),
  smoking: t('Rauchen erlaubt'),
};
/** Ausstattung als Zusatzfilter in der Suche (Rauchen steckt in der Kategorie Raucherkneipe) */
const FEATURES: PubFeature[] = ['outdoor', 'darts', 'cards', 'wheelchair'];
/** Angaben auf der Kneipenseite */
const SHOWN_FEATURES: PubFeature[] = [...FEATURES, 'smoking'];

const CATEGORIES: { id: PubCategory; label: string; icon: IconName }[] = [
  { id: 'kneipe', label: t('Kneipe'), icon: 'pub' },
  { id: 'raucherkneipe', label: t('Raucherkneipe'), icon: 'smoking' },
  { id: 'bar', label: t('Bar'), icon: 'bar' },
  { id: 'biergarten', label: t('Biergarten'), icon: 'biergarten' },
];

/** „Check-in“ nicht am Bindestrich umbrechen */
const nobreak = (s: string) => s.replace(/-/g, '\u2011');

export function PubDetail({ id }: { id: string }) {
  const app = useApp();
  const [pub, setPub] = useState<Pub | null | undefined>(undefined);
  const [visits, setVisits] = useState<CheckIn[]>([]);
  const [edit, setEdit] = useState(false);
  const [closedAsk, setClosedAsk] = useState(false);
  const [adminEdit, setAdminEdit] = useState(false);
  const [routeSheet, setRouteSheet] = useState(false);
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [saved, setSaved] = useState(false);
  const [friends, setFriends] = useState<FriendAtPub[]>([]);
  const [top, setTop] = useState<PubTopEntry[]>([]);
  const [rankView, setRankView] = useState<'all' | 'friends'>('all');

  // Rangliste dieser Kneipe: du und deine Freunde, meiste Check-ins zuerst (mehr sehen Datenschutz und Zugriffsregeln nicht vor)
  const ranking = useMemo(() => {
    const me = app.user;
    const list = friends.map((f) => ({ user: f.user, visits: f.visits, lastAt: f.lastAt, self: false }));
    if (me && visits.length) {
      list.push({ user: { id: me.id, username: me.username, avatarUrl: me.avatarUrl, firstName: me.firstName, lastName: me.lastName, friendship: 'self' }, visits: visits.length, lastAt: visits.reduce((m, v) => (v.at > m ? v.at : m), visits[0].at), self: true });
    }
    return list.sort((a, b) => b.visits - a.visits || b.lastAt.localeCompare(a.lastAt));
  }, [friends, visits, app.user]);

  useEffect(() => {
    api.getPub(id).then(setPub);
    api.checkIns(undefined, id).then(setVisits);
    api.friendsAtPub(id).then(setFriends).catch(() => setFriends([]));
    api.pubTop(id).then(setTop).catch(() => setTop([]));
    api.bookmarks().then((b) => setSaved(b.some((p) => p.id === id))).catch(() => {});
  }, [id, app.version]);

  if (pub === undefined) return <Page onBack={app.pop} title={t('Kneipe')}><SkeletonPub /></Page>;
  if (pub === null) return <Page onBack={app.pop} title={t('Kneipe')}><p>{t('Diese Kneipe gibt es nicht mehr.')}</p></Page>;

  const dist = app.location.pos ? distanceM(app.location.pos, pub) : null;
  const near = dist !== null && dist <= RADIUS_M + Math.min(app.location.accuracy ?? 0, GPS_ALLOWANCE_M);

  return (
    <Page onBack={app.pop} title={PUB_TYPE_LABEL[pub.type]}>
      <div className="row-gap" style={{ marginBottom: 8 }}>
        <Icon name={typeIcon(pub.type)} size={32} />
      </div>
      <h1 className="t-h1">{pub.name}</h1>
      {/* Hast du die Kneipe schon? Gesammelt hervorgehoben, sonst gedämpft */}
      <p className={`collect-state${visits.length ? ' is-collected' : ''}`}>
        <Icon name={visits.length ? 'checkin' : 'pin'} size={18} muted={!visits.length} />
        {visits.length ? t('In deiner Sammlung') : t('Noch nicht besucht')}
      </p>

      <div className="pub-stats">
        <div className="pub-stat">
          <Icon name="route" size={20} />
          <span className="n">{dist !== null ? formatDistance(dist) : '–'}</span>
          <span className="l">{t('Entfernung')}</span>
        </div>
        <div className={`pub-stat${visits.length ? ' is-hot' : ''}`}>
          <Icon name="checkin" size={20} muted={!visits.length} />
          <span className="n">{visits.length}</span>
          <span className="l">{nobreak(t(visits.length === 1 ? 'Dein Check-in' : 'Deine Check-ins'))}</span>
        </div>
        {friends.length > 0 ? (
          <div className="pub-stat">
            <Icon name="friends" size={20} />
            <span className="n">{friends.length}</span>
            <span className="l">{t(friends.length === 1 ? 'Freund war hier' : 'Freunde waren hier')}</span>
          </div>
        ) : (
          <div className="pub-stat">
            <Icon name="friends" size={20} muted />
            <span className="n">0</span>
            <span className="l">{t('Freunde waren hier')}</span>
          </div>
        )}
      </div>


      <dl className="info-rows">
        <div className="info-row">
          <Icon name="pin" size={22} />
          <div>
            <dt>{t('Adresse')}:</dt>
            <dd>
              {[pub.address, pub.city].filter(Boolean).join(', ') || '–'}
            </dd>
          </div>
        </div>
        {pub.openingHours && (
          <div className="info-row">
            <Icon name="calendar" size={22} />
            <div>
              <dt>{t('Öffnungszeiten')}:</dt>
              <dd>{pub.openingHours}</dd>
            </div>
          </div>
        )}
      </dl>

      {top.some((x) => !x.isSelf) || friends.length > 0 ? (
        <section className="section" aria-label={t('Rangliste')}>
          <h2 className="t-h3 section-title">{t('Rangliste')}</h2>
          <div className="segmented" role="tablist" aria-label={t('Rangliste')} style={{ marginBottom: 12 }}>
            <button role="tab" aria-selected={rankView === 'all'} onClick={() => setRankView('all')}>{t('Alle')}</button>
            <button role="tab" aria-selected={rankView === 'friends'} onClick={() => setRankView('friends')}>{t('Freunde')}</button>
          </div>
          <ul className="list">
            {(rankView === 'all' ? top.map((x) => ({ user: x.user, visits: x.visits, self: x.isSelf, friend: x.isFriend, lastAt: '' })) : ranking.slice(0, 5).map((x) => ({ ...x, friend: !x.self }))).map((f, i) => (
              <li key={f.user.id}>
                <button className="list-row" onClick={() => !f.self && app.push({ kind: 'user', id: f.user.id })} style={f.self ? { cursor: 'default' } : undefined}>
                  <span className={`rank-no${i === 0 ? ' first' : ''}`} aria-label={t('Platz {n}', { n: i + 1 })}>{i + 1}</span>
                  <Avatar url={f.user.avatarUrl} name={f.user.username} size="sm" />
                  <div className="grow">
                    <div className={`title${f.friend ? ' friend-name' : ''}`}>
                      {f.self ? t('Du') : f.user.firstName ? `${f.user.firstName} ${f.user.lastName ?? ''}`.trim() : `@${f.user.username}`}
                      {f.friend && rankView === 'all' && <span className="friend-tag">{t('Freund')}</span>}
                    </div>
                    <div className="sub">{plural(f.visits, 'Check-in', 'Check-ins')}{f.lastAt ? ` · ${relativeTime(f.lastAt)}` : ''}</div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
          {rankView === 'friends' && ranking.length === 0 && <p className="muted t-secondary">{t('Noch keine Freunde hier.')}</p>}
        </section>
      ) : null}
      {SHOWN_FEATURES.some((f) => pub.features?.[f]) && (
        <ul className="chips" style={{ marginTop: 12, padding: 0, listStyle: 'none' }} aria-label={t('Ausstattung')}>
          {SHOWN_FEATURES.filter((f) => pub.features?.[f]).map((f) => (
            <li key={f} className="tag">{FEATURE_LABEL[f]}</li>
          ))}
        </ul>
      )}
      {pub.status === 'geschlossen' && (
        <div style={{ marginTop: 16 }}>
          <Notice icon="warning">{t('Diese Kneipe ist als geschlossen gemeldet.')}</Notice>
        </div>
      )}
      {pub.status === 'zu_pruefen' && (
        <div style={{ marginTop: 16 }}>
          <Notice icon="clock">{t('Neu eingetragen: Wir prüfen die Kneipe noch. Danach sehen sie alle auf der Karte.')}</Notice>
        </div>
      )}

      <div style={{ height: 180, position: 'relative', marginTop: 20, borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
        <PubMap pubs={[pub]} collected={visits.length ? new Set([pub.id]) : undefined} selectedId={pub.id} initialCenter={pub} initialZoom={16} userPos={app.location.pos} label={t('Karte: {name}', { name: pub.name })} />
      </div>

      <div className="btn-stack" style={{ marginTop: 20 }}>
        {near && !app.lockedUntil && (
          <button className="btn btn-primary btn-block" onClick={() => app.offerCheckIn([{ ...pub, distance: dist! }])}>
            <Icon name="checkin" />
            {t('Hier einchecken')}
          </button>
        )}
        {!near && <p className="t-caption muted">{t('Einchecken geht vor Ort, wenn du höchstens {n} m entfernt bist.', { n: RADIUS_M })}</p>}
        <button className="btn btn-secondary btn-block" onClick={() => setRouteSheet(true)}>
          <Icon name="route" />
          {t('Route')}
        </button>
        <button
          className="btn btn-secondary btn-block"
          aria-pressed={saved}
          onClick={async () => {
            const on = !saved;
            setSaved(on);
            try {
              await api.setBookmark(pub.id, on);
              app.notify(on ? t('Auf deiner Merkliste.') : t('Von der Merkliste entfernt.'), 'success');
              app.bump();
            } catch (e) {
              setSaved(!on);
              app.notify((e as Error).message, 'error');
            }
          }}
        >
          <Icon name={saved ? 'bookmark-filled' : 'bookmark'} />
          {saved ? t('Gemerkt') : t('Will ich hin')}
        </button>
      </div>

      <section className="section">
        <h2 className="t-h3 section-title">{t('Deine Check-ins')}</h2>
        {visits.length === 0 ? (
          <p className="muted">{t('Du warst noch nicht hier.')}</p>
        ) : (
          <ul className="list">
            {visits.map((v) => (
              <li key={v.id}>
                <button className="list-row" onClick={() => app.push({ kind: 'details', checkinId: v.id })}>
                  <Icon name="calendar" />
                  <div className="grow">
                    <div className="title">{formatDate(v.at)}</div>
                    <div className="sub">{[v.details?.drink && t(v.details.drink), v.details?.bartender && `${t('Barkeeper')}: ${v.details.bartender}`].filter(Boolean).join(' · ') || t('Details hinzufügen')}</div>
                  </div>
                  <span className="chev"><Icon name="chevron-right" /></span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!app.user?.isAdmin && <section className="section">
        <h2 className="t-h3 section-title">{t('Stimmt etwas nicht?')}</h2>
        <ul className="list">
          <li>
            <button className="list-row" onClick={() => setEdit(true)}>
              <Icon name="edit" />
              <div className="grow"><div className="title">{t('Änderung vorschlagen')}</div><div className="sub">{t('Name oder Öffnungszeiten')}</div></div>
              <span className="chev"><Icon name="chevron-right" /></span>
            </button>
          </li>
          <li>
            <button className="list-row" onClick={() => setClosedAsk(true)}>
              <Icon name="flag" />
              <div className="grow"><div className="title">{t('Geschlossen melden')}</div></div>
            </button>
          </li>
        </ul>
        <p className="t-caption muted" style={{ marginTop: 8 }}>{t('Vorschläge werden geprüft, bevor alle sie sehen.')}</p>
      </section>}
      {app.user?.isAdmin && (
        <section className="section">
          <h2 className="t-h3 section-title">{t('Admin')}</h2>
          <ul className="list">
            <li>
              <button className="list-row" onClick={() => setAdminEdit(true)}>
                <Icon name="edit" />
                <div className="grow"><div className="title">{t('Kneipe bearbeiten')}</div><div className="sub">{t('Gilt sofort für alle')}</div></div>
                <span className="chev"><Icon name="chevron-right" /></span>
              </button>
            </li>
            <li>
              <button className="list-row" onClick={() => setDeleteAsk(true)}>
                <Icon name="delete" />
                <div className="grow"><div className="title danger-text">{t('Kneipe löschen')}</div></div>
              </button>
            </li>
          </ul>
        </section>
      )}
      <p className="t-legal muted" style={{ marginTop: 32 }}>
        {t('Quelle')}: {pub.source === 'osm' ? '© OpenStreetMap contributors' : t('von Nutzern eingetragen')}
      </p>

      {routeSheet && (
        <Sheet label={t('Route zu {name}', { name: pub.name })} onClose={() => setRouteSheet(false)}>
          <h2 className="t-h2" tabIndex={-1} style={{ marginBottom: 4 }}>{t('Route planen')}</h2>
          <p className="muted t-secondary" style={{ marginBottom: 16 }}>{t('Öffnet die Karten-App. Sie nimmt deinen Standort als Start. Wir geben ihn nicht weiter.')}</p>
          <ul className="list">
            {([['apple', t('Apple Karten')], ['google', 'Google Maps'], ['osm', 'OpenStreetMap']] as const).map(([k, label]) => (
              <li key={k}>
                <a className="list-row" href={routeLinks(pub)[k]} target="_blank" rel="noreferrer" onClick={() => setRouteSheet(false)}>
                  <Icon name="route" />
                  <div className="grow"><div className="title">{label}</div></div>
                  <span className="chev"><Icon name="chevron-right" /></span>
                </a>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {edit && <EditPub pub={pub} onClose={() => setEdit(false)} />}
      {adminEdit && <AdminEditPub pub={pub} onClose={() => setAdminEdit(false)} onSaved={(p) => { setPub(p); app.bump(); }} />}
      {deleteAsk && (
        <Confirm
          title={t('„{name}“ löschen?', { name: pub.name })}
          text={t('Die Kneipe verschwindet für alle. Auch alle Check-ins, Notizen und offenen Vorschläge dazu werden gelöscht. Das lässt sich nicht rückgängig machen.')}
          confirm={t('Endgültig löschen')}
          danger
          onCancel={() => setDeleteAsk(false)}
          onConfirm={async () => {
            setDeleteAsk(false);
            try {
              await api.adminDeletePub(pub.id);
              app.notify(t('Kneipe gelöscht.'), 'success');
              app.bump();
              app.pop();
            } catch (e) {
              app.notify((e as Error).message, 'error');
            }
          }}
        />
      )}
      {closedAsk && (
        <Confirm
          title={t('Geschlossen melden?')}
          text={t('Wir prüfen die Meldung. Ist {name} wirklich zu, verschwindet die Kneipe von der Karte. Deine Check-ins bleiben in deiner Sammlung.', { name: pub.name })}
          confirm={t('Geschlossen melden')}
          onCancel={() => setClosedAsk(false)}
          onConfirm={async () => {
            setClosedAsk(false);
            if (await api.myOpenEdit(pub.id, 'geschlossen').catch(() => null)) return app.notify(t('Du hast diese Kneipe schon gemeldet. Wir prüfen es noch.'), 'info');
            await api.reportClosed(pub.id);
            app.notify(t('Danke. Wir prüfen die Meldung.'), 'success');
          }}
        />
      )}
    </Page>
  );
}

/** Vollbild-Karte: Karte schieben, bis der Pin auf dem Eingang liegt, dann übernehmen. Vorhandene Kneipen sind zu sehen (gegen Doppelte). */
function PickOnMap({ start, onClose, onPick }: { start?: LatLon; onClose: () => void; onPick: (c: LatLon) => void }) {
  const [center, setCenter] = useState<LatLon | undefined>(start);
  const app = useApp();
  return (
    <Page onBack={onClose} title={t('Standort wählen')}>
      <div style={{ position: 'absolute', inset: 0, top: 'calc(env(safe-area-inset-top) + 53px)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
          <PubMap
            loadTile={(z, x, y) => api.pubTile(z, x, y)}
            dataVersion={app.version}
            initialCenter={start}
            initialZoom={start ? 18 : 6}
            userPos={app.location.pos}
            onMove={(_, c) => setCenter(c)}
            label={t('Standort der neuen Kneipe wählen')}
          />
          <img src={markerLight} alt="" width={40} height={48} style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -100%)', pointerEvents: 'none' }} />
        </div>
        <div style={{ padding: '12px 16px calc(12px + env(safe-area-inset-bottom))', background: 'var(--bg)', borderTop: '1px solid var(--border-subtle)' }}>
          <p className="t-secondary muted" style={{ marginBottom: 8 }}>{t('Schieb die Karte, bis der Pin auf dem Eingang liegt.')}</p>
          <button className="btn btn-primary btn-block" disabled={!center} onClick={() => center && onPick(center)}>{t('Diesen Ort übernehmen')}</button>
        </div>
      </div>
    </Page>
  );
}

/** Admin: alle Angaben der Kneipe direkt ändern */
function AdminEditPub({ pub, onClose, onSaved }: { pub: Pub; onClose: () => void; onSaved: (p: Pub) => void }) {
  const app = useApp();
  const [f, setF] = useState({ name: pub.name, type: pub.type, address: pub.address, city: pub.city, hours: pub.openingHours ?? '', status: pub.status });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Page onBack={onClose} title={t('Kneipe bearbeiten')}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api.adminUpdatePub(pub.id, { name: f.name, type: f.type, address: f.address, city: f.city, openingHours: f.hours, status: f.status });
            onSaved({ ...pub, name: f.name.trim(), type: f.type, address: f.address.trim(), city: f.city.trim(), status: f.status, openingHours: f.hours.trim() || undefined });
            app.notify(t('Gespeichert.'), 'success');
            onClose();
          } catch (err) {
            app.notify((err as Error).message, 'error');
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={t('Name')}>{(id) => <input id={id} className="input" value={f.name} onChange={(e) => set('name', e.target.value)} required maxLength={80} />}</Field>
        <Field label={t('Art')}>
          {(id) => (
            <select id={id} className="input" value={f.type} onChange={(e) => set('type', e.target.value as PubType)}>
              {(['kneipe', 'bar', 'biergarten'] as PubType[]).map((x) => <option key={x} value={x}>{PUB_TYPE_LABEL[x]}</option>)}
            </select>
          )}
        </Field>
        <Field label={t('Adresse')}>{(id) => <input id={id} className="input" value={f.address} onChange={(e) => set('address', e.target.value)} maxLength={160} />}</Field>
        <Field label={t('Stadt')}>{(id) => <input id={id} className="input" value={f.city} onChange={(e) => set('city', e.target.value)} maxLength={80} />}</Field>
        <Field label={t('Öffnungszeiten')}>{(id) => <input id={id} className="input" value={f.hours} onChange={(e) => set('hours', e.target.value)} maxLength={120} />}</Field>
        <Field label={t('Status')}>
          {(id) => (
            <select id={id} className="input" value={f.status} onChange={(e) => set('status', e.target.value as Pub['status'])}>
              <option value="aktiv">{t('Aktiv')}</option>
              <option value="geschlossen">{t('Geschlossen')}</option>
              <option value="zu_pruefen">{t('Wird geprüft')}</option>
            </select>
          )}
        </Field>
        <button className="btn btn-primary btn-block" style={{ marginTop: 32 }} disabled={busy || !f.name.trim()}>{t('Speichern')}</button>
      </form>
    </Page>
  );
}

function EditPub({ pub, onClose }: { pub: Pub; onClose: () => void }) {
  const app = useApp();
  const [name, setName] = useState(pub.name);
  const [hours, setHours] = useState(pub.openingHours ?? '');
  const changed = name.trim() !== pub.name || hours.trim() !== (pub.openingHours ?? '');
  // schon ein offener Vorschlag von dir? Dann steht er im Formular und ein neuer ersetzt ihn
  const [earlier, setEarlier] = useState(false);
  useEffect(() => {
    api.myOpenEdit(pub.id, 'aenderung').then((p) => {
      if (!p) return;
      setEarlier(true);
      if (p.name) setName(p.name);
      if (p.openingHours !== undefined) setHours(p.openingHours);
    }).catch(() => {});
  }, [pub.id]);
  return (
    <Page onBack={onClose} title={t('Änderung vorschlagen')}>
      {earlier && <div style={{ marginBottom: 16 }}><Notice>{t('Du hast zu dieser Kneipe schon einen Vorschlag gemacht, der noch geprüft wird. Ein neuer ersetzt den alten.')}</Notice></div>}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const patch: Partial<Pub> = {};
          if (name.trim() !== pub.name) patch.name = name.trim();
          if (hours.trim() !== (pub.openingHours ?? '')) patch.openingHours = hours.trim();
          await api.proposeEdit(pub.id, patch);
          app.notify(t('Danke. Dein Vorschlag wird geprüft.'), 'success');
          onClose();
        }}
      >
        <Field label={t('Name')}>{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />}</Field>
        <Field label={t('Öffnungszeiten')} hint={t('Zum Beispiel: Mo–Sa 18–2 Uhr')}>
          {(id, d) => <input id={id} aria-describedby={d} className="input" value={hours} onChange={(e) => setHours(e.target.value)} maxLength={120} />}
        </Field>
        <button className="btn btn-primary btn-block" style={{ marginTop: 32 }} disabled={!changed || !name.trim()}>
          {t('Vorschlag senden')}
        </button>
      </form>
    </Page>
  );
}

export function SearchScreen() {
  const app = useApp();
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<PubFeature[]>([]);
  const [category, setCategory] = useState<PubCategory | null>(null);
  const [results, setResults] = useState<Pub[] | null>(null);
  const near = app.location.pos;
  // Ohne Suchtext, aber mit Kategorie: die nächsten Treffer um deinen Standort
  const nearby = !q.trim() && !!category && !!near;
  useEffect(() => {
    if (!q.trim() && !nearby) return setResults(null);
    const timer = setTimeout(() => api.searchPubs(q, { features: filters, category, near }).then(setResults).catch(() => setResults([])), 220);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, filters, category, nearby]);
  return (
    <Page onBack={app.pop} title={t('Suchen')}>
      <div className="input-icon">
        <Icon name="search" />
        <input
          className="input"
          type="search"
          placeholder={t('Name oder Stadt, z. B. Anker Hamburg')}
          aria-label={t('Kneipe oder Stadt suchen')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
          enterKeyHint="search"
        />
      </div>
      <p className="filter-label" id="cat-label">{t('Kategorie')}</p>
      <div className="chips category-chips" role="group" aria-labelledby="cat-label">
        {CATEGORIES.map((c) => {
          const on = category === c.id;
          return (
            <button key={c.id} type="button" className="chip" aria-pressed={on} onClick={() => setCategory(on ? null : c.id)}>
              <Icon name={c.icon} size={20} muted={!on} />
              {c.label}
            </button>
          );
        })}
      </div>
      <p className="filter-label" id="feat-label">{t('Ausstattung')}</p>
      <div className="chips chips-small" role="group" aria-labelledby="feat-label">
        {FEATURES.map((f) => {
          const on = filters.includes(f);
          return (
            <button key={f} type="button" className="chip" aria-pressed={on} onClick={() => setFilters(on ? filters.filter((x) => x !== f) : [...filters, f])}>
              {on && <Icon name="check" size={16} />}
              {FEATURE_LABEL[f]}
            </button>
          );
        })}
      </div>
      <div style={{ marginTop: 20 }}>
        {results === null ? (
          <p className="muted">
            {category && !near
              ? t('Gib einen Namen oder eine Stadt ein. Ohne Suchtext zeigt die Kategorie die nächsten Treffer, sobald dein Standort bekannt ist.')
              : t('Suche nach Name und Stadt oder wähle eine Kategorie für Treffer in deiner Nähe. Kategorie und Ausstattung zeigen nur Kneipen, bei denen das in OpenStreetMap eingetragen ist.')}
          </p>
        ) : results.length === 0 ? (
          <div className="stack">
            <p>{t('Keine Kneipe gefunden.')}</p>
            <button className="btn btn-secondary" onClick={() => app.push({ kind: 'addPub', pos: app.location.pos })}>
              <Icon name="pin-add" />
              {t('Kneipe fehlt?')}
            </button>
          </div>
        ) : (
          <>
          {nearby && <p className="t-secondary muted" style={{ marginBottom: 8 }}>{t('In deiner Nähe')}</p>}
          <ul className="list" aria-label={t('{n} Treffer', { n: results.length })}>
            {results.map((p) => (
              <li key={p.id}>
                <button className="list-row" onClick={() => app.push({ kind: 'pub', id: p.id })}>
                  <Icon name={typeIcon(p.type)} />
                  <div className="grow">
                    <div className="title">{p.name}</div>
                    <div className="sub">
                      {PUB_TYPE_LABEL[p.type]} · {[p.address, p.city].filter(Boolean).join(', ')}
                      {app.location.pos ? ` · ${formatDistance(distanceM(app.location.pos, p))}` : ''}
                    </div>
                  </div>
                  <span className="chev"><Icon name="chevron-right" /></span>
                </button>
              </li>
            ))}
          </ul>
          </>
        )}
      </div>
    </Page>
  );
}

/** D2: Fehlende Kneipe eintragen. Landet zuerst in der Prüfliste; vorher „Meinst du …?“. */
export function AddPub({ pos }: { pos?: LatLon }) {
  const app = useApp();
  const [name, setName] = useState('');
  const [type, setType] = useState<PubType>('kneipe');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [manualCity, setManualCity] = useState(false);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [where, setWhere] = useState<LatLon | undefined>(pos);
  const [full, setFull] = useState(false);
  const [similar, setSimilar] = useState<Pub[] | null>(null);
  const [sending, setSending] = useState(false);

  // Adresse mit OpenStreetMap abgleichen: Vorschläge beim Tippen, Adresse am Pin, Prüfstatus
  const mapRef = useRef<PubMapHandle>(null);
  const [suggest, setSuggest] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [verified, setVerified] = useState<Place | null>(null);
  const [atPin, setAtPin] = useState<Place | null>(null);
  const [geoDown, setGeoDown] = useState(false);
  const typed = useRef(false);

  useEffect(() => {
    if (!typed.current) return;
    const q = address.trim();
    if (q.length < 3) {
      setSuggest([]);
      setVerified(null);
      return;
    }
    const ctrl = new AbortController();
    setChecking(true);
    const timer = setTimeout(async () => {
      try {
        const near = where ?? app.location.pos;
        let list = await searchAddress(q, near, ctrl.signal);
        // nichts Passendes: mit Stadt noch einmal genauer
        if (city.trim() && !list.some((p) => sameAddress(address, city, p))) {
          const withCity = await searchAddress(`${q}, ${city.trim()}`, near, ctrl.signal);
          if (withCity.length) list = withCity;
        }
        setSuggest(list);
        setVerified(list.find((p) => sameAddress(address, city, p)) ?? null);
        setGeoDown(false);
      } catch {
        if (!ctrl.signal.aborted) setGeoDown(true);
      } finally {
        if (!ctrl.signal.aborted) setChecking(false);
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, city]);

  // Was liegt laut OpenStreetMap am Pin? (nach dem Verschieben der Karte)
  useEffect(() => {
    if (!where) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      reverseAddress(where, ctrl.signal)
        .then((p) => {
          setAtPin(p);
          if (p?.city && !manualCity) setCity(p.city);
          setGeoDown(false);
        })
        .catch(() => !ctrl.signal.aborted && setGeoDown(true));
    }, 700);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [where?.lat, where?.lon]);

  /** Vorschlag oder Adresse am Pin übernehmen: Feld, Stadt und (bei Vorschlag) Pin setzen */
  function pick(p: Place, movePin = true) {
    typed.current = false;
    setAddress(streetLine(p));
    if (p.city && !manualCity) setCity(p.city);
    setVerified(p);
    setSuggest([]);
    setOpen(false);
    if (movePin) {
      setWhere({ lat: p.lat, lon: p.lon });
      mapRef.current?.flyTo({ lat: p.lat, lon: p.lon }, 18);
    }
  }

  const pinDist = verified && where ? metersBetween(verified, where) : null;
  const pinMatches = !!(atPin && address.trim() && sameAddress(address, city, atPin));
  const addressOk = (!!verified && pinDist !== null && pinDist <= 80) || pinMatches;

  // Vor Ort? Dann zählt das Eintragen gleich als Check-in (gleiche Regeln wie beim normalen Check-in)
  const { pos: me, accuracy } = app.location;
  const onSite = !!(me && where && accuracy != null && accuracy <= MAX_ACCURACY_M && distanceM(me, where) <= RADIUS_M + Math.min(accuracy, GPS_ALLOWANCE_M));
  const [withCheckIn, setWithCheckIn] = useState(false);
  const checkInNow = onSite && withCheckIn && !app.lockedUntil;

  async function submit(force = false) {
    if (!where) return;
    if (!force) {
      const nearby = (await api.pubsInBounds({ west: where.lon - 0.003, east: where.lon + 0.003, south: where.lat - 0.002, north: where.lat + 0.002 }))
        .filter((p) => distanceM(where, p) < 120);
      const n = name.trim().toLowerCase();
      const hits = nearby.filter((p) => distanceM(where, p) < 40 || p.name.toLowerCase().includes(n) || n.includes(p.name.toLowerCase()));
      if (hits.length) return setSimilar(hits);
    }
    setSending(true);
    try {
      const r = await api.proposePub({
        name: name.trim(), type, lat: where.lat, lon: where.lon, address: address.trim(), city: city.trim(), photo: photo?.blob, addressVerified: addressOk,
        checkIn: checkInNow && me ? { pos: me, accuracy: accuracy! } : undefined,
      });
      if (r?.ok) {
        app.setLastCheckIn(r.checkin);
        app.bump();
        app.notify(app.user?.isAdmin
          ? t('Eingetragen und eingecheckt: {name} ist sofort für alle sichtbar.', { name: name.trim() })
          : t('Eingetragen und eingecheckt: {name} zählt schon in deiner Sammlung. Für alle erscheint sie nach unserer Prüfung.', { name: name.trim() }), 'success');
      } else if (r) {
        app.notify(`${t('Eingetragen, aber nicht eingecheckt.')} ${REFUSAL_TEXT[r.reason]}`, 'info');
      } else {
        app.notify(app.user?.isAdmin ? t('Eingetragen. Die Kneipe ist sofort auf der Karte.') : t('Danke. Wir prüfen die Kneipe, dann erscheint sie auf der Karte.'), 'success');
      }
      app.pop();
    } catch (e) {
      app.notify((e as Error).message, 'error');
    } finally {
      setSending(false);
    }
  }

  if (similar) {
    return (
      <Page onBack={() => setSimilar(null)} title={t('Kneipe eintragen')}>
        <h1 className="t-h2">{t('Meinst du eine davon?')}</h1>
        <p className="muted" style={{ margin: '8px 0 20px' }}>{t('Diese Kneipen sind schon ganz in der Nähe eingetragen.')}</p>
        <ul className="list">
          {similar.map((p) => (
            <li key={p.id}>
              <button className="list-row" onClick={() => { app.pop(); app.push({ kind: 'pub', id: p.id }); }}>
                <Icon name={typeIcon(p.type)} />
                <div className="grow">
                  <div className="title">{p.name}</div>
                  <div className="sub">{p.address}{where ? ` · ${formatDistance(distanceM(where, p))}` : ''}</div>
                </div>
                <span className="chev"><Icon name="chevron-right" /></span>
              </button>
            </li>
          ))}
        </ul>
        <button className="btn btn-secondary btn-block" style={{ marginTop: 20 }} disabled={sending} onClick={() => submit(true)}>
          {t('Nein, {name} ist neu', { name: name.trim() })}
        </button>
      </Page>
    );
  }

  return (
    <Page onBack={app.pop} title={t('Kneipe eintragen')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="muted" style={{ marginBottom: 20 }}>{t('Neue Kneipen prüfen wir, bevor sie für alle auf der Karte erscheinen.')}</p>
        <Field label={t('Name')}>{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="off" />}</Field>
        <div className="field">
          <span className="field-label">{t('Art')}</span>
          <div className="segmented" role="group" aria-label={t('Art')}>
            {(['kneipe', 'bar', 'biergarten'] as PubType[]).map((ty) => (
              <button type="button" key={ty} aria-pressed={type === ty} onClick={() => setType(ty)}>
                {PUB_TYPE_LABEL[ty]}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="addr">{t('Adresse')}</label>
          <div className="input-icon">
            <Icon name="search" />
            <input
              id="addr"
              className="input"
              role="combobox"
              aria-expanded={open && suggest.length > 0}
              aria-controls="addr-list"
              aria-autocomplete="list"
              aria-describedby="addr-state"
              placeholder={t('Straße und Hausnummer suchen')}
              value={address}
              onChange={(e) => {
                typed.current = true;
                setAddress(e.target.value);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
              maxLength={120}
              autoComplete="off"
              enterKeyHint="search"
            />
          </div>
          {open && suggest.length > 0 && (
            <ul id="addr-list" role="listbox" aria-label={t('Adressen aus OpenStreetMap')} className="suggest">
              {suggest.map((p, i) => (
                <li key={i} role="option" aria-selected={false}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
                    <Icon name="pin" size={20} />
                    <span className="grow">
                      <span className="title">{streetLine(p)}</span>
                      <span className="sub">
                        {[p.postcode, p.city].filter(Boolean).join(' ')}
                        {where ? ` · ${formatDistance(distanceM(where, p))}` : ''}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div id="addr-state" aria-live="polite">
            {address.trim().length >= 3 && (
              addressOk ? (
                <p className="addr-state ok"><Icon name="success" size={16} />{t('Adresse in OpenStreetMap gefunden.')}</p>
              ) : verified && pinDist !== null ? (
                <p className="addr-state warn">
                  <Icon name="warning" size={16} />
                  <span>
                    {t('Adresse gefunden, aber der Pin liegt {n} m daneben.', { n: pinDist })}{' '}
                    <button type="button" className="link-btn" onClick={() => pick(verified)}>{t('Pin zur Adresse setzen')}</button>
                  </span>
                </p>
              ) : checking ? (
                <p className="addr-state">{t('Adresse wird geprüft …')}</p>
              ) : geoDown ? (
                <p className="addr-state"><Icon name="info" size={16} />{t('Die Adressprüfung ist gerade nicht erreichbar. Du kannst trotzdem eintragen.')}</p>
              ) : (
                <p className="addr-state warn"><Icon name="warning" size={16} />{t('Diese Adresse finden wir in OpenStreetMap nicht. Wähl einen Vorschlag oder prüf die Schreibweise.')}</p>
              )
            )}
            {atPin && !pinMatches && !(verified && addressOk) && (
              <p className="addr-state">
                <Icon name="pin" size={16} />
                <span className="grow">{t('Am Pin laut OpenStreetMap: {addr}', { addr: placeLabel(atPin) })}</span>
                <button type="button" className="btn btn-secondary btn-take" onClick={() => pick(atPin, false)}>
                  {t('Übernehmen')}
                  <Icon name="chevron-right" size={18} />
                </button>
              </p>
            )}
          </div>
        </div>
        <div className="field">
          <span className="field-label">{t('Standort')}</span>
          <p className="t-secondary muted" style={{ marginBottom: 8 }}>{t('Wähl oben eine Adresse oder schieb die Karte, bis der Pin auf dem Eingang liegt.')}</p>
          <div style={{ height: 220, position: 'relative', borderRadius: 8, overflow: 'hidden', border: '2px solid var(--border)' }}>
            <PubMap ref={mapRef} pubs={[]} initialCenter={where ?? app.location.pos} initialZoom={17} userPos={app.location.pos} onMove={(_, c) => setWhere(c)} label={t('Standort der neuen Kneipe wählen')} />
            <img src={markerLight} alt="" width={40} height={48} style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -100%)', pointerEvents: 'none' }} />
            <button type="button" className="icon-btn map-full-btn" onClick={() => setFull(true)} aria-label={t('Karte im Vollbild öffnen')}>
              <Icon name="map" size={20} />
            </button>
          </div>
          {full && (
            <PickOnMap
              start={where ?? app.location.pos}
              onClose={() => setFull(false)}
              onPick={(c) => {
                setFull(false);
                setWhere(c);
                setTimeout(() => mapRef.current?.flyTo(c, 18), 60);
              }}
            />
          )}
        </div>
        {city.trim() && !manualCity ? (
          <p className="addr-state ok" style={{ marginBottom: 16 }}><Icon name="city" size={16} />{t('Stadt: {city}', { city: city.trim() })}</p>
        ) : (
          <Field label={t('Stadt')}>{(id) => <input id={id} className="input" value={city} onChange={(e) => { typed.current = true; setManualCity(true); setCity(e.target.value); }} required maxLength={60} autoComplete="address-level2" />}</Field>
        )}
        <div className="field">
          <span className="field-label">{t('Foto von außen (optional)')}</span>
          <PhotoPicker value={photo?.url} onChange={(blob, url) => setPhoto(blob && url ? { blob, url } : null)} />
        </div>
        <div className="field" style={{ marginTop: 24 }}>
          {onSite ? (
            <label className="check-row">
              <input type="checkbox" checked={withCheckIn} onChange={(e) => setWithCheckIn(e.target.checked)} disabled={!!app.lockedUntil} />
              <span>
                <strong>{t('Ich bin gerade hier: gleich einchecken')}</strong>
                <span className="t-secondary muted" style={{ display: 'block' }}>
                  {app.lockedUntil ? t('Du hast gerade erst eingecheckt. Die Kneipe wird nur eingetragen.') : t('Die Kneipe zählt sofort als Check-in in deiner Sammlung.')}
                </span>
              </span>
            </label>
          ) : (
            <Notice icon="location">{t('Einchecken geht nur vor Ort. Bist du in der Kneipe, wird das Eintragen gleich zum Check-in.')}</Notice>
          )}
        </div>
        <button className="btn btn-primary btn-block" style={{ marginTop: 16 }} disabled={!name.trim() || !city.trim() || !where || sending}>
          {checkInNow && <Icon name="checkin" size={20} />}
          {sending ? t('Wird gesendet …') : checkInNow ? t('Eintragen und einchecken') : t('Zur Prüfung senden')}
        </button>
      </form>
    </Page>
  );
}
