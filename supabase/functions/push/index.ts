// Push-Mitteilungen verschicken (Web Push, auch auf dem iPhone in der Home-Bildschirm-App).
//
// { action: 'key' }   → öffentlicher Schlüssel, mit dem sich ein Gerät anmeldet
// { action: 'recap' }   → ab 1. Januar einmal: „Schau dir deinen Recap an“ an alle mit Check-ins im Vorjahr.
// { action: 'weekend' } → alle zwei Wochen (gerade Kalenderwoche) Freitag- oder Samstagabend ein Spruch an alle.
//                       Ein GitHub-Zeitplan ruft das freitags und samstags abends auf; die Funktion prüft selbst
//                       Tag, Uhrzeit (Berlin) und Woche und verschickt jede Runde nur einmal (Tabelle broadcasts).
// { action: 'flush' } → offene Mitteilungen (notifications.pushed_at leer) an alle Geräte der Empfänger schicken.
//                       Die App ruft das nach jeder Aktion auf, die Mitteilungen auslösen kann. Ohne Parameter,
//                       daher harmlos: Es werden nur Mitteilungen verschickt, die ohnehin anstehen.
//
// Die Schlüssel (VAPID) werden aus dem Service-Schlüssel des Projekts abgeleitet: kein zusätzliches Secret nötig,
// und sie bleiben gleich, solange der Service-Schlüssel gleich bleibt.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import webpush from 'npm:web-push@3.6.7';
import { createECDH, createHmac } from 'node:crypto';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const APP_URL = (Deno.env.get('APP_URL') || 'https://derhuhn-05.github.io/Tresenschicht/').replace(/\/?$/, '/');
const CONTACT = `mailto:${Deno.env.get('ADMIN_EMAIL') || 'tresenschicht@gmx.net'}`;

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function vapidKeys() {
  const priv = createHmac('sha256', SERVICE_KEY).update('tresenschicht-vapid-v1').digest();
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(priv);
  return { publicKey: b64url(new Uint8Array(ecdh.getPublicKey())), privateKey: b64url(new Uint8Array(priv)) };
}
const VAPID = vapidKeys();
webpush.setVapidDetails(CONTACT, VAPID.publicKey, VAPID.privateKey);

type Note = { id: string; user_id: string; kind: string; data: Record<string, any> };

/** Wochenend-Sprüche: [Titel, Text], deutsch und englisch an derselben Stelle. Kein Aufruf zum Viel-Trinken. */
const WEEKEND: { de: [string, string]; en: [string, string] }[] = [
  { de: ['Feierabend!', 'Die Woche war lang, der Weg zum Tresen ist kurz. Schaffst du das?'], en: ['Weekend!', 'The week was long, the way to the bar is short. You got this?'] },
  { de: ['Deine Stammkneipe hat angerufen', 'Sie fragt, ob du noch lebst. Zeig dich mal wieder!'], en: ['Your local called', 'They asked if you are still alive. Time to show up!'] },
  { de: ['Sofa oder Stammtisch?', 'Wir wissen, was deine Freunde heute Abend wählen würden.'], en: ['Sofa or regulars’ table?', 'We know what your friends would pick tonight.'] },
  { de: ['Neue Kneipe, neues Glück', 'Irgendwo wartet eine Theke, die du noch nicht kennst. Ab auf die Karte!'], en: ['New pub, new luck', 'Somewhere there is a bar you haven’t met yet. Check the map!'] },
  { de: ['Netflix kann warten', 'Die Theke nicht. Heute ist ein guter Abend für einen Check-in.'], en: ['Netflix can wait', 'The bar can’t. Tonight is a good night for a check-in.'] },
  { de: ['Der Barhocker ist vorgeheizt', 'Wo bleibst du? Deine Sammlung wächst nicht von allein.'], en: ['The bar stool is warmed up', 'Where are you? Your collection won’t grow by itself.'] },
  { de: ['Alte Tresenweisheit', 'Wer nicht ausgeht, sammelt keine Kneipen.'], en: ['Old bar wisdom', 'If you never go out, you never collect any pubs.'] },
  { de: ['Kleiner Tipp vom Tresen', 'Pils oder Spezi, egal: Hauptsache, ihr seid heute zusammen unterwegs.'], en: ['A tip from the bar', 'Beer or soft drink, who cares: just get out there together tonight.'] },
  { de: ['Nur so ein Gefühl', 'Deine Freunde sind wahrscheinlich schon unterwegs. Und du?'], en: ['Just a feeling', 'Your friends are probably already out. And you?'] },
  { de: ['Dein nächstes Abzeichen wartet', 'Eine neue Kneipe heute Abend, und schon bist du ihm ein Stück näher.'], en: ['Your next badge is waiting', 'One new pub tonight and you’re a step closer.'] },
  { de: ['Zeit für eine Runde', 'Alkoholfrei zählt genauso. Hauptsache, du kommst raus!'], en: ['Time for a round', 'Alcohol-free counts just the same. Just get out there!'] },
  { de: ['Wochenend-Alarm', 'Die Kneipe um die Ecke hat heute garantiert einen Platz für dich frei.'], en: ['Weekend alert', 'The pub around the corner surely has a seat for you tonight.'] },
  { de: ['Stammtisch-Einladung', 'Schnapp dir zwei Leute und probier eine Kneipe, in der ihr noch nie wart.'], en: ['Regulars’ invitation', 'Grab two friends and try a pub none of you has been to.'] },
  { de: ['Die Karte ist noch so leer', 'Zeit, ein paar weiße Flecken in gelbe Pins zu verwandeln.'], en: ['Your map looks empty', 'Time to turn some blank spots into yellow pins.'] },
];

