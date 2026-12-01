import { t } from './i18n';

// Profil teilen: ein persönlicher Link ?add=<id>&u=<benutzername>.
// Wer ihn öffnet, landet auf dem Profil und kann eine Freundschaft anfragen.
// Ohne Anmeldung wird der Link gemerkt und nach dem Anmelden oder Registrieren geöffnet.

const KEY = 'tresen-add';
const ID = /^[A-Za-z0-9-]{1,64}$/;
const NAME = /^[A-Za-z0-9._]{3,24}$/;

export interface SharedProfile {
  id: string;
  username?: string;
}

export function profileLink(u: { id: string; username: string }) {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('add', u.id);
  url.searchParams.set('u', u.username);
  return url.toString();
}

/** Teilen-Menü des Geräts; ohne Teilen-Menü wird der Link kopiert */
export async function shareProfile(u: { id: string; username: string }): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const url = profileLink(u);
  const text = t('Füg mich auf Tresenschicht hinzu: @{name}', { name: u.username });
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Tresenschicht', text, url });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
      // z. B. ohne Nutzergeste abgelehnt: auf Kopieren ausweichen
    }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** Beim Start: ?add=… aus der Adresse lesen, merken und aus der Adresszeile entfernen */
export function captureSharedProfile() {
  const params = new URLSearchParams(location.search);
  const id = params.get('add');
  if (id === null) return;
  const name = params.get('u') ?? '';
  if (ID.test(id)) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ id, username: NAME.test(name) ? name : undefined, at: Date.now() }));
    } catch {
      /* privater Modus: dann nur ohne Anmeldung verloren */
    }
  }
  params.delete('add');
  params.delete('u');
  const rest = params.toString();
  history.replaceState(history.state, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
}

/** Gemerkter geteilter Link (höchstens 7 Tage alt) */
export function pendingSharedProfile(): SharedProfile | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (SharedProfile & { at: number }) | null;
    if (!v || !ID.test(v.id) || Date.now() - v.at > 7 * 86_400_000) return null;
    return { id: v.id, username: v.username };
  } catch {
    return null;
  }
}

export function clearSharedProfile() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* egal */
  }
}
