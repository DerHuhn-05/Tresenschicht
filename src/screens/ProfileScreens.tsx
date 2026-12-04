import { useEffect, useRef, useState } from 'react';
import { api, type CheckIn, type CollectionEntry, type PublicProfile } from '../api';
import { Icon, type IconName } from '../components/Icon';
import { Avatar, Confirm, Empty, Field, Notice, Page, PhotoPicker, Sheet } from '../components/ui';
import { PhotoTile } from '../components/PhotoTile';
import { useIncremental } from '../components/LongList';
import { remove } from '../lib/storage';
import { shrinkPhoto } from '../lib/image';
import { isDemo, standalone, useApp, type Route } from '../state/app';
import { ShareProfile } from '../components/ShareProfile';
import { BadgeGrid } from '../components/Badges';
import { badgesOf } from '../lib/badges';
import { MonthChart, StatsPanel, StatTile } from '../components/Stats';
import { relativeTime } from '../lib/format';
import { USERNAME } from './AuthScreens';
import { NotifyGroup } from './NotificationScreens';
import { LANG, plural, setLang, t, type Lang } from '../lib/i18n';
import { SkeletonRows, SkeletonStats } from '../components/Skeleton';

export function Row({ icon, title, sub, onClick, danger }: { icon: IconName; title: string; sub?: string; onClick: () => void; danger?: boolean }) {
  return (
    <li>
      <button className={`list-row${danger ? ' danger-text' : ''}`} onClick={onClick}>
        <Icon name={icon} />
        <div className="grow">
          <div className="title">{title}</div>
          {sub && <div className="sub">{sub}</div>}
        </div>
        {!danger && <span className="chev"><Icon name="chevron-right" /></span>}
      </button>
    </li>
  );
}

