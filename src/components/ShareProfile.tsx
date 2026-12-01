import { Icon } from './Icon';
import { useApp } from '../state/app';
import { shareProfile } from '../lib/share';
import { t } from '../lib/i18n';

/** Eigenes Profil teilen: als Symbol (Kopfzeile) oder als Knopf mit Text */
export function ShareProfile({ variant = 'icon', className }: { variant?: 'icon' | 'button'; className?: string }) {
  const app = useApp();
  const u = app.user!;
  async function go() {
    const r = await shareProfile(u);
    if (r === 'copied') app.notify(t('Link kopiert. Schick ihn deinen Freunden, dann können sie dich hinzufügen.'), 'success');
    else if (r === 'failed') app.notify(t('Teilen hat nicht geklappt. Deine Freunde finden dich auch über @{name}.', { name: u.username }), 'error');
  }
  if (variant === 'button') {
    return (
      <button className={`btn btn-secondary btn-block ${className ?? ''}`} onClick={go}>
        <Icon name="share" />
        {t('Profil teilen')}
      </button>
    );
  }
  return (
    <button className={`icon-btn ${className ?? ''}`} onClick={go} aria-label={t('Profil teilen')}>
      <Icon name="share" />
    </button>
  );
}
