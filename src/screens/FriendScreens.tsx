import { useEffect, useMemo, useRef, useState } from 'react';
import { api, FEED_PAGE, type CheckIn, type CollectionEntry, type FeedItem, type FriendRequest, type PublicProfile, type RankEntry } from '../api';
import { BadgeGrid } from '../components/Badges';
import { badgesOf } from '../lib/badges';
import { Icon } from '../components/Icon';
import { Avatar, Confirm, Empty, Notice, Page } from '../components/ui';
import { Sentinel } from '../components/LongList';
import { SkeletonFeed, SkeletonProfile, SkeletonRows, SkeletonStats } from '../components/Skeleton';
import { relativeTime } from '../lib/format';
import { ShareProfile } from '../components/ShareProfile';
import { useApp } from '../state/app';
import { StatsPanel } from '../components/Stats';
import { CollectionView, VisitCard } from './CollectionScreens';
import { LOCALE, plural, t } from '../lib/i18n';

export function FriendsScreen() {
  const app = useApp();
  const [view, setView] = useState<'feed' | 'friends' | 'rank'>('feed');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<PublicProfile[] | null>(null);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [friends, setFriends] = useState<PublicProfile[] | null>(null);
  const [feed, setFeed] = useState<FeedItem[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [feedEnd, setFeedEnd] = useState(false);
  const loadingMore = useRef(false);
  // Feed in Seiten: beim Runterscrollen die nächsten FEED_PAGE Einträge laden
  function loadMore() {
    if (!feed?.length || feedEnd || loadingMore.current) return;
    loadingMore.current = true;
    api.feed(feed[feed.length - 1].checkin.at)
      .then((l) => {
        setFeed((f) => [...(f ?? []), ...l.filter((x) => !f?.some((y) => y.checkin.id === x.checkin.id))]);
        setFeedEnd(l.length < FEED_PAGE);
      })
      .catch(() => setFeedEnd(true))
      .finally(() => (loadingMore.current = false));
  }

  useEffect(() => {
    api.friendRequests().then(setRequests).catch(() => {});
    api.friends().then(setFriends).catch(() => setFriends([]));
    api.feed().then((l) => {
      setFeed(l);
      setFeedEnd(l.length < FEED_PAGE);
    }).catch(() => setFeed([]));
    api.notifications().then((l) => setUnread(l.filter((n) => !n.read).length)).catch(() => {});
  }, [app.version]);

  useEffect(() => {
    if (q.trim().length < 2) return setFound(null);
    const timer = setTimeout(() => api.searchUsers(q).then(setFound).catch(() => setFound([])), 250);
    return () => clearTimeout(timer);
  }, [q, app.version]);

  // Oberfläche sofort aktualisieren, bei Fehler zurücknehmen
  async function respond(id: string, accept: boolean) {
    const before = requests;
    setRequests(requests.filter((r) => r.user.id !== id));
    app.notify(accept ? t('Ihr seid jetzt befreundet.') : t('Anfrage abgelehnt.'), 'success');
    try {
      await api.respondFriendRequest(id, accept);
      app.bump();
    } catch (e) {
      setRequests(before);
      app.notify((e as Error).message, 'error');
    }
  }

  return (
    <div className="screen">
      <div className="row-between page-title">
        <h1 className="t-display">{t('Freunde')}</h1>
        <div className="row-gap" style={{ gap: 4 }}>
        <ShareProfile />
        <button className="icon-btn bell-btn" onClick={() => app.push({ kind: 'notifications' })} aria-label={unread ? t('Mitteilungen, {n} neu', { n: unread }) : t('Mitteilungen')}>
          <Icon name="bell" />
          {unread > 0 && <span className="badge">{unread}</span>}
        </button>
        </div>
      </div>
      <div className="input-icon">
        <Icon name="search" />
        <input className="input" type="search" placeholder={t('Benutzername suchen')} aria-label={t('Freunde nach Benutzername suchen')} value={q} onChange={(e) => setQ(e.target.value)} autoCapitalize="none" autoCorrect="off" />
      </div>

      {found ? (
        <section className="section" style={{ marginTop: 16 }} aria-live="polite">
          {found.length === 0 ? <p className="muted">{t('Niemand mit diesem Benutzernamen.')}</p> : (
            <ul className="list">
              {found.map((u) => (
                <li key={u.id}>
                  <button className="list-row" onClick={() => app.push({ kind: 'user', id: u.id })}>
                    <Avatar url={u.avatarUrl} name={u.username} size="sm" />
                    <div className="grow">
                      <div className="title">@{u.username}</div>
                      <div className="sub">{{ friends: t('Befreundet'), requested_by_me: t('Angefragt'), requested_by_them: t('Möchte mit dir befreundet sein'), none: t('Privates Profil'), self: '', blocked: t('Gesperrt') }[u.friendship]}</div>
                    </div>
                    <span className="chev"><Icon name="chevron-right" /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <>
          {requests.length > 0 && (
            <section className="section" style={{ marginTop: 24 }}>
              <h2 className="t-h3 section-title">{t('Anfragen')}</h2>
              <ul className="list">
                {requests.map((r) => (
                  <li key={r.user.id} className="list-row" style={{ cursor: 'default', flexWrap: 'wrap' }}>
                    <Avatar url={r.user.avatarUrl} name={r.user.username} size="sm" />
                    <div className="grow">
                      <div className="title">@{r.user.username}</div>
                      <div className="sub">{relativeTime(r.at)}</div>
                    </div>
                    <div className="row-gap">
                      <button className="btn btn-primary" style={{ minWidth: 0, minHeight: 44 }} onClick={() => respond(r.user.id, true)}>{t('Annehmen')}</button>
                      <button className="btn btn-text" onClick={() => respond(r.user.id, false)} aria-label={t('Anfrage von {name} ablehnen', { name: r.user.username })}>{t('Ablehnen')}</button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="segmented" role="tablist" aria-label={t('Ansicht')} style={{ marginTop: 24 }}>
            <button role="tab" aria-selected={view === 'feed'} onClick={() => setView('feed')}>{t('Feed')}</button>
            <button role="tab" aria-selected={view === 'friends'} onClick={() => setView('friends')}>
              {t('Freunde')}{friends ? ` (${friends.length})` : ''}
            </button>
            <button role="tab" aria-selected={view === 'rank'} onClick={() => setView('rank')}>{t('Rangliste')}</button>
          </div>

          <div style={{ marginTop: 16 }}>
            {view === 'rank' ? <Leaderboard /> : view === 'feed' ? (
              !feed ? <SkeletonFeed /> : feed.length === 0 ? (
                <Empty icon="feed" title={t('Noch nichts los')} text={t('Hier siehst du, wo deine Freunde eingecheckt haben. Such oben nach ihrem Benutzernamen oder teil dein Profil.')} action={friends?.length === 0 ? <ShareProfile variant="button" /> : undefined} />
              ) : (
                feed.map((f) => (
                  <div key={f.checkin.id} style={{ marginBottom: 12 }}>
                    <button className="row-gap" style={{ border: 0, background: 'none', padding: '4px 0', cursor: 'pointer', minHeight: 44 }} onClick={() => app.push({ kind: 'user', id: f.user.id })}>
                      <Avatar url={f.user.avatarUrl} name={f.user.username} size="sm" />
                      <span className="t-secondary muted">{relativeTime(f.checkin.at)}</span>
                    </button>
                    <VisitCard c={f.checkin} own={false} by={f.user.username} />
                  </div>
                )).concat(<Sentinel key="more" onVisible={loadMore} active={!feedEnd} />)
              )
            ) : !friends ? <SkeletonRows avatar /> : friends.length === 0 ? (
              <Empty icon="friends" title={t('Noch keine Freunde')} text={t('Such oben nach einem Benutzernamen oder teil dein Profil. Wer den Link öffnet, kann dir direkt eine Anfrage schicken.')} action={<ShareProfile variant="button" />} />
            ) : (
              <ul className="list long">
                {friends.map((u) => (
                  <li key={u.id}>
                    <button className="list-row" onClick={() => app.push({ kind: 'user', id: u.id })}>
                      <Avatar url={u.avatarUrl} name={u.username} size="sm" />
                      <div className="grow">
                        <div className="title">{u.firstName} {u.lastName}</div>
                        <div className="sub">@{u.username}{u.city ? ` · ${u.city}` : ''}</div>
                      </div>
                      <span className="chev"><Icon name="chevron-right" /></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}

type RankBy = 'pubs' | 'cities' | 'countries';

/** Rangliste: du und deine Freunde, sortierbar nach Kneipen, Städten oder Ländern */
function Leaderboard() {
  const app = useApp();
  const [rows, setRows] = useState<RankEntry[] | null>(null);
  const [by, setBy] = useState<RankBy>('pubs');
  useEffect(() => {
    api.leaderboard().then(setRows).catch(() => setRows([]));
  }, [app.version]);
  const LABEL: Record<RankBy, [string, string]> = { pubs: ['Kneipe', 'Kneipen'], cities: ['Stadt', 'Städte'], countries: ['Land', 'Länder'] };
  const sorted = useMemo(
    () => (rows ?? []).slice().sort((a, b) => b[by] - a[by] || b.pubs - a.pubs || b.checkins - a.checkins || a.user.username.localeCompare(b.user.username)),
    [rows, by]
  );
  // gleiche Zahl = gleicher Platz
  const place = (i: number) => {
    let k = i;
    while (k > 0 && sorted[k - 1][by] === sorted[i][by]) k--;
    return k + 1;
  };
  if (!rows) return <SkeletonRows avatar />;
  return (
    <section>
      <div className="chips" role="group" aria-label={t('Sortieren nach')} style={{ marginBottom: 12 }}>
        {(Object.keys(LABEL) as RankBy[]).map((k) => (
          <button key={k} className="chip" aria-pressed={by === k} onClick={() => setBy(k)}>{t(LABEL[k][1])}</button>
        ))}
      </div>
      {rows.length <= 1 && <p className="muted" style={{ marginBottom: 12 }}>{t('Sobald du Freunde hast, siehst du hier, wer die meisten hat.')}</p>}
      <ol className="list rank-list">
        {sorted.map((r, i) => {
          const me = r.user.friendship === 'self';
          const n = place(i);
          return (
            <li key={r.user.id}>
              <button className={`list-row${me ? ' rank-me' : ''}`} onClick={() => !me && app.push({ kind: 'user', id: r.user.id })} style={me ? { cursor: 'default' } : undefined}>
                <span className={`rank-place${n <= 3 ? ` p${n}` : ''}`} aria-label={t('Platz {n}', { n })}>{n}</span>
                <Avatar url={r.user.avatarUrl} name={r.user.username} size="sm" />
                <div className="grow">
                  <div className="title">{me ? t('Du') : `${r.user.firstName ?? ''} ${r.user.lastName ?? ''}`.trim() || `@${r.user.username}`}</div>
                  <div className="sub">@{r.user.username} · {plural(r.checkins, 'Check-in', 'Check-ins')}</div>
                </div>
                <div className="rank-n">
                  <strong>{r[by].toLocaleString(LOCALE)}</strong>
                  <span className="muted t-caption">{t(LABEL[by][r[by] === 1 ? 0 : 1])}</span>
                </div>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** F3: Ohne Freundschaft nur Profilbild und Benutzername. */
export function UserProfile({ id, shared = false }: { id: string; shared?: boolean }) {
  const app = useApp();
  const [p, setP] = useState<PublicProfile | null | undefined>(undefined);
  const [entries, setEntries] = useState<CollectionEntry[] | null>(null);
  const [visits, setVisits] = useState<CheckIn[]>([]);
  const [remove, setRemove] = useState(false);
  const [block, setBlock] = useState(false);

  useEffect(() => {
    api.profile(id).then((x) => {
      setP(x);
      if (x && (x.friendship === 'friends' || x.friendship === 'self')) {
        api.collection(id).then(setEntries);
        api.checkIns(id).then(setVisits);
      } else setEntries(null);
    });
  }, [id, app.version]);

  if (p === undefined) return <Page onBack={app.pop} title={t('Profil')}><SkeletonProfile /></Page>;
  if (p === null) return <Page onBack={app.pop} title={t('Profil')}><p>{t('Dieses Profil gibt es nicht mehr.')}</p></Page>;

  const friends = p.friendship === 'friends';
  /** Oberfläche sofort aktualisieren, bei Fehler zurücknehmen */
  async function act(next: PublicProfile['friendship'], call: () => Promise<void>, ok?: string) {
    const prev = p!;
    setP({ ...prev, friendship: next });
    if (ok) app.notify(ok, 'success');
    try {
      await call();
      app.bump();
    } catch (e) {
      setP(prev);
      app.notify((e as Error).message, 'error');
    }
  }
  return (
    <Page onBack={app.pop} title={`@${p.username}`}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12 }}>
        <Avatar url={p.avatarUrl} name={p.username} size="lg" />
        <div>
          {friends && <h1 className="t-h1">{p.firstName} {p.lastName}</h1>}
          <p className={friends ? 'muted' : 't-h2'}>@{p.username}{friends && p.city ? ` · ${p.city}` : ''}</p>
        </div>
      </div>

      {shared && p.friendship !== 'blocked' && (
        <div style={{ marginTop: 20 }} role="status">
          <Notice icon="friend-add">{friends ? t('Ihr seid schon befreundet.') : p.friendship === 'requested_by_me' ? t('Du hast @{name} schon angefragt.', { name: p.username }) : t('@{name} hat dir das Profil geteilt. Schick eine Anfrage, dann seht ihr gegenseitig eure Kneipen.', { name: p.username })}</Notice>
        </div>
      )}

      {p.friendship === 'blocked' && (
        <div className="stack" style={{ marginTop: 24 }}>
          <p className="muted">{t('Du hast @{name} gesperrt. Ihr findet euch nicht in der Suche und könnt euch keine Anfragen schicken.', { name: p.username })}</p>
          <button className="btn btn-secondary btn-block" onClick={() => act('none', () => api.unblockUser(p.id), t('@{name} ist entsperrt.', { name: p.username }))}>
            {t('Entsperren')}
          </button>
        </div>
      )}

      {!friends && p.friendship !== 'blocked' && (
        <div className="stack" style={{ marginTop: 24 }}>
          <div className="row-gap muted"><Icon name="lock" size={20} /><span>{t('Dieses Profil ist privat. Sammlung und Fotos sehen nur Freunde.')}</span></div>
          {p.friendship === 'none' && (
            <button className="btn btn-primary btn-block" onClick={() => act('requested_by_me', () => api.sendFriendRequest(p.id), t('Anfrage gesendet.'))}>
              <Icon name="friend-add" />
              {t('Freundschaft anfragen')}
            </button>
          )}
          {p.friendship === 'requested_by_me' && <p className="muted">{t('Anfrage gesendet. Sobald @{name} annimmt, seht ihr gegenseitig eure Kneipen.', { name: p.username })}</p>}
          {p.friendship === 'requested_by_them' && (
            <div className="row-gap">
              <button className="btn btn-primary" onClick={() => act('friends', () => api.respondFriendRequest(p.id, true), t('Ihr seid jetzt befreundet.'))}>{t('Annehmen')}</button>
              <button className="btn btn-secondary" onClick={() => act('none', () => api.respondFriendRequest(p.id, false))}>{t('Ablehnen')}</button>
            </div>
          )}
        </div>
      )}

      {friends && (
        <>
          {!entries ? <div style={{ marginTop: 24 }}><SkeletonStats /></div> : (
            <>
              <div style={{ margin: '24px 0' }}><StatsPanel entries={entries} /></div>
              {entries.length === 0 ? <p className="muted">{t('@{name} hat noch keine Kneipe gesammelt.', { name: p.username })}</p> : <CollectionView entries={entries} userId={p.id} own={false} />}
              <section className="section">
                <h2 className="t-h3 section-title">{t('Abzeichen')}</h2>
                <BadgeGrid badges={badgesOf(entries, visits)} onlyEarned />
              </section>
            </>
          )}
          <button className="btn btn-text btn-block danger-text" style={{ marginTop: 32 }} onClick={() => setRemove(true)}>
            {t('Freundschaft beenden')}
          </button>
        </>
      )}
      {p.friendship !== 'blocked' && (
        <button className="btn btn-text btn-block danger-text" style={{ marginTop: friends ? 0 : 32 }} onClick={() => setBlock(true)}>
          {t('@{name} sperren', { name: p.username })}
        </button>
      )}
      {block && (
        <Confirm
          title={t('@{name} sperren?', { name: p.username })}
          text={t('Eine Freundschaft endet. Ihr findet euch nicht mehr in der Suche und könnt euch keine Anfragen schicken. @{name} erfährt nichts davon. Du kannst das jederzeit im Profil unter „Gesperrte Nutzer“ aufheben.', { name: p.username })}
          confirm={t('Sperren')}
          danger
          onCancel={() => setBlock(false)}
          onConfirm={async () => {
            setBlock(false);
            await act('blocked', () => api.blockUser(p.id), t('@{name} ist gesperrt.', { name: p.username }));
          }}
        />
      )}
      {remove && (
        <Confirm
          title={t('Freundschaft beenden?')}
          text={t('Ihr seht dann gegenseitig keine Kneipen und Fotos mehr. @{name} wird nicht benachrichtigt.', { name: p.username })}
          confirm={t('Beenden')}
          danger
          onCancel={() => setRemove(false)}
          onConfirm={async () => {
            setRemove(false);
            await act('none', () => api.removeFriend(p.id));
          }}
        />
      )}
    </Page>
  );
}