/** Datum und Uhrzeit in Berlin sowie die ISO-Kalenderwoche */
function berlinNow() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hour12: false })
      .formatToParts(new Date()).map((p) => [p.type, p.value])
  );
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday) + 1; // 1 = Montag
  const date = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day));
  date.setUTCDate(date.getUTCDate() + 4 - day); // Donnerstag derselben Woche
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { day, hour: +parts.hour % 24, week, year: date.getUTCFullYear() };
}

/** Jahresrückblick: erst ab dem 1. Januar des Folgejahres, einmal pro Jahr (die Datenbank merkt sich das) */
async function recap() {
  const cal = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', year: 'numeric' }).format(new Date());
  if (cal < 2027) return { sent: 0, reason: 'zu früh' };
  const { data: count, error } = await db.rpc('recap_broadcast', { p_year: cal - 1 });
  if (error) throw error;
  return { year: cal - 1, created: count, ...(count ? await flush() : {}) };
}

async function weekend(force = false) {
  const now = berlinNow();
  // gerade Wochen; abwechselnd Freitag (Woche teilbar durch 4) und Samstag
  const wantDay = now.week % 4 === 0 ? 5 : 6;
  const due = now.week % 2 === 0 && now.day === wantDay && now.hour >= 18 && now.hour <= 22;
  if (!due && !force) return { sent: 0, reason: 'nicht fällig', now };
  const line = WEEKEND[Math.floor(Math.random() * WEEKEND.length)];
  const data = { de: { title: line.de[0], body: line.de[1] }, en: { title: line.en[0], body: line.en[1] } };
  const { data: count, error } = await db.rpc('weekend_broadcast', { p_period: `${now.year}-W${now.week}`, p_data: data });
  if (error) throw error;
  return { created: count, ...(count ? await flush() : {}) };
}

const TEXT: Record<string, Record<string, (d: Note['data']) => [string, string]>> = {
  de: {
    friend_request: (d) => ['Neue Freundschaftsanfrage', `@${d.username} möchte mit dir befreundet sein.`],
    friend_accepted: (d) => ['Anfrage angenommen', `@${d.username} und du seid jetzt befreundet.`],
    pub_approved: (d) => (d.edit_kind === 'neu' ? ['Kneipe freigegeben', `„${d.pub_name}“ ist jetzt für alle auf der Karte. Danke!`] : ['Vorschlag übernommen', `Dein Vorschlag zu „${d.pub_name}“ wurde übernommen.`]),
    pub_rejected: (d) => ['Vorschlag nicht übernommen', `Deinen Vorschlag „${d.pub_name}“ haben wir nicht übernommen.`],
    friend_checkin: (d) => [`@${d.username} ist eingecheckt`, `im ${d.pub_name}`],
    cheers: (d) => [`Prost von @${d.username} 🍻`, `auf deinen Check-in im ${d.pub_name}`],
    tag: (d) => [`@${d.username} hat dich verlinkt`, `Bist du gerade im ${d.pub_name}? Bestätige es in der App.`],
    recap: (d) => [`Dein Rückblick ${d.year} ist da 🍻`, 'Schau dir jetzt deinen Recap an.'],
    review: (d) => ['Neuer Vorschlag zum Prüfen', `${d.edit_kind === 'neu' ? 'Neue Kneipe' : d.edit_kind === 'geschlossen' ? 'Geschlossen gemeldet' : 'Änderung'}: ${d.pub_name} (von @${d.username})`],
    weekend: (d) => [d.de?.title ?? 'Tresenschicht', d.de?.body ?? ''],
  },
  en: {
    friend_request: (d) => ['New friend request', `@${d.username} wants to be your friend.`],
    friend_accepted: (d) => ['Request accepted', `You and @${d.username} are now friends.`],
    pub_approved: (d) => (d.edit_kind === 'neu' ? ['Pub approved', `“${d.pub_name}” is now on the map for everyone. Thanks!`] : ['Suggestion accepted', `Your suggestion for “${d.pub_name}” has been accepted.`]),
    pub_rejected: (d) => ['Suggestion not accepted', `We didn't accept your suggestion “${d.pub_name}”.`],
    friend_checkin: (d) => [`@${d.username} checked in`, `at ${d.pub_name}`],
    cheers: (d) => [`Cheers from @${d.username} 🍻`, `to your check-in at ${d.pub_name}`],
    tag: (d) => [`@${d.username} tagged you`, `Are you at ${d.pub_name}? Confirm it in the app.`],
    recap: (d) => [`Your ${d.year} recap is here 🍻`, 'Take a look at your recap now.'],
    review: (d) => ['New suggestion to review', `${d.pub_name} (by @${d.username})`],
    weekend: (d) => [d.en?.title ?? d.de?.title ?? 'Tresenschicht', d.en?.body ?? d.de?.body ?? ''],
  },
};

