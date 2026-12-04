import { useEffect, useRef, useState } from 'react';
import { api, type AdminUser } from '../api';
import { Icon } from '../components/Icon';
import { Sentinel } from '../components/LongList';
import { SkeletonRows } from '../components/Skeleton';
import { Avatar, Confirm, Empty, Page, Sheet } from '../components/ui';
import { t } from '../lib/i18n';
import { useApp } from '../state/app';

const PAGE = 30;

/** Nutzer ansehen, sperren oder löschen (nur Admins; der Server prüft das ebenfalls) */
export function AdminUsersScreen() {
  const app = useApp();
  const [q, setQ] = useState('');
  const [list, setList] = useState<AdminUser[] | null>(null);
  const [end, setEnd] = useState(false);
  const [pick, setPick] = useState<AdminUser | null>(null);
  const [confirm, setConfirm] = useState<'ban' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    if (!app.user?.isAdmin) return;
    const my = ++seq.current;
    setList(null);
    const timer = setTimeout(() => {
      api.adminUsers({ query: q }).then((l) => {
        if (my !== seq.current) return;
        setList(l);
        setEnd(l.length < PAGE);
      }).catch((e) => {
        if (my !== seq.current) return;
        setList([]);
        app.notify((e as Error).message, 'error');
      });
    }, q ? 250 : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  function more() {
    if (!list?.length || end) return;
    const my = seq.current;
    api.adminUsers({ query: q, before: list[list.length - 1].createdAt }).then((l) => {
      if (my !== seq.current) return;
      setList((x) => [...(x ?? []), ...l]);
      setEnd(l.length < PAGE);
    }).catch(() => setEnd(true));
  }

  async function run(action: 'ban' | 'unban' | 'delete') {
    if (!pick) return;
    const u = pick;
    setBusy(true);
    try {
      if (action === 'delete') {
        await api.adminDeleteUser(u.id);
        setList((x) => x?.filter((y) => y.id !== u.id) ?? null);
        app.notify(t('Konto von @{name} gelöscht.', { name: u.username }), 'success');
      } else {
        await api.adminSetBan(u.id, action === 'ban');
        setList((x) => x?.map((y) => (y.id === u.id ? { ...y, banned: action === 'ban' } : y)) ?? null);
        app.notify(action === 'ban' ? t('@{name} ist gesperrt.', { name: u.username }) : t('@{name} ist wieder freigeschaltet.', { name: u.username }), 'success');
      }
      app.bump();
      setPick(null);
      setConfirm(null);
    } catch (e) {
      app.notify((e as Error).message, 'error');
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  if (!app.user?.isAdmin) {
    return (
      <Page onBack={app.pop} title={t('Nutzer')}>
        <Empty icon="lock" title={t('Kein Zugriff')} text={t('Diese Seite gibt es nur für Admins. Den Admin-Status vergibt man in Supabase.')} />
      </Page>
    );
  }

  return (
    <Page onBack={app.pop} title={t('Nutzer')} subtle>
      <h1 className="t-h2">{t('Nutzer')}</h1>
      <p className="muted t-secondary" style={{ marginTop: 4 }}>{t('Konten ansehen, sperren oder löschen.')}</p>
      <div className="input-icon" style={{ marginTop: 16 }}>
        <Icon name="search" />
        <input className="input" type="search" placeholder={t('Benutzername oder Name suchen')} aria-label={t('Nutzer suchen')} value={q} onChange={(e) => setQ(e.target.value)} autoCapitalize="none" autoCorrect="off" />
      </div>
      <div style={{ marginTop: 16 }}>
        {!list ? <SkeletonRows n={4} /> : list.length === 0 ? (
          <Empty icon="search" title={t('Niemand gefunden.')} text={t('Prüfe die Schreibweise.')} />
        ) : (
          <>
            <ul className="list">
              {list.map((u) => (
                <li key={u.id}>
                  <button className="list-row" onClick={() => setPick(u)}>
                    <Avatar url={u.avatarUrl} name={u.username} size="sm" />
                    <div className="grow">
                      <div className="title">@{u.username}</div>
                      <div className="sub">{[u.name, u.city].filter(Boolean).join(' · ') || '–'}</div>
                    </div>
                    {u.banned && <span className="status-tag abgelehnt">{t('gesperrt')}</span>}
                    {u.isAdmin && <span className="status-tag angenommen">Admin</span>}
                    <span className="chev"><Icon name="chevron-right" /></span>
                  </button>
                </li>
              ))}
            </ul>
            <Sentinel onVisible={more} active={!end} />
          </>
        )}
      </div>

      {pick && !confirm && (
        <Sheet label={`@${pick.username}`} onClose={() => setPick(null)}>
          <h2 className="t-h2" tabIndex={-1}>@{pick.username}</h2>
          <p className="muted t-secondary" style={{ marginTop: 4 }}>
            {[pick.name, pick.city].filter(Boolean).join(' · ')}
            {(pick.name || pick.city) && ' · '}
            {t('{n} Check-ins', { n: pick.checkins })}
          </p>
          {pick.isAdmin || pick.id === app.user.id ? (
            <p className="muted" style={{ marginTop: 16 }}>{t('Admins und das eigene Konto kann man hier nicht sperren oder löschen.')}</p>
          ) : (
            <div className="btn-stack" style={{ marginTop: 20 }}>
              {pick.banned ? (
                <button className="btn btn-block btn-primary" disabled={busy} onClick={() => run('unban')}>{t('Konto entsperren')}</button>
              ) : (
                <button className="btn btn-block btn-secondary" onClick={() => setConfirm('ban')}>{t('Konto sperren')}</button>
              )}
              <button className="btn btn-block btn-danger" onClick={() => setConfirm('delete')}>{t('Konto löschen')}</button>
            </div>
          )}
          <button className="btn btn-block btn-text" style={{ marginTop: 8 }} onClick={() => setPick(null)}>{t('Schließen')}</button>
        </Sheet>
      )}
      {pick && confirm === 'ban' && (
        <Confirm title={t('@{name} sperren?', { name: pick.username })} text={t('Die Person wird abgemeldet und kann sich nicht mehr anmelden. Du kannst sie später wieder freischalten.')} confirm={t('Konto sperren')} danger onConfirm={() => run('ban')} onCancel={() => setConfirm(null)} />
      )}
      {pick && confirm === 'delete' && (
        <Confirm title={t('Konto von @{name} löschen?', { name: pick.username })} text={t('Konto, Check-ins und Freundschaften werden endgültig gelöscht. Das lässt sich nicht rückgängig machen.')} confirm={t('Endgültig löschen')} danger onConfirm={() => run('delete')} onCancel={() => setConfirm(null)} />
      )}
    </Page>
  );
}
