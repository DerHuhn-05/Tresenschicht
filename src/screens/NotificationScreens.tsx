import { useEffect, useState } from 'react';
import { api, NOTIFY_DEFAULTS, type AppNotification, type NotifyPrefKey, type NotifyPrefs } from '../api';
import { Icon, type IconName } from '../components/Icon';
import { Empty, Notice, Page, Spinner } from '../components/ui';
import { relativeTime } from '../lib/format';
import { LANG, t } from '../lib/i18n';
import { disablePush, enablePush, pushState, setBadge, type PushState } from '../lib/push';
import { useApp, type Route } from '../state/app';
import { SkeletonRows } from '../components/Skeleton';

/** Titel und Text einer Mitteilung in der gewählten Sprache */
export function noteText(n: AppNotification): { title: string; body: string; icon: IconName } {
  const d = n.data;
  switch (n.kind) {
    case 'friend_request':
      return { title: t('Neue Freundschaftsanfrage'), body: t('@{name} möchte mit dir befreundet sein.', { name: d.username ?? '' }), icon: 'friend-add' };
    case 'friend_accepted':
      return { title: t('Anfrage angenommen'), body: t('@{name} und du seid jetzt befreundet.', { name: d.username ?? '' }), icon: 'friends' };
    case 'pub_approved':
      return d.edit_kind === 'neu'
        ? { title: t('Kneipe freigegeben'), body: t('„{name}“ ist geprüft und jetzt für alle auf der Karte.', { name: d.pub_name ?? '' }), icon: 'success' }
        : { title: t('Vorschlag übernommen'), body: t('Dein Vorschlag zu „{name}“ wurde übernommen.', { name: d.pub_name ?? '' }), icon: 'success' };
    case 'pub_rejected':
      return { title: t('Vorschlag nicht übernommen'), body: t('Deinen Vorschlag „{name}“ haben wir nicht übernommen.', { name: d.pub_name ?? '' }), icon: 'info' };
    case 'friend_checkin':
      return { title: t('@{name} ist eingecheckt', { name: d.username ?? '' }), body: t('im {pub}', { pub: d.pub_name ?? '' }), icon: 'checkin' };
    case 'cheers':
      return { title: t('Prost von @{name}', { name: d.username ?? '' }), body: t('auf deinen Check-in im {pub}', { pub: d.pub_name ?? '' }), icon: 'cheers' };
    case 'tag':
      return { title: t('@{name} hat dich verlinkt', { name: d.username ?? '' }), body: t('Bist du im {pub}? Bestätige es in der App.', { pub: d.pub_name ?? '' }), icon: 'friends' };
    case 'recap':
      return { title: t('Dein Rückblick {year} ist da', { year: String(d.year ?? '') }), body: t('Schau dir jetzt deinen Recap an.'), icon: 'stats' };
    case 'review':
      return { title: t('Neuer Vorschlag zum Prüfen'), body: `${d.pub_name ?? ''} · @${d.username ?? ''}`, icon: 'flag' };
    case 'weekend': {
      const x = (LANG === 'en' ? d.en : d.de) ?? d.de;
      return { title: x?.title ?? 'Tresenschicht', body: x?.body ?? '', icon: 'beer' };
    }
  }
}

/** Wohin ein Tipp auf die Mitteilung führt */
export function noteRoute(n: AppNotification): Route | null {
  if ((n.kind === 'friend_request' || n.kind === 'friend_accepted' || n.kind === 'friend_checkin' || n.kind === 'cheers') && n.data.user_id) return { kind: 'user', id: n.data.user_id };
  if (n.kind === 'review') return { kind: 'review' };
  if (n.kind === 'recap') return { kind: 'recap' };
  if (n.kind === 'weekend' || n.kind === 'tag') return null;
  if (n.data.pub_id) return { kind: 'pub', id: n.data.pub_id };
  return null;
}

