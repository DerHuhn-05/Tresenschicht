import { useEffect, useState } from 'react';
import { api } from '../api';
import { useApp } from '../state/app';
import { Icon } from './Icon';
import { t } from '../lib/i18n';

/** Glocke mit Zähler für ungelesene Mitteilungen */
export function BellButton() {
  const app = useApp();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    api.notifications().then((l) => setUnread(l.filter((n) => !n.read).length)).catch(() => {});
  }, [app.version]);
  return (
    <button className="icon-btn bell-btn" onClick={() => app.push({ kind: 'notifications' })} aria-label={unread ? t('Mitteilungen, {n} neu', { n: unread }) : t('Mitteilungen')}>
      <Icon name="bell" />
      {unread > 0 && <span className="badge">{unread}</span>}
    </button>
  );
}
