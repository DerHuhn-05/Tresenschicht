import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { api } from './api';
import { Icon, type IconName } from './components/Icon';
import { Page, Toast } from './components/ui';
import { AuthFlow, LocationOnboarding, SetNewPassword } from './screens/AuthScreens';
import { CheckInFlow } from './screens/CheckInFlow';
import { CollectionMapScreen, CollectionScreen, DetailsScreen, VisitsScreen } from './screens/CollectionScreens';
import { FriendsScreen, UserProfile } from './screens/FriendScreens';
import { ForYouScreen } from './screens/ForYouScreen';
import { MapScreen } from './screens/MapScreen';
import { BlockedUsers, EditProfile, LocationHelp, PrivacyScreen, ProfileScreen, StatsScreen, BadgesScreen } from './screens/ProfileScreens';
import { AddPub, PubDetail, SearchScreen } from './screens/PubScreens';
import { AdminScreen } from './screens/AdminScreen';
import { AdminUsersScreen } from './screens/AdminUsersScreen';
import { Datenschutz, Impressum } from './screens/LegalScreens';
import { TagPrompt, TagScreen } from './screens/TagScreens';
import { RecapScreen } from './screens/RecapScreen';
import { HelpScreen } from './screens/HelpScreen';
import { NotificationsScreen, NotifySettings } from './screens/NotificationScreens';
import { pushState, refreshPush, setBadge, type PushState } from './lib/push';
import { LocationPrompt, NotifyPrompt, wantsNotifyPrompt } from './screens/Prompts';
import { load } from './lib/storage';
import { LOCATION_ASKED, LOCATION_GRANTED, useApp, type Route, type Tab } from './state/app';
import { t } from './lib/i18n';
import { clearSharedProfile, pendingSharedProfile } from './lib/share';

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'map', label: t('Karte'), icon: 'map' },
  { id: 'foryou', label: t('Für dich'), icon: 'feed' },
  { id: 'friends', label: t('Freunde'), icon: 'friends' },
  { id: 'profile', label: t('Profil'), icon: 'profile' },
];

function RouteView({ r }: { r: Route }) {
  const app = useApp();
  switch (r.kind) {
    case 'pub': return <PubDetail id={r.id} />;
    case 'search': return <SearchScreen />;
    case 'addPub': return <AddPub pos={r.pos} />;
    case 'details': return <DetailsScreen checkinId={r.checkinId} />;
    case 'visits': return <VisitsScreen pubId={r.pubId} userId={r.userId} />;
    case 'collection': return <Page onBack={app.pop} title={t('Meine Kneipen')}><CollectionScreen embedded /></Page>;
    case 'stats': return <StatsScreen />;
    case 'tag': return <TagScreen checkinId={r.checkinId} />;
    case 'recap': return <RecapScreen />;
    case 'badges': return <BadgesScreen />;
    case 'collectionMap': return <CollectionMapScreen />;
    case 'user': return <UserProfile id={r.id} shared={r.shared} />;
    case 'review': return <AdminScreen />;
    case 'adminUsers': return <AdminUsersScreen />;
    case 'editProfile': return <EditProfile />;
    case 'privacy': return <PrivacyScreen />;
    case 'impressum': return <Impressum onBack={app.pop} />;
    case 'blocked': return <BlockedUsers />;
    case 'datenschutz': return <Datenschutz onBack={app.pop} />;
    case 'locationHelp': return <LocationHelp />;
    case 'help': return <HelpScreen />;
    case 'notifications': return <NotificationsScreen />;
    case 'notifySettings': return <NotifySettings />;
  }
}