/** Profilbild im eigenen Profil: Antippen wählt ein neues Bild und speichert es sofort */
function AvatarEdit() {
  const app = useApp();
  const u = app.user!;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  async function pick(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      const blob = await shrinkPhoto(file, 'avatar');
      setPreview(URL.createObjectURL(blob)); // sofort zeigen, während im Hintergrund gespeichert wird
      app.setUser(await api.updateProfile({ avatar: blob }));
      app.notify(t('Profilbild gespeichert.'), 'success');
    } catch (e) {
      setPreview(null);
      app.notify((e as Error).message || t('Dieses Foto lässt sich nicht öffnen. Wähle ein anderes.'), 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }
  return (
    <button type="button" className="avatar-edit" onClick={() => input.current?.click()} disabled={busy} aria-label={t('Profilbild ändern')}>
      <Avatar url={preview ?? u.avatarUrl} name={u.username} size="lg" />
      <span className="avatar-edit-badge" aria-hidden="true">{busy ? <span className="spinner" /> : <Icon name="camera" size={18} />}</span>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
    </button>
  );
}

/** Einstellungen als Overlay: im Profil und im Menü der Karte */
export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const [ask, setAsk] = useState<'logout' | 'delete' | null>(null);
  const loc = app.location;
  const locText = loc.simulated ? t('Simuliert (Demo)') : { ok: t('Erlaubt, solange die App offen ist'), asking: t('Wird abgefragt'), denied: t('Nicht erlaubt'), unavailable: t('Nicht verfügbar'), off: t('Noch nicht erlaubt') }[loc.status];
  // aus dem Overlay auf eine Seite: Overlay schließen, Seite öffnen
  const go = (r: Route) => {
    onClose();
    app.push(r);
  };
  const cancel = () => {
    setAsk(null);
    onClose();
  };
  if (ask === 'logout') {
    return (
      <Confirm title={t('Abmelden?')} text={t('Deine Kneipen bleiben gespeichert.')} confirm={t('Abmelden')} onCancel={cancel}
        onConfirm={async () => { await api.signOut(); app.setUser(null); }} />
    );
  }
  if (ask === 'delete') {
    return (
      <Confirm
        title={t('Konto endgültig löschen?')}
        text={t('Profil, Sammlung, Check-ins, Fotos und Freundschaften werden gelöscht. Das lässt sich nicht rückgängig machen.')}
        confirm={t('Konto löschen')}
        danger
        onCancel={cancel}
        onConfirm={async () => {
          try {
            await api.deleteAccount();
            app.setUser(null);
          } catch (e) {
            app.notify((e as Error).message, 'error');
          }
        }}
      />
    );
  }
  return (
    <Sheet label={t('Einstellungen')} onClose={onClose}>
          <h2 className="t-h2" tabIndex={-1} style={{ marginBottom: 16 }}>{t('Einstellungen')}</h2>
          <div className="settings">
            <section>
              <h3 className="t-body-strong section-title">{t('Sprache')}</h3>
              <div className="segmented" role="radiogroup" aria-label={t('Sprache')}>
                {(['de', 'en'] as Lang[]).map((l) => (
                  <button key={l} role="radio" aria-checked={LANG === l} aria-pressed={LANG === l} lang={l} onClick={() => l !== LANG && setLang(l)}>
                    {l === 'de' ? 'Deutsch' : 'English'}
                  </button>
                ))}
              </div>
            </section>

            <section style={{ marginTop: 24 }}>
              <NotifyGroup />
            </section>

            <section style={{ marginTop: 24 }}>
              <h3 className="t-body-strong section-title">{t('Konto')}</h3>
              <ul className="list">
                <Row icon="edit" title={t('Profil bearbeiten')} sub={t('Name, Benutzername, Stadt, Profilbild')} onClick={() => go({ kind: 'editProfile' })} />
                <Row icon="location" title={t('Standort')} sub={locText} onClick={() => go({ kind: 'locationHelp' })} />
                <Row icon="lock" title={t('Privatsphäre und Datenschutz')} sub={t('Dein Profil ist privat')} onClick={() => go({ kind: 'privacy' })} />
                <Row icon="close" title={t('Gesperrte Nutzer')} onClick={() => go({ kind: 'blocked' })} />
              </ul>
            </section>

            <section style={{ marginTop: 24 }}>
              <h3 className="t-body-strong section-title">{t('Hilfe und Rechtliches')}</h3>
              <ul className="list">
                <Row icon="mail" title={t('Hilfe und Kontakt')} sub={t('Fragen, Probleme, Feedback')} onClick={() => go({ kind: 'help' })} />
                <Row icon="info" title={t('Datenschutzerklärung')} onClick={() => go({ kind: 'datenschutz' })} />
                <Row icon="info" title={t('Impressum')} onClick={() => go({ kind: 'impressum' })} />
              </ul>
            </section>

            {isDemo && (
              <section style={{ marginTop: 24 }}>
                <h3 className="t-body-strong section-title">Demo</h3>
                <ul className="list">
                  <Row
                    icon="location"
                    title={loc.simulated ? t('Echten Standort nutzen') : t('Standort simulieren')}
                    sub={loc.simulated ? t('Fragt dein Gerät nach dem Standort') : t('Standort auf der Karte setzen')}
                    onClick={() => { onClose(); app.useRealLocation(loc.simulated); }}
                  />
                  <Row
                    icon="delete"
                    title={t('Demo-Daten zurücksetzen')}
                    onClick={() => {
                      ['kneipen-demo-db', 'kneipen-declined', 'kneipen-demo-pos'].forEach(remove);
                      location.reload();
                    }}
                    danger
                  />
                </ul>
                <p className="t-caption muted" style={{ marginTop: 8 }}>{t('Im Demo-Modus bleiben alle Daten auf diesem Gerät. Für die echte App trägst du die Supabase-Zugangsdaten ein.')}</p>
              </section>
            )}

            <section style={{ marginTop: 24 }}>
              <ul className="list">
                <Row icon="logout" title={t('Abmelden')} onClick={() => setAsk('logout')} />
                <Row icon="delete" title={t('Konto löschen')} onClick={() => setAsk('delete')} danger />
              </ul>
            </section>
          </div>
        </Sheet>
  );
}