export function NotificationsScreen() {
  const app = useApp();
  const [list, setList] = useState<AppNotification[] | null>(null);
  useEffect(() => {
    api.notifications().then((l) => {
      setList(l);
      // Öffnen der Liste gilt als gelesen; der Punkt verschwindet erst beim nächsten Öffnen, die Zahl sofort
      if (l.some((n) => !n.read)) api.markNotificationsRead().then(() => app.bump()).catch(() => {});
      setBadge(0);
    }).catch(() => setList([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Page onBack={app.pop} title={t('Mitteilungen')} right={
      <button className="icon-btn" aria-label={t('Mitteilungen einstellen')} onClick={() => app.push({ kind: 'notifySettings' })}>
        <Icon name="settings" />
      </button>
    }>
      {!list ? <SkeletonRows n={5} /> : list.length === 0 ? (
        <Empty icon="bell" title={t('Noch keine Mitteilungen')} text={t('Hier erscheinen Freundschaftsanfragen, Neuigkeiten zu deinen Vorschlägen und, wenn du willst, Check-ins deiner Freunde.')} />
      ) : (
        <ul className="list long">
          {list.map((n) => {
            const x = noteText(n);
            const r = noteRoute(n);
            return (
              <li key={n.id}>
                <button className={`list-row${n.read ? '' : ' unread'}`} onClick={() => r && app.push(r)} disabled={!r}>
                  <Icon name={x.icon} muted={n.read} />
                  <div className="grow">
                    <div className="title">{x.title}</div>
                    <div className="sub">{x.body} · {relativeTime(n.at)}</div>
                  </div>
                  {r && <span className="chev"><Icon name="chevron-right" /></span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}

const PREFS: { key: NotifyPrefKey; label: string; admin?: boolean }[] = [
  { key: 'friend_request', label: 'Neue Freundschaftsanfrage' },
  { key: 'friend_accepted', label: 'Anfrage angenommen' },
  { key: 'pub_approved', label: 'Deine vorgeschlagene Kneipe wurde geprüft' },
  { key: 'friend_checkin', label: 'Ein Freund hat eingecheckt' },
  { key: 'cheers', label: 'Jemand sagt Prost zu deinem Check-in' },
  { key: 'tag', label: 'Ein Freund verlinkt dich bei einem Check-in' },
  { key: 'recap', label: 'Dein Jahresrückblick ist da' },
  { key: 'weekend', label: 'Wochenend-Sprüche (alle zwei Wochen, Freitag- oder Samstagabend)' },
  { key: 'review', label: 'Neuer Vorschlag zum Prüfen', admin: true },
];

/** Push an/aus und welche Mitteilungen: auf der eigenen Seite und im Einstellungs-Overlay des Profils */
export function NotifyControls({ compact = false }: { compact?: boolean }) {
  const app = useApp();
  const [prefs, setPrefs] = useState<NotifyPrefs>(NOTIFY_DEFAULTS);
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.notifyPrefs().then(setPrefs).catch(() => {});
    pushState().then(setState).catch(() => setState('unsupported'));
  }, []);

  async function toggle(k: NotifyPrefKey) {
    const next = { ...prefs, [k]: !prefs[k] };
    setPrefs(next);
    try {
      await api.setNotifyPrefs(next);
    } catch (e) {
      setPrefs(prefs);
      app.notify((e as Error).message, 'error');
    }
  }

  async function push(on: boolean) {
    setBusy(true);
    try {
      const s = on ? await enablePush() : await disablePush();
      setState(s);
      if (on && s === 'on') app.notify(t('Push-Mitteilungen sind auf diesem Gerät an.'), 'success');
      if (on && s === 'denied') app.notify(t('Mitteilungen sind für die App nicht erlaubt.'), 'error');
    } catch (e) {
      app.notify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const Title = compact ? 'h3' : 'h2';
  return (
    <>
      <section>
        <Title className={`${compact ? 't-body-strong' : 't-h3'} section-title`}>{t('Push auf diesem Gerät')}</Title>
        {state === null ? <Spinner /> : state === 'on' || state === 'off' ? (
          <div className="switch-list">
            <Switch checked={state === 'on'} disabled={busy} onChange={(v) => push(v)} label={t('Push-Mitteilungen')} sub={state === 'on' ? t('An: auch wenn die App geschlossen ist') : t('Aus: nur in der Liste in der App')} />
          </div>
        ) : state === 'needs-home' ? (
          <Notice icon="info">{t('Auf dem iPhone gibt es Push nur in der App vom Home-Bildschirm: In Safari auf Teilen tippen, dann „Zum Home-Bildschirm“. Danach die App von dort öffnen.')}</Notice>
        ) : state === 'denied' ? (
          <Notice icon="warning">{t('Mitteilungen sind für die App nicht erlaubt. Einstellungen → Mitteilungen → Tresenschicht → Mitteilungen erlauben.')}</Notice>
        ) : (
          <Notice icon="info">{t('Dieses Gerät oder dieser Browser unterstützt keine Push-Mitteilungen. Die Liste in der App funktioniert trotzdem.')}</Notice>
        )}
      </section>
      <section className={compact ? '' : 'section'} style={compact ? { marginTop: 20 } : undefined}>
        <Title className={`${compact ? 't-body-strong' : 't-h3'} section-title`}>{t('Worüber du Bescheid bekommst')}</Title>
        <div className="switch-list">
          {PREFS.filter((p) => !p.admin || app.user?.isAdmin).map((p) => (
            <Switch key={p.key} checked={prefs[p.key]} onChange={() => toggle(p.key)} label={t(p.label)} />
          ))}
        </div>
        {!compact && <p className="t-caption muted" style={{ marginTop: 12 }}>{t('Gilt für Push und für die Liste in der App.')}</p>}
      </section>
    </>
  );
}

/** Ein Punkt „Mitteilungen“ mit Zusammenfassung; antippen klappt Push und alle Arten zum Umschalten auf */
export function NotifyGroup() {
  const app = useApp();
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState('');
  useEffect(() => {
    if (open) return; // nach dem Zuklappen neu zusammenfassen
    Promise.all([api.notifyPrefs().catch(() => NOTIFY_DEFAULTS), pushState().catch(() => 'unsupported' as const)]).then(([prefs, state]) => {
      const keys = PREFS.filter((p) => !p.admin || app.user?.isAdmin).map((p) => p.key);
      const on = keys.filter((k) => prefs[k]).length;
      const push = state === 'on' ? t('Push an') : state === 'off' ? t('Push aus') : t('nur in der App');
      setSummary(`${push} · ${t('{a} von {b} Arten', { a: on, b: keys.length })}`);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <div className={`group${open ? ' open' : ''}`}>
      <button type="button" className="list-row group-head" aria-expanded={open} aria-controls="notify-group" onClick={() => setOpen(!open)}>
        <Icon name="bell" />
        <div className="grow">
          <div className="title">{t('Mitteilungen')}</div>
          {summary && <div className="sub">{summary}</div>}
        </div>
        <span className="chev"><Icon name="chevron-down" /></span>
      </button>
      {open && (
        <div id="notify-group" className="group-body">
          <NotifyControls compact />
        </div>
      )}
    </div>
  );
}

/** Schalter im iPhone-Stil (Kontrollkästchen mit role=switch) */
export function Switch({ checked, onChange, label, sub, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string; disabled?: boolean }) {
  return (
    <label className="switch-row">
      <span className="grow">
        <span className="title">{label}</span>
        {sub && <span className="sub">{sub}</span>}
      </span>
      <input type="checkbox" role="switch" className="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function NotifySettings() {
  const app = useApp();
  return (
    <Page onBack={app.pop} title={t('Mitteilungen')}>
      <h1 className="t-h2" style={{ marginBottom: 16 }}>{t('Mitteilungen')}</h1>
      <NotifyControls />
    </Page>
  );
}