/** Wohin ein Tipp auf die Mitteilung führt (die App liest ?open=…) */
function target(n: Note) {
  if (n.kind === 'friend_request' || n.kind === 'friend_accepted' || n.kind === 'friend_checkin' || n.kind === 'cheers') return `${APP_URL}?open=user:${n.data.user_id}`;
  if (n.kind === 'review') return `${APP_URL}?open=review`;
  if (n.kind === 'weekend' || n.kind === 'tag') return APP_URL;
  if (n.kind === 'recap') return `${APP_URL}?open=recap`;
  if (n.data.pub_id) return `${APP_URL}?open=pub:${n.data.pub_id}`;
  return `${APP_URL}?open=notifications`;
}

async function flush() {
  // nur frische Mitteilungen; ältere hat die Person ohnehin in der Liste
  const since = new Date(Date.now() - 6 * 3600_000).toISOString();
  const { data: notes, error } = await db.from('notifications').select('id, user_id, kind, data').is('pushed_at', null).gte('created_at', since).order('created_at').limit(200);
  if (error) throw error;
  if (!notes?.length) return { sent: 0 };
  // sofort als verschickt markieren, damit parallele Aufrufe nichts doppelt senden
  const ids = notes.map((n) => n.id);
  await db.from('notifications').update({ pushed_at: new Date().toISOString() }).in('id', ids).is('pushed_at', null);
  const users = [...new Set(notes.map((n) => n.user_id))];
  const { data: subs } = await db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth, lang').in('user_id', users);
  const { data: unread } = await db.from('notifications').select('user_id').in('user_id', users).is('read_at', null);
  const badge = new Map<string, number>();
  for (const u of unread ?? []) badge.set(u.user_id, (badge.get(u.user_id) ?? 0) + 1);
  let sent = 0;
  const gone: string[] = [];
  await Promise.all(
    (notes as Note[]).flatMap((n) =>
      (subs ?? []).filter((s) => s.user_id === n.user_id).map(async (s) => {
        const [title, body] = (TEXT[s.lang] ?? TEXT.de)[n.kind]?.(n.data) ?? ['Tresenschicht', ''];
        const payload = JSON.stringify({ title, body, url: target(n), tag: `${n.kind}-${n.data.user_id ?? n.data.edit_id ?? n.id}`, badge: badge.get(n.user_id) ?? 1 });
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 24 * 3600 });
          sent++;
        } catch (err) {
          const code = (err as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) gone.push(s.id); // Gerät abgemeldet: Eintrag löschen
          else console.error('push', code, (err as Error).message);
        }
      })
    )
  );
  if (gone.length) await db.from('push_subscriptions').delete().in('id', gone);
  return { sent, removed: gone.length };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Nur POST' }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === 'key') return json({ publicKey: VAPID.publicKey });
    if (body.action === 'flush') return json(await flush());
    if (body.action === 'weekend') return json(await weekend());
    if (body.action === 'recap') return json(await recap());
    return json({ error: 'Unbekannte Aktion' }, 400);
  } catch (err) {
    console.error(err);
    return json({ error: (err as Error).message ?? 'Fehler' }, 500);
  }
});
