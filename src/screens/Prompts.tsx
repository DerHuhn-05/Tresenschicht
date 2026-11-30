import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { Notice, Sheet } from '../components/ui';
import { t } from '../lib/i18n';
import { enablePush, type PushState } from '../lib/push';
import { load, save } from '../lib/storage';
import { standalone, useApp } from '../state/app';

/** Standort nicht freigegeben: bei jedem Öffnen der App einmal nachfragen */
export function LocationPrompt({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const [asked, setAsked] = useState(false);
  const s = app.location.status;

  useEffect(() => {
    if (asked && s === 'ok') {
      app.notify(t('Standort freigegeben. Du kannst jetzt einchecken.'), 'success');
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, s]);

  const blocked = asked && s === 'denied';
  return (
    <Sheet label={t('Standort freigeben?')} onClose={onClose}>
      <span className="prompt-icon" aria-hidden="true"><Icon name="location" size={28} /></span>
      <h2 className="t-h2" tabIndex={-1} style={{ marginTop: 12 }}>{t('Standort freigeben?')}</h2>
      <p className="muted" style={{ marginTop: 8 }}>
        {t('Zum Einchecken braucht Tresenschicht deinen Standort, nur solange die App offen ist. Niemand sieht ihn, nur deine Kneipen.')}
      </p>
      {blocked && (
        <div style={{ marginTop: 16 }}>
          <Notice icon="warning">
            {standalone
              ? t('iOS lässt diese Home-Bildschirm-App nicht nach dem Standort fragen. Lösch die App vom Home-Bildschirm und füge sie über Safari neu hinzu.')
              : t('Dein iPhone hat den Standort abgelehnt. In der Anleitung steht, wo du ihn wieder erlaubst.')}
          </Notice>
        </div>
      )}
      <div className="btn-stack" style={{ marginTop: 20 }}>
        {blocked ? (
          <button className="btn btn-primary btn-block" onClick={() => { onClose(); app.push({ kind: 'locationHelp' }); }}>{t('Zur Anleitung')}</button>
        ) : (
          <button className="btn btn-primary btn-block" disabled={asked && s === 'asking'} onClick={() => { setAsked(true); app.requestLocation(); }}>
            <Icon name="location" size={20} /> {asked && s === 'asking' ? t('Standort wird bestimmt …') : t('Standort freigeben')}
          </button>
        )}
        <button className="btn btn-text btn-block" onClick={onClose}>{t('Später')}</button>
      </div>
    </Sheet>
  );
}

const LATER_KEY = 'tresen-push-later';
const DECLINED_KEY = 'tresen-push-declined';
const LATER_DAYS = 3;

/** Soll die Mitteilungs-Abfrage gezeigt werden? Nicht nach „Ablehnen“, nach „Später“ erst nach ein paar Tagen. */
export function wantsNotifyPrompt(state: PushState) {
  if (state !== 'off' && state !== 'needs-home') return false;
  if (load(DECLINED_KEY, false)) return false;
  return Date.now() - load(LATER_KEY, 0) > LATER_DAYS * 86400_000;
}

export function NotifyPrompt({ state, onClose }: { state: PushState; onClose: () => void }) {
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const later = () => {
    save(LATER_KEY, Date.now());
    onClose();
  };
  const decline = () => {
    save(DECLINED_KEY, true);
    app.notify(t('Alles klar. Du kannst Mitteilungen jederzeit im Profil unter „Mitteilungen“ einschalten.'));
    onClose();
  };
  async function activate() {
    setBusy(true);
    try {
      const s = await enablePush();
      if (s === 'on') app.notify(t('Mitteilungen sind an. Wir melden uns, wenn was los ist.'), 'success');
      else if (s === 'denied') app.notify(t('Mitteilungen sind für die App nicht erlaubt.'), 'error');
      if (s !== 'on') save(LATER_KEY, Date.now());
      onClose();
    } catch (e) {
      app.notify((e as Error).message, 'error');
      save(LATER_KEY, Date.now());
      onClose();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet label={t('Mitteilungen aktivieren?')} onClose={later}>
      <span className="prompt-icon" aria-hidden="true"><Icon name="bell" size={28} /></span>
      <h2 className="t-h2" tabIndex={-1} style={{ marginTop: 12 }}>{t('Mitteilungen aktivieren?')}</h2>
      <ul className="prompt-list">
        <li><Icon name="friend-add" size={20} />{t('Neue Freundschaftsanfragen')}</li>
        <li><Icon name="checkin" size={20} />{t('Wenn Freunde in einer Kneipe einchecken')}</li>
        <li><Icon name="beer" size={20} />{t('Alle zwei Wochen ein Spruch fürs Wochenende')}</li>
      </ul>
      {state === 'needs-home' && (
        <Notice icon="info">{t('Auf dem iPhone gibt es Push nur in der App vom Home-Bildschirm: In Safari auf Teilen tippen, dann „Zum Home-Bildschirm“. Danach die App von dort öffnen.')}</Notice>
      )}
      <p className="t-caption muted" style={{ marginTop: 12 }}>{t('Was genau kommt, stellst du jederzeit im Profil unter „Mitteilungen“ ein.')}</p>
      <div className="btn-stack" style={{ marginTop: 16 }}>
        {state === 'off' && (
          <button className="btn btn-primary btn-block" disabled={busy} onClick={activate}>
            <Icon name="bell" size={20} /> {t('Aktivieren')}
          </button>
        )}
        <button className="btn btn-secondary btn-block" disabled={busy} onClick={later}>{t('Später')}</button>
        <button className="btn btn-text btn-block" disabled={busy} onClick={decline}>{t('Ablehnen')}</button>
      </div>
    </Sheet>
  );
}
