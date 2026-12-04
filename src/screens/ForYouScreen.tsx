import { useEffect, useRef, useState } from 'react';
import { api, FEED_PAGE, type FeedItem } from '../api';
import { BellButton } from '../components/BellButton';
import { Icon } from '../components/Icon';
import { Sentinel } from '../components/LongList';
import { SkeletonFeed } from '../components/Skeleton';
import { Avatar, Empty } from '../components/ui';
import { relativeTime } from '../lib/format';
import { t } from '../lib/i18n';
import { useApp } from '../state/app';
import { VisitCard } from './CollectionScreens';

/** „Für dich“: die letzten Check-ins deiner Freunde, mit „Prost“ (einmal je Check-in) */
export function ForYouScreen() {
  const app = useApp();
  const [feed, setFeed] = useState<FeedItem[] | null>(null);
  const [end, setEnd] = useState(false);
  const loadingMore = useRef(false);

  useEffect(() => {
    api.feed().then((l) => {
      setFeed(l);
      setEnd(l.length < FEED_PAGE);
    }).catch(() => setFeed([]));
  }, [app.version]);

  // Seitenweise nachladen
  function loadMore() {
    if (!feed?.length || end || loadingMore.current) return;
    loadingMore.current = true;
    api.feed(feed[feed.length - 1].checkin.at)
      .then((l) => {
        setFeed((f) => [...(f ?? []), ...l.filter((x) => !f?.some((y) => y.checkin.id === x.checkin.id))]);
        setEnd(l.length < FEED_PAGE);
      })
      .catch(() => setEnd(true))
      .finally(() => (loadingMore.current = false));
  }

  // Sofort anzeigen, bei Fehler zurücknehmen. Ein zweites Prost auf denselben Check-in gibt es nicht.
  async function cheers(id: string) {
    const item = feed?.find((f) => f.checkin.id === id);
    if (!item || item.cheered) return;
    const mark = (v: boolean) => setFeed((f) => f?.map((x) => (x.checkin.id === id ? { ...x, cheered: v } : x)) ?? f);
    mark(true);
    try {
      await api.sendCheers(id);
      app.notify(t('Prost! @{name} bekommt eine Mitteilung.', { name: item.user.username }), 'success');
    } catch (e) {
      mark(false);
      app.notify((e as Error).message, 'error');
    }
  }

  return (
    <div className="screen">
      <div className="row-between page-title">
        <h1 className="t-display">{t('Für dich')}</h1>
        <BellButton />
      </div>
      {!feed ? <SkeletonFeed /> : feed.length === 0 ? (
        <Empty
          icon="feed"
          title={t('Noch nichts los')}
          text={t('Hier siehst du, wo deine Freunde eingecheckt haben. Füge Freunde hinzu, dann erscheinen ihre Check-ins hier.')}
          action={<button className="btn btn-primary" onClick={() => app.setTab('friends')}>{t('Freunde finden')}</button>}
        />
      ) : (
        <>
          {feed.map((f) => (
            <div key={f.checkin.id} style={{ marginBottom: 12 }}>
              <button className="row-gap" style={{ border: 0, background: 'none', padding: '4px 0', cursor: 'pointer', minHeight: 44 }} onClick={() => app.push({ kind: 'user', id: f.user.id })}>
                <Avatar url={f.user.avatarUrl} name={f.user.username} size="sm" />
                <span className="t-secondary muted">{relativeTime(f.checkin.at)}</span>
              </button>
              <VisitCard c={f.checkin} own={false} by={f.user.username} />
              <button
                className={`btn btn-secondary cheers-btn${f.cheered ? ' is-done' : ''}`}
                aria-pressed={f.cheered}
                disabled={f.cheered}
                onClick={() => cheers(f.checkin.id)}
              >
                <Icon name="cheers" size={20} />
                {f.cheered ? t('Angestoßen') : t('Prost')}
              </button>
            </div>
          ))}
          <Sentinel onVisible={loadMore} active={!end} />
        </>
      )}
    </div>
  );
}