export function App() {
  const app = useApp();
  // A4: Standort-Erklärung beim Öffnen, bis einmal gefragt wurde; „Später“ gilt nur für diese Sitzung
  const [onboarding, setOnboarding] = useState(() => !load(LOCATION_ASKED, false));
  const [requests, setRequests] = useState(0);
  // über den Link „Passwort zurücksetzen“ gekommen (siehe index.html)
  const [recovery, setRecovery] = useState(() => !!(window as Window & { __tresenRecovery?: boolean }).__tresenRecovery);

  useEffect(() => {
    if (!app.user) return;
    api.friendRequests().then((r) => setRequests(r.length)).catch(() => {});
  }, [app.user, app.version]);

  // Abfragen beim Öffnen: erst Standort (wenn nicht freigegeben, bei jedem Öffnen), dann Mitteilungen
  const [prompt, setPrompt] = useState<{ k: 'location' } | { k: 'notify'; state: PushState } | null>(null);
  const loc = useRef(app.location);
  loc.current = app.location;
  const onboardingShown = useRef(onboarding);
  const askNotify = async () => {
    const state = await pushState().catch(() => 'unsupported' as const);
    if (wantsNotifyPrompt(state)) setPrompt({ k: 'notify', state });
  };
  useEffect(() => {
    if (!app.user || (onboarding && !app.location.simulated && app.location.status === 'off')) return;
    const timer = setTimeout(async () => {
      const l = loc.current;
      // Schon freigegeben (laut Gerät oder weil hier schon einmal ein Standort ankam): nicht fragen,
      // nur die Abfrage im Hintergrund starten, falls sie noch nicht läuft
      const perm = await navigator.permissions?.query({ name: 'geolocation' }).then((p) => p.state).catch(() => null);
      const granted = perm === 'granted' || load(LOCATION_GRANTED, false);
      const missing = !l.simulated && (l.status === 'off' || l.status === 'denied');
      if (granted && missing && l.status === 'off') app.requestLocation();
      // nach der Standort-Erklärung beim ersten Start nicht gleich noch einmal fragen
      if (!granted && missing && !onboardingShown.current) setPrompt({ k: 'location' });
      else askNotify();
    }, 2500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.user?.id, onboarding]);

  // Mitteilungen: Push-Anmeldung auffrischen, anstehende Push verschicken, Zahl am Icon
  useEffect(() => {
    if (!app.user) return;
    refreshPush();
    api.flushPush();
  }, [app.user?.id]);
  useEffect(() => {
    if (!app.user) return;
    api.notifications().then((l) => setBadge(l.filter((n) => !n.read).length)).catch(() => {});
  }, [app.user, app.version]);

  // Tipp auf eine Push-Mitteilung: ?open=user:<id> | pub:<id> | review | notifications
  useEffect(() => {
    if (!app.user) return;
    const open = (url: string) => {
      const v = new URL(url, location.href).searchParams.get('open');
      if (!v) return;
      const [k, id] = v.split(':');
      if (k === 'user' && id) app.push({ kind: 'user', id });
      else if (k === 'pub' && id) app.push({ kind: 'pub', id });
      else if (k === 'review') app.push({ kind: 'review' });
      else if (k === 'recap') app.push({ kind: 'recap' });
      else app.push({ kind: 'notifications' });
    };
    open(location.href);
    if (new URLSearchParams(location.search).has('open')) history.replaceState(null, '', location.pathname);
    const onMsg = (e: MessageEvent) => e.data?.type === 'open' && open(e.data.url);
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.user?.id]);

  // geteiltes Profil (?add=…): nach dem Anmelden direkt öffnen, damit man die Anfrage schicken kann
  useEffect(() => {
    if (!app.user) return;
    const shared = pendingSharedProfile();
    if (!shared) return;
    clearSharedProfile();
    if (shared.id === app.user.id) app.notify(t('Das ist dein eigener Link. Teil ihn mit Freunden, damit sie dich hinzufügen.'), 'info');
    else app.push({ kind: 'user', id: shared.id, shared: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.user?.id]);

  // Rückmeldung zu eigenen Vorschlägen, sobald sie geprüft sind
  useEffect(() => {
    if (!app.user) return;
    api.reviewNews().then((news) => {
      if (!news.length) return;
      const ok = news.filter((n) => n.accepted);
      const no = news.filter((n) => !n.accepted);
      const parts = [];
      if (ok.length) parts.push(ok.length === 1 ? (ok[0].kind === 'neu' ? t('„{name}“ ist geprüft und jetzt für alle auf der Karte.', { name: ok[0].name }) : t('Dein Vorschlag zu „{name}“ wurde übernommen.', { name: ok[0].name })) : t('{n} deiner Vorschläge wurden übernommen.', { n: ok.length }));
      if (no.length) parts.push(no.length === 1 ? t('Deinen Vorschlag „{name}“ haben wir nicht übernommen.', { name: no[0].name }) : t('{n} Vorschläge haben wir nicht übernommen.', { n: no.length }));
      app.notify(ok.length ? `${parts.join(' ')} ${t('Danke!')}` : parts.join(' '), ok.length ? 'success' : 'info');
      if (ok.length) app.bump();
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.user?.id]);

  let body;
  if (!app.user) {
    body = (
      <AuthFlow
        onDone={(u, isNew) => {
          app.setUser(u);
          app.setTab('map');
          if (isNew) app.notify(t('Willkommen, {name}.', { name: u.firstName }), 'success');
        }}
      />
    );
  } else if (onboarding && !app.location.simulated && app.location.status === 'off') {
    body = (
      <LocationOnboarding
        onAllow={() => {
          app.requestLocation();
          setOnboarding(false);
        }}
        onLater={() => setOnboarding(false)}
      />
    );
  } else {
    body = (
      <>
        {app.tab === 'map' && <MapScreen />}
        {app.tab === 'foryou' && <ForYouScreen />}
        {app.tab === 'friends' && <FriendsScreen />}
        {app.tab === 'profile' && <ProfileScreen />}
        <nav className="tabbar" aria-label={t('Hauptnavigation')} style={{ '--i': TABS.findIndex((x) => x.id === app.tab) } as CSSProperties}>
          {/* gleitende Markierung hinter dem gewählten Tab */}
          <span className="tab-indicator" aria-hidden="true" />
          {TABS.map((tab) => {
            const on = app.tab === tab.id;
            return (
              <button key={tab.id} className="tab" aria-current={on ? 'page' : undefined} onClick={() => app.setTab(tab.id)}>
                <Icon name={tab.icon} muted={!on} />
                <span>{tab.label}</span>
                {tab.id === 'friends' && requests > 0 && <span className="badge" aria-label={t('{n} offene Anfragen', { n: requests })}>{requests}</span>}
              </button>
            );
          })}
        </nav>
        {app.stack.map((r, i) => (
          <div key={i} hidden={i < app.stack.length - 1}>
            <RouteView r={r} />
          </div>
        ))}
        <CheckInFlow />
      </>
    );
  }

  return (
    <div className="app">
      {body}
      {app.user && !(onboarding && !app.location.simulated && app.location.status === 'off') && <TagPrompt />}
      {prompt?.k === 'location' && app.user && <LocationPrompt onClose={() => { setPrompt(null); askNotify(); }} />}
      {prompt?.k === 'notify' && app.user && <NotifyPrompt state={prompt.state} onClose={() => setPrompt(null)} />}
      {recovery && app.user && (
        <SetNewPassword
          onDone={(u) => {
            app.setUser(u);
            setRecovery(false);
            app.notify(t('Dein neues Passwort ist gespeichert.'), 'success');
          }}
        />
      )}
      {app.toast && <Toast key={app.toast.id} text={app.toast.text} kind={app.toast.kind} onDone={app.clearToast} />}
    </div>
  );
}
