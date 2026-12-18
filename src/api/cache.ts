import type { Api } from './types';

/**
 * Zwischenspeicher vor dem Backend.
 * - Gleiche Leseanfragen, die gleichzeitig laufen, gehen nur einmal raus (z. B. Sammlung auf Karte und Profil).
 * - Ergebnisse von Leseanfragen werden kurz gemerkt (Dauer je Methode unten).
 * - Jede schreibende Methode (Check-in, Anfrage, Speichern …) leert den ganzen Speicher, damit danach
 *   nichts Veraltetes angezeigt wird.
 */
const READ_TTL: Partial<Record<keyof Api, number>> = {
  collection: 30_000,
  checkIns: 30_000,
  lastCheckIn: 15_000,
  feed: 20_000,
  friends: 60_000,
  leaderboard: 60_000,
  friendRequests: 20_000,
  friendsAtPub: 60_000,
  pubTop: 60_000,
  profile: 30_000,
  notifications: 15_000,
  notifyPrefs: 300_000,
  bookmarks: 60_000,
  blockedUsers: 60_000,
  getPub: 300_000,
  countryTotals: 3_600_000,
  nearestPubs: 30_000,
  pushKey: 3_600_000,
};

/** Lesen ohne Zwischenspeichern und ohne den Speicher zu leeren (eigener Cache, Standort, Suche, Prüfung) */
const PASS = new Set<keyof Api>(['pubTile', 'pubsInBounds', 'nearbyPubs', 'searchPubs', 'searchUsers', 'isUsernameFree', 'reviewQueue', 'reportQueue', 'reviewByLink', 'flushPush', 'reportPerf', 'adminEdits', 'adminCounts', 'purgeOldEdits', 'adminClearHistory', 'myOpenEdit', 'adminUsers', 'pendingTags']);

type Entry = { at: number; value?: unknown; pending?: Promise<unknown> };

export function withCache(api: Api): Api {
  const store = new Map<string, Entry>();
  const clear = () => store.clear();

  return new Proxy(api, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== 'function') return value;
      const name = prop as keyof Api;
      const ttl = READ_TTL[name];

      if (ttl) {
        return (...args: unknown[]) => {
          const key = `${String(name)}:${JSON.stringify(args)}`;
          const hit = store.get(key);
          if (hit?.pending) return hit.pending;
          if (hit && 'value' in hit && Date.now() - hit.at < ttl) return Promise.resolve(hit.value);
          const pending = (value as (...a: unknown[]) => Promise<unknown>).apply(target, args).then(
            (v) => {
              // nur speichern, wenn der Speicher in der Zwischenzeit nicht geleert wurde
              if (store.get(key)?.pending === pending) store.set(key, { at: Date.now(), value: v });
              return v;
            },
            (e) => {
              if (store.get(key)?.pending === pending) store.delete(key);
              throw e;
            }
          );
          store.set(key, { at: Date.now(), pending });
          return pending;
        };
      }

      if (PASS.has(name)) return value.bind(target);

      // schreibend: Speicher vorher und nachher leeren
      return (...args: unknown[]) => {
        clear();
        const r = (value as (...a: unknown[]) => unknown).apply(target, args);
        if (r instanceof Promise) return r.finally(clear);
        return r;
      };
    },
  });
}
