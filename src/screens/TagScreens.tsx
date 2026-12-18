import { useEffect, useState } from 'react';
import { api, type PendingTag, type PublicProfile } from '../api';
import { Avatar, Empty, Page, Sheet, Spinner } from '../components/ui';
import { t } from '../lib/i18n';
import { useApp } from '../state/app';

/** Gruppen-Check-in: Freunde verlinken, die mit dir da sind. Sie bestätigen selbst per „Bist du hier?“. */
export function TagScreen({ checkinId }: { checkinId: string }) {
  const app = useApp();
  const [friends, setFriends] = useState<PublicProfile[] | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.friends().then(setFriends).catch(() => setFriends([])); }, []);
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length < 8 ? [...s, id] : s));
  return (
    <Page onBack={app.pop} title={t('Freunde verlinken')}>
      {!friends ? <Spinner /> : !friends.length ? (
        <Empty icon="friends" title={t('Noch keine Freunde')} text={t('Füge Freunde hinzu, dann kannst du sie bei gemeinsamen Besuchen verlinken.')} />
      ) : (
        <>
          <p className="muted" style={{ margin: '16px 0' }}>{t('Wer verlinkt ist, bekommt eine Frage „Bist du hier?“. Nur wer zusagt, bekommt den Besuch gutgeschrieben. Ohne Antwort verfällt die Verlinkung nach 3 Stunden.')}</p>
          <ul className="list">
            {friends.map((f) => (
              <li key={f.id}>
                <button className="row" role="checkbox" aria-checked={sel.includes(f.id)} onClick={() => toggle(f.id)} style={{ width: '100%' }}>
                  <Avatar url={f.avatarUrl} name={f.username} size="sm" />
                  <span className="grow t-body-strong">@{f.username}</span>
                  <input type="checkbox" readOnly checked={sel.includes(f.id)} tabIndex={-1} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <button
            className="btn btn-primary btn-block"
            style={{ marginTop: 24 }}
            disabled={!sel.length || busy}
            onClick={async () => {
              setBusy(true);
              try {
                const n = await api.tagFriends(checkinId, sel);
                app.notify(n ? t('Verlinkt. Sie bekommen eine Nachricht.') : t('Niemand verlinkt. Die Freunde waren schon eingecheckt oder es ist zu spät.'), n ? 'success' : 'info');
                app.pop();
              } catch (e) {
                app.notify((e as Error).message, 'error');
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('Verlinken')}
          </button>
        </>
      )}
    </Page>
  );
}

/** „Bist du hier?“ beim Öffnen der App, solange jemand dich verlinkt hat und es noch nicht bestätigt ist */
export function TagPrompt() {
  const app = useApp();
  const [tags, setTags] = useState<PendingTag[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!app.user) return;
    let last = 0;
    const load = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 30_000) return;
      last = Date.now();
      api.pendingTags().then(setTags).catch(() => {});
    };
    load();
    document.addEventListener('visibilitychange', load);
    return () => document.removeEventListener('visibilitychange', load);
  }, [app.user?.id, app.version]);
  const tag = tags[0];
  if (!tag) return null;
  const next = () => setTags((l) => l.slice(1));
  async function answer(yes: boolean) {
    setBusy(true);
    try {
      if (yes) {
        if (await api.confirmTag(tag.id)) { app.notify(t('Check-in im {pub} gespeichert.', { pub: tag.pubName }), 'success'); app.bump(); }
        else app.notify(t('Die Verlinkung ist abgelaufen.'), 'info');
      } else await api.declineTag(tag.id);
      next();
    } catch (e) {
      app.notify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet label={t('Bist du hier?')} closable={false}>
      <h2 className="t-h2" tabIndex={-1}>{t('Bist du gerade hier?')}</h2>
      <p style={{ margin: '12px 0 24px' }}>{t('@{name} hat dich im {pub} verlinkt. Bestätigst du, bekommst du den Besuch gutgeschrieben. Sonst wird die Verlinkung zurückgezogen.', { name: tag.username, pub: tag.pubName })}</p>
      <div className="btn-stack">
        <button className="btn btn-primary btn-block" disabled={busy} onClick={() => answer(true)}>{t('Ja, ich bin hier')}</button>
        <button className="btn btn-secondary btn-block" disabled={busy} onClick={() => answer(false)}>{t('Nein')}</button>
      </div>
    </Sheet>
  );
}