/** Statistik: Kennzahlen, Jahr, Städte, Abzeichen */
export function StatsScreen() {
  const app = useApp();
  const [entries, setEntries] = useState<CollectionEntry[] | null>(null);
  const [all, setAll] = useState<CheckIn[]>([]);
  useEffect(() => {
    api.collection().then(setEntries).catch(() => setEntries([]));
    api.checkIns().then(setAll).catch(() => {});
  }, [app.version]);
  const year = new Date().getFullYear();
  const thisYear = {
    visits: all.filter((c) => new Date(c.at).getFullYear() === year).length,
    newPubs: entries?.filter((e) => new Date(e.firstAt).getFullYear() === year).length ?? 0,
  };
  const topCities = Object.entries(
    (entries ?? []).reduce<Record<string, number>>((m, e) => {
      if (e.pub.city) m[e.pub.city] = (m[e.pub.city] ?? 0) + 1;
      return m;
    }, {})
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  const regular = entries?.slice().sort((a, b) => b.visits - a.visits)[0];
  return (
    <Page onBack={app.pop} title={t('Statistik')}>
      {!entries ? <div style={{ marginTop: 0 }}><SkeletonStats /></div> : (
        <section className="section" style={{ marginTop: 24 }}>
          <StatsPanel entries={entries} />
          {regular && regular.visits > 1 && (
            <button className="regular-card" onClick={() => app.push({ kind: 'pub', id: regular.pub.id })}>
              <span className="stat-ico" aria-hidden="true"><Icon name="badge" size={24} /></span>
              <span className="grow">
                <span className="t-caption muted">{t('Stammkneipe')}</span>
                <span className="t-body-strong">{regular.pub.name}</span>
              </span>
              <span className="regular-n">{regular.visits}<small>{t('Check-ins')}</small></span>
            </button>
          )}
        </section>
      )}

      {entries && (
        <section className="section">
          <h2 className="t-h3 section-title">{year}</h2>
          <div className="stats stats-2">
            <StatTile icon="pub" n={thisYear.newPubs} label={t(thisYear.newPubs === 1 ? 'neue Kneipe' : 'neue Kneipen')} />
            <StatTile icon="checkin" n={thisYear.visits} label={t(thisYear.visits === 1 ? 'Check-in' : 'Check-ins')} />
          </div>
          <h2 className="t-h3 section-title" style={{ marginTop: 24 }}>{t('Letzte 6 Monate')}</h2>
          <MonthChart checkins={all} />
          {topCities.length > 0 && (
            <>
              <h2 className="t-h3 section-title" style={{ marginTop: 24 }}>{t('Meistbesuchte Städte')}</h2>
              <ul className="city-bars">
                {topCities.map(([city, n], i) => (
                  <li key={city}>
                    <div className="row-between"><span className="t-body-strong">{i + 1}. {city}</span><span className="muted t-secondary">{plural(n, 'Kneipe', 'Kneipen')}</span></div>
                    <div className="progress"><span style={{ width: `${(n / topCities[0][1]) * 100}%` }} /></div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}


    </Page>
  );
}

/** Abzeichen: verdiente und noch offene */
export function BadgesScreen() {
  const app = useApp();
  const [entries, setEntries] = useState<CollectionEntry[] | null>(null);
  const [all, setAll] = useState<CheckIn[]>([]);
  useEffect(() => {
    api.collection().then(setEntries).catch(() => setEntries([]));
    api.checkIns().then(setAll).catch(() => {});
  }, [app.version]);
  return (
    <Page onBack={app.pop} title={t('Abzeichen')}>
      {!entries ? <SkeletonRows n={4} /> : <BadgeGrid badges={badgesOf(entries, all)} />}
    </Page>
  );
}

export function ProfileScreen() {
  const app = useApp();
  const u = app.user!;
  const [all, setAll] = useState<CheckIn[] | null>(null);
  const [settings, setSettings] = useState(false);
  useEffect(() => {
    api.checkIns().then(setAll).catch(() => setAll([]));
  }, [app.version]);
  const { visible, more } = useIncremental(all ?? []);

  return (
    <div className="screen">
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12 }}>
        <div className="row-between" style={{ width: '100%', alignItems: 'flex-start' }}>
          <AvatarEdit />
          <div className="row-gap" style={{ gap: 4 }}>
            <ShareProfile />
            <button className="icon-btn settings-btn" aria-label={t('Einstellungen')} onClick={() => setSettings(true)}>
              <Icon name="settings" />
            </button>
          </div>
        </div>
        <div>
          <h1 className="t-h1">{u.firstName} {u.lastName}</h1>
          <p className="muted">@{u.username} · {u.city}</p>
        </div>
      </div>

      <section className="section" style={{ marginTop: 24 }}>
        <h2 className="t-h3 section-title">{t('Mein Feed')}</h2>
        {!all ? <div className="photo-grid" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <div key={i} className="photo-tile skeleton" />)}</div> : all.length === 0 ? (
          <Empty icon="photo" title={t('Noch nichts gepostet')} text={t('Deine Check-ins erscheinen hier, mit Foto, wenn du eins dazu postest.')} />
        ) : (
          <>
            <ul className="photo-grid">
              {visible.map((c) => (
                <li key={c.id}>
                  <PhotoTile c={c} onClick={() => app.push({ kind: 'details', checkinId: c.id })} />
                </li>
              ))}
            </ul>
            {more}
          </>
        )}
      </section>

      <p className="t-legal muted" style={{ marginTop: 32 }}>{t('Kartendaten')} © OpenStreetMap contributors (ODbL). Tresenschicht.</p>

      {settings && <SettingsSheet onClose={() => setSettings(false)} />}
    </div>
  );
}

export function EditProfile() {
  const app = useApp();
  const u = app.user!;
  const [firstName, setFirst] = useState(u.firstName);
  const [lastName, setLast] = useState(u.lastName);
  const [city, setCity] = useState(u.city);
  const [username, setUsername] = useState(u.username);
  const [free, setFree] = useState<boolean | null>(null);
  const [avatar, setAvatar] = useState<{ blob: Blob; url: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const name = username.trim().replace(/^@/, '');
  const changed = name.toLowerCase() !== u.username.toLowerCase();
  useEffect(() => {
    setFree(null);
    if (!changed || !USERNAME.test(name)) return;
    const timer = setTimeout(() => api.isUsernameFree(name).then(setFree).catch(() => setFree(null)), 300);
    return () => clearTimeout(timer);
  }, [name, changed]);
  const nameError = !USERNAME.test(name) ? t('3 bis 24 Zeichen: Buchstaben, Ziffern, Punkt und Unterstrich.') : changed && free === false ? t('Dieser Benutzername ist schon vergeben.') : null;
  return (
    <Page onBack={app.pop} title={t('Profil bearbeiten')}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          try {
            if (nameError) return;
            app.setUser(await api.updateProfile({ firstName: firstName.trim(), lastName: lastName.trim(), city: city.trim(), username: name, avatar: avatar?.blob }));
            app.notify(t('Gespeichert.'), 'success');
            app.pop();
          } catch (err) {
            app.notify((err as Error).message, 'error');
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="field">
          <span className="field-label">{t('Profilbild')}</span>
          <PhotoPicker round value={avatar?.url ?? u.avatarUrl} label={t('Profilbild wählen')} onChange={(blob, url) => setAvatar(blob && url ? { blob, url } : null)} />
          <p className="field-hint">{t('Profilbild und Benutzername sieht jeder.')}</p>
        </div>
        <Field label={t('Vorname')}>{(id) => <input id={id} className="input" value={firstName} onChange={(e) => setFirst(e.target.value)} required autoComplete="given-name" />}</Field>
        <Field label={t('Nachname')}>{(id) => <input id={id} className="input" value={lastName} onChange={(e) => setLast(e.target.value)} required autoComplete="family-name" />}</Field>
        <Field label={t('Stadt')}>{(id) => <input id={id} className="input" value={city} onChange={(e) => setCity(e.target.value)} required autoComplete="address-level2" />}</Field>
        <Field label={t('Benutzername')} hint={t('Unter diesem Namen finden dich Freunde.')} error={nameError} ok={changed && free ? t('Frei.') : null}>
          {(id, d) => <input id={id} aria-describedby={d} aria-invalid={!!nameError} className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoCorrect="off" autoComplete="username" />}
        </Field>
        <button className="btn btn-primary btn-block" style={{ marginTop: 32 }} disabled={saving || !!nameError || (changed && free !== true)}>{saving ? t('Wird gespeichert …') : t('Speichern')}</button>
      </form>
    </Page>
  );
}

export function PrivacyScreen() {
  const app = useApp();
  return (
    <Page onBack={app.pop} title={t('Privatsphäre')}>
      <div className="stack">
        <h1 className="t-h2">{t('Was andere sehen')}</h1>
        <p><strong>{t('Alle:')}</strong> {t('dein Profilbild und deinen Benutzernamen.')}</p>
        <p><strong>{t('Deine Freunde:')}</strong> {t('Name, Stadt, deine Kneipen, Check-ins, Details und Fotos.')}</p>
        <p><strong>{t('Niemand:')}</strong> {t('deinen Standort. Wir speichern nur die Kneipe und den Zeitpunkt des Check-ins.')}</p>
        <h2 className="t-h3" style={{ marginTop: 32 }}>{t('Standort')}</h2>
        <p>{t('Die App fragt den Standort nur ab, solange sie geöffnet ist, und nur für den Check-in. Es gibt kein Tracking im Hintergrund.')}</p>
        <h2 className="t-h3" style={{ marginTop: 32 }}>{t('Fotos')}</h2>
        <p>{t('Fotos liegen verkleinert auf unserem Server in der EU, damit deine Freunde sie sehen können. Den Aufnahmeort entfernen wir vor dem Hochladen. Löschst du einen Check-in, löschen wir das Foto mit.')}</p>
        <h2 className="t-h3" style={{ marginTop: 32 }}>{t('Verantwortungsvoll')}</h2>
        <p>{t('Die App ist ab 18. Es gibt keine Ranglisten nach Menge. Alkoholfreie Getränke zählen genauso.')}</p>
        <button className="btn btn-secondary btn-block" style={{ marginTop: 32 }} onClick={() => app.push({ kind: 'datenschutz' })}>
          {t('Vollständige Datenschutzerklärung')}
        </button>
      </div>
    </Page>
  );
}

/** Standort direkt beim Tippen abfragen (iOS verlangt dafür teils eine Berührung) und das Ergebnis zeigen */
/** Technische Angaben zur Fehlersuche (Screenshot genügt) */
function LocationDiagnostics() {
  const app = useApp();
  const [perm, setPerm] = useState('…');
  useEffect(() => {
    if (!navigator.permissions?.query) return setPerm(t('nicht abfragbar'));
    navigator.permissions.query({ name: 'geolocation' }).then((p) => setPerm(p.state)).catch(() => setPerm(t('nicht abfragbar')));
  }, [app.location.fix, app.location.status]);
  const l = app.location;
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;
  const ios = /OS (\d+[_\d]*) like Mac OS X/.exec(navigator.userAgent)?.[1]?.replace(/_/g, '.');
  const rows: [string, string][] = [
    [t('Ansicht'), standalone ? t('Home-Bildschirm-App') : t('Browser')],
    [t('Status in der App'), l.simulated ? 'simuliert' : l.status],
    [t('Freigabe laut Gerät'), perm],
    [t('Letzter Standort'), l.at ? `${relativeTime(new Date(l.at).toISOString())}, ± ${Math.round(l.accuracy ?? 0)} m` : '–'],
    [t('Meldung des Geräts'), l.error ?? '–'],
    ['iOS', ios ?? '–'],
    [t('Adresse'), location.origin + location.pathname],
  ];
  return (
    <details className="diag">
      <summary>{t('Technische Angaben')}</summary>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
    </details>
  );
}

function LocationTest() {
  const app = useApp();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  function test() {
    if (!('geolocation' in navigator)) return setResult({ ok: false, text: t('Dieser Browser kann keinen Standort abfragen.') });
    const started = Date.now();
    setBusy(true);
    setResult(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBusy(false);
        setResult({ ok: true, text: t('Standort gefunden, Genauigkeit etwa {n} m.', { n: Math.round(p.coords.accuracy) }) });
        app.requestLocation();
      },
      (e) => {
        setBusy(false);
        const why =
          e.code === e.PERMISSION_DENIED
            ? standalone && Date.now() - started < 1500
              // sofort abgelehnt, ohne Frage: iOS hat sich für diese installierte App eine Ablehnung gemerkt
              ? t('Sofort abgelehnt, ohne Nachfrage: iOS hat sich für diese Home-Bildschirm-App eine Ablehnung gemerkt. Lösch die App vom Home-Bildschirm, öffne die Seite in Safari und füge sie neu hinzu (Schritte oben).')
              : t('Abgelehnt: iOS oder Safari gibt den Standort für diese Seite nicht frei. Prüf die Schritte unten, vor allem Schritt 3.')
            : e.code === e.TIMEOUT
              ? t('Zeit abgelaufen: kein Standort in 15 Sekunden. Geh kurz ans Fenster oder vor die Tür.')
              : t('Kein Signal: Das iPhone findet gerade keinen Standort.');
        setResult({ ok: false, text: `${why} (${t('Code')} ${e.code}${e.message ? `: ${e.message}` : ''})` });
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }
    );
  }
  return (
    <div className="stack">
      <button className="btn btn-secondary btn-block" disabled={busy} onClick={test}>
        <Icon name="location" size={20} />
        {busy ? t('Standort wird abgefragt …') : t('Standort jetzt testen')}
      </button>
      {result && <Notice icon={result.ok ? 'success' : 'warning'}>{result.text}</Notice>}
    </div>
  );
}

export function LocationHelp() {
  const app = useApp();
  const s = app.location.status;
  const blocked = s === 'denied' || s === 'unavailable';
  return (
    <Page onBack={app.pop} title={t('Standort')}>
      <div className="stack">
        <Icon name={blocked ? 'location-off' : 'location'} size={32} />
        <h1 className="t-h2">{blocked ? t('Standort freigeben') : t('Wofür die App deinen Standort braucht')}</h1>
        <p>{t('Nur für den Check-in: Beim Öffnen schaut die App, ob du in einer Kneipe bist, und fragt dich dann. Der Standort wird nicht gespeichert und nie anderen gezeigt.')}</p>
        {s === 'ok' && (
          <Notice icon="success">
            {app.location.accuracy ? t('Der Standort ist freigegeben, Genauigkeit etwa {n} m.', { n: Math.round(app.location.accuracy) }) : t('Der Standort ist freigegeben.')}
          </Notice>
        )}
        {blocked && (
          <>
            <Notice icon="warning">
              {s === 'denied'
                ? t('Dein iPhone hat den Zugriff auf den Standort abgelehnt. So erlaubst du ihn wieder:')
                : t('Dein iPhone liefert gerade keinen Standort. Prüf diese Einstellungen:')}
            </Notice>
            {LANG === 'en' ? (
              <>
                <h2 className="t-h3" style={{ marginTop: 8 }}>1. Location Services</h2>
                <p>
                  Settings → <strong>Privacy &amp; Security</strong> → <strong>Location Services</strong>: turn on at the top. Further down the
                  list, tap <strong>Safari Websites</strong> → choose <strong>While Using the App</strong> and turn on <strong>Precise Location</strong>.
                </p>
                <h2 className="t-h3" style={{ marginTop: 8 }}>2. Safari</h2>
                <p>
                  Settings → <strong>Apps</strong> → <strong>Safari</strong> (on older iOS directly <strong>Safari</strong>) → at the bottom under
                  “Settings for Websites” → <strong>Location</strong> → <strong>Ask</strong> or <strong>Allow</strong>.
                </p>
                <h2 className="t-h3" style={{ marginTop: 8 }}>3. This website in Safari</h2>
                <p>
                  If you once tapped “Don’t Allow”, Safari remembers that for this site. Open <strong>derhuhn-05.github.io/Tresenschicht</strong> in
                  Safari, tap <strong>aA</strong> (or the page icon) in the address bar → <strong>Website Settings</strong> → <strong>Location</strong> →{' '}
                  <strong>Allow</strong>.
                </p>
                <h2 className="t-h3" style={{ marginTop: 8 }}>4. Screen Time</h2>
                <p>
                  Settings → <strong>Screen Time</strong> → <strong>Content &amp; Privacy Restrictions</strong> → <strong>Location Services</strong> must
                  be set to <strong>Allow Changes</strong> (only relevant if Screen Time restrictions are on).
                </p>
                <h2 className="t-h3" style={{ marginTop: 8 }}>5. Reopen or re-add the app</h2>
                <p>
                  Close the app completely and open it again. If that doesn’t help: delete the app from the Home Screen, open the page in{' '}
                  <strong>Safari</strong> and add it again via <strong>Share → Add to Home Screen</strong>. This resets the app’s saved permissions.
                </p>
              </>
            ) : (
              <>
                <h2 className="t-h3" style={{ marginTop: 8 }}>1. Ortungsdienste</h2>
                <p>
                  Einstellungen → <strong>Datenschutz &amp; Sicherheit</strong> → <strong>Ortungsdienste</strong>: oben einschalten. Weiter unten in der
                  Liste <strong>Safari-Websites</strong> antippen → <strong>Beim Verwenden der App</strong> wählen und <strong>Genauer Standort</strong>{' '}
                  einschalten.
                </p>
                <h2 className="t-h3" style={{ marginTop: 8 }}>2. Safari</h2>
                <p>
                  Einstellungen → <strong>Apps</strong> → <strong>Safari</strong> (bei älterem iOS direkt <strong>Safari</strong>) → ganz unten
                  unter „Einstellungen für Websites“ → <strong>Standort</strong> → <strong>Fragen</strong> oder <strong>Erlauben</strong>.
                </p>
                <h2 className="t-h3" style={{ marginTop: 8 }}>3. Diese Website in Safari</h2>
                <p>
                  Hast du einmal „Nicht erlauben“ getippt, merkt sich Safari das für diese Seite. Öffne <strong>derhuhn-05.github.io/Tresenschicht</strong>{' '}
                  in Safari, tippe links in der Adressleiste auf <strong>aA</strong> (bzw. das Seiten-Symbol) → <strong>Website-Einstellungen</strong> →{' '}
                  <strong>Standort</strong> → <strong>Erlauben</strong>.
                </p>
                <h2 className="t-h3" style={{ marginTop: 8 }}>4. Bildschirmzeit</h2>
                <p>
                  Einstellungen → <strong>Bildschirmzeit</strong> → <strong>Beschränkungen</strong> → <strong>Ortungsdienste</strong> muss auf{' '}
                  <strong>Änderungen erlauben</strong> stehen (nur wichtig, wenn Bildschirmzeit-Beschränkungen an sind).
                </p>
                <h2 className="t-h3" style={{ marginTop: 8 }}>5. App neu öffnen oder neu hinzufügen</h2>
                <p>
                  Die App ganz schließen (vom unteren Rand nach oben wischen und wegschieben) und neu öffnen. Hilft das nicht: App vom
                  Home-Bildschirm löschen, die Seite in <strong>Safari</strong> öffnen und über <strong>Teilen → Zum Home-Bildschirm</strong> neu
                  hinzufügen. Dabei werden die gespeicherten Freigaben der App zurückgesetzt.
                </p>
              </>
            )}
          </>
        )}
        {!blocked && s !== 'ok' && (
          <p className="muted t-secondary">
            {t('Dein iPhone fragt gleich, ob Tresenschicht deinen Standort verwenden darf. Wähle „Erlauben“. Auf dem iPhone fragt eine Web-App bei jedem Öffnen neu, das ist eine Vorgabe von iOS.')}
          </p>
        )}
        {standalone && (
          <div className="card">
            <p className="t-body-strong">{t('Fragt iOS hier nicht nach dem Standort?')}</p>
            <ol className="steps">
              <li>{t('Diese App vom Home-Bildschirm löschen (Symbol gedrückt halten → App entfernen).')}</li>
              <li>{t('In Safari {url} öffnen und dort einmal den Standort erlauben.', { url: location.host + location.pathname })}</li>
              <li>{t('Teilen → „Zum Home-Bildschirm“ und die App von dort neu öffnen.')}</li>
              <li>{t('Auf der Karte „Standort erlauben“ antippen und „Beim Verwenden der App erlauben“ wählen.')}</li>
            </ol>
          </div>
        )}
        <LocationTest />
        <LocationDiagnostics />
        {app.location.error && s !== 'ok' && (
          <p className="t-caption muted">{t('Meldung des Geräts')}: {app.location.error}</p>
        )}
        <button
          className="btn btn-primary btn-block"
          style={{ marginTop: 24 }}
          onClick={() => {
            app.requestLocation();
            app.pop();
          }}
        >
          {blocked ? t('Noch einmal versuchen') : s === 'ok' ? t('Standort aktualisieren') : t('Standort erlauben')}
        </button>
      </div>
    </Page>
  );
}

export function BlockedUsers() {
  const app = useApp();
  const [list, setList] = useState<PublicProfile[] | null>(null);
  const reload = () => api.blockedUsers().then(setList).catch((e) => app.notify((e as Error).message, 'error'));
  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Page onBack={app.pop} title={t('Gesperrte Nutzer')}>
      <p className="muted" style={{ marginBottom: 20 }}>{t('Gesperrte Nutzer finden dich nicht in der Suche und können dir keine Anfrage schicken. Sie erfahren nichts davon.')}</p>
      {!list ? <SkeletonRows n={3} avatar /> : list.length === 0 ? (
        <p className="muted">{t('Du hast niemanden gesperrt.')}</p>
      ) : (
        <ul className="list">
          {list.map((u) => (
            <li key={u.id} className="list-row" style={{ cursor: 'default' }}>
              <Avatar url={u.avatarUrl} name={u.username} size="sm" />
              <div className="grow"><div className="title">@{u.username}</div></div>
              <button
                className="btn btn-text"
                onClick={async () => {
                  await api.unblockUser(u.id);
                  app.notify(t('@{name} ist entsperrt.', { name: u.username }), 'success');
                  reload();
                }}
              >
                {t('Entsperren')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
