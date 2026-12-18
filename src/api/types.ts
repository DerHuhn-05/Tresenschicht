import type { LatLon } from '../lib/geo';

export type PubType = 'kneipe' | 'bar' | 'biergarten';
export type PubStatus = 'aktiv' | 'geschlossen' | 'zu_pruefen';

/** Ausstattung aus OpenStreetMap, für die Suchfilter */
export type PubFeature = 'outdoor' | 'darts' | 'cards' | 'wheelchair' | 'smoking';
/** Kategorien der Suche; Raucherkneipe ist eine Kneipe oder Bar, in der drinnen geraucht werden darf */
export type PubCategory = 'kneipe' | 'raucherkneipe' | 'bar' | 'biergarten';
export interface PubSearch {
  features?: PubFeature[];
  category?: PubCategory | null;
  /** ohne Suchtext: die nächsten Treffer um diesen Punkt */
  near?: LatLon;
}

export interface Pub {
  id: string;
  name: string;
  type: PubType;
  lat: number;
  lon: number;
  address: string;
  city: string;
  country: string;
  status: PubStatus;
  source: 'osm' | 'nutzer';
  openingHours?: string;
  features?: Partial<Record<PubFeature, boolean>>;
}

export interface NearbyPub extends Pub {
  distance: number;
}

export interface User {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  city: string;
  email: string;
  avatarUrl?: string;
  isAdmin?: boolean;
}

export type Friendship = 'self' | 'none' | 'requested_by_me' | 'requested_by_them' | 'friends' | 'blocked';

/** F3: Ohne Freundschaft sind nur Benutzername und Profilbild sichtbar. */
/** Eine Zeile der Rangliste (du und deine Freunde) */
export interface RankEntry {
  user: PublicProfile;
  pubs: number;
  cities: number;
  countries: number;
  checkins: number;
}

export interface PublicProfile {
  id: string;
  username: string;
  avatarUrl?: string;
  friendship: Friendship;
  firstName?: string;
  lastName?: string;
  city?: string;
}

export interface CheckInDetails {
  note?: string;
  bartender?: string;
  drink?: string;
  photoUrl?: string;
  photoAlt?: string;
}

export interface CheckIn {
  id: string;
  userId: string;
  pub: Pub;
  at: string;
  accuracy: number;
  details?: CheckInDetails;
}

export interface CollectionEntry {
  pub: Pub;
  visits: number;
  firstAt: string;
  lastAt: string;
}

export interface FeedItem {
  checkin: CheckIn;
  user: Pick<PublicProfile, 'id' | 'username' | 'avatarUrl'>;
  /** du hast schon „Prost“ gesagt */
  cheered: boolean;
}

export interface FriendRequest {
  user: Pick<PublicProfile, 'id' | 'username' | 'avatarUrl'>;
  at: string;
}

export type CheckInRefusal = 'lock' | 'same_pub' | 'accuracy' | 'country' | 'too_far' | 'not_logged_in';

export type CheckInResult =
  | { ok: true; checkin: CheckIn; lockedUntil: string }
  | { ok: false; reason: CheckInRefusal; retryAt?: string };

export interface NearbyResult {
  inArea: boolean;
  pubs: NearbyPub[];
}

export interface SignUpData {
  email: string;
  password: string;
  username: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  city: string;
  avatar?: Blob;
}

export interface NewPubProposal {
  name: string;
  type: PubType;
  lat: number;
  lon: number;
  address: string;
  city: string;
  photo?: Blob;
  /** Adresse mit OpenStreetMap abgeglichen (Vorschlag gewählt oder passt zum Pin) */
  addressVerified?: boolean;
  /** Vor Ort: gleich einchecken (gleiche Regeln wie beim normalen Check-in) */
  checkIn?: { pos: LatLon; accuracy: number };
}

/** Rückmeldung zu einem eigenen Vorschlag, der inzwischen geprüft wurde */
export type NotificationKind = 'friend_request' | 'friend_accepted' | 'pub_approved' | 'pub_rejected' | 'friend_checkin' | 'review' | 'weekend' | 'cheers' | 'tag' | 'recap';
/** Mitteilung in der App (dieselben Ereignisse kommen als Push) */
export interface AppNotification {
  id: string;
  kind: NotificationKind;
  data: {
    user_id?: string; username?: string; pub_id?: string | null; pub_name?: string; checkin_id?: string; edit_id?: string; edit_kind?: string; year?: number;
    /** Wochenend-Spruch in beiden Sprachen */
    de?: { title: string; body: string }; en?: { title: string; body: string };
  };
  at: string;
  read: boolean;
}
/** Welche Mitteilungen jemand bekommen möchte (pub_approved gilt auch für abgelehnte Vorschläge) */
export type NotifyPrefKey = 'friend_request' | 'friend_accepted' | 'pub_approved' | 'friend_checkin' | 'weekend' | 'review' | 'cheers' | 'tag' | 'recap';
export type NotifyPrefs = Record<NotifyPrefKey, boolean>;
export const NOTIFY_DEFAULTS: NotifyPrefs = { friend_request: true, friend_accepted: true, pub_approved: true, friend_checkin: true, weekend: true, review: true, cheers: true, tag: true, recap: true };

/** Offene Verlinkung: jemand hat mich in einer Kneipe verlinkt und ich soll bestätigen, dass ich dort bin */
export interface PendingTag { id: string; username: string; pubId: string; pubName: string; expiresAt: string }

export const FEED_PAGE = 30;

/** Allgemeine Top 5 einer Kneipe (alle Nutzer); Fremde nur mit Benutzername und Bild */
export interface PubTopEntry {
  user: PublicProfile;
  visits: number;
  isFriend: boolean;
  isSelf: boolean;
}

export interface FriendAtPub {
  user: PublicProfile;
  visits: number;
  lastAt: string;
}

export interface ReviewNews {
  id: string;
  kind: PubEdit['kind'];
  name: string;
  accepted: boolean;
}

/** Vorschlag auf der Prüfseite aus der E-Mail */
export interface ReviewLinkEdit {
  id: string;
  kind: PubEdit['kind'];
  status: PubEdit['status'];
  name: string;
  username: string;
  at: string;
  lat?: number;
  lon?: number;
  photoUrl?: string | null;
  rows: [string, string][];
}

export interface PubEdit {
  id: string;
  kind: 'neu' | 'aenderung' | 'geschlossen';
  pub?: Pub;
  proposal: Partial<Pub> & { photoUrl?: string; addressVerified?: boolean; /** Werte vor der Änderung */ vorher?: { name?: string; openingHours?: string } };
  username: string;
  at: string;
  status: 'offen' | 'angenommen' | 'abgelehnt';
  /** wer entschieden hat (nur bei erledigten) */
  reviewer?: string;
}

/** Admin-Bereich: Anfragen filtern und seitenweise laden */
export interface AdminEditQuery {
  status: 'offen' | 'erledigt';
  kind?: PubEdit['kind'] | null;
  /** Zeitpunkt des letzten geladenen Eintrags (nächste Seite) */
  before?: string;
}
export interface AdminCounts {
  offen: number;
  neu: number;
  aenderung: number;
  geschlossen: number;
  erledigt: number;
  reports: number;
}
export const ADMIN_PAGE = 30;

/** Nutzerverwaltung (nur Admins) */
export interface AdminUser {
  id: string;
  username: string;
  name: string;
  city: string;
  avatarUrl?: string;
  createdAt: string;
  isAdmin: boolean;
  banned: boolean;
  checkins: number;
}

/** Ein Zählfeld der Karte: Anzahl Kneipen, mittlere Lage; bei genau einer Kneipe die Kneipe selbst. */
export interface PubCell {
  count: number;
  lat: number;
  lon: number;
  pub?: Pub | null;
}

/** Inhalt einer Kartenkachel: unter Zoom 13 Zählfelder, ab Zoom 13 alle Kneipen. */
export interface PubTile {
  cells?: PubCell[];
  pubs?: Pub[];
}

/** Gemeldeter Beitrag in der Prüfliste */
export interface ReportItem {
  id: string;
  reason: string;
  at: string;
  checkinId: string;
  reporter: string;
  author: string;
  pubName: string;
  note?: string;
  bartender?: string;
  drink?: string;
  photoUrl?: string;
  photoPath?: string;
}

/** Ein Kreis je Land beim weiten Herauszoomen */
export interface CountryTotal {
  code: string;
  name: string;
  count: number;
  lat: number;
  lon: number;
}

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface Api {
  readonly mode: 'demo' | 'supabase';

  // Konto (A)
  currentUser(): Promise<User | null>;
  signUp(data: SignUpData): Promise<{ needsConfirmation: boolean }>;
  signIn(email: string, password: string): Promise<User>;
  signOut(): Promise<void>;
  resetPassword(email: string): Promise<void>;
  /** E-Mail mit dem Code aus der Mail bestätigen; bleibt in der App statt im Browser. */
  verifyEmailCode(email: string, code: string): Promise<User>;
  resendEmailCode(email: string): Promise<void>;
  resetPasswordWithCode(email: string, code: string, password: string): Promise<User>;
  /** Neues Passwort setzen, wenn man über den Link aus der Mail angemeldet ist */
  setNewPassword(password: string): Promise<User>;
  deleteAccount(): Promise<void>;
  isUsernameFree(username: string): Promise<boolean>;
  updateProfile(patch: Partial<Pick<User, 'firstName' | 'lastName' | 'city' | 'username'>> & { avatar?: Blob }): Promise<User>;

  // Kneipen (B, D)
  pubsInBounds(b: Bounds): Promise<Pub[]>;
  pubTile(z: number, x: number, y: number): Promise<PubTile>;
  countryTotals(): Promise<CountryTotal[]>;
  nearestPubs(pos: LatLon, limit?: number): Promise<NearbyPub[]>;
  nearbyPubs(pos: LatLon, accuracy: number): Promise<NearbyResult>;
  searchPubs(query: string, opts?: PubSearch): Promise<Pub[]>;
  bookmarks(): Promise<Pub[]>;
  setBookmark(pubId: string, on: boolean): Promise<void>;
  getPub(id: string): Promise<Pub | null>;
  /** Legt die Kneipe zur Prüfung an. Mit `checkIn` zählt sie sofort als Besuch; Ergebnis des Check-ins oder null. */
  proposePub(p: NewPubProposal): Promise<CheckInResult | null>;
  proposeEdit(pubId: string, patch: Partial<Pick<Pub, 'name' | 'openingHours'>>): Promise<void>;
  reportClosed(pubId: string): Promise<void>;
  reviewQueue(): Promise<PubEdit[]>;
  /** Geprüfte eigene Vorschläge, die noch nicht gemeldet wurden; danach als gesehen markiert */
  reviewNews(): Promise<ReviewNews[]>;
  /** Prüfseite aus der E-Mail (ohne Login, der Link enthält eine Signatur) */
  reviewByLink(id: string, token: string): Promise<ReviewLinkEdit>;
  decideByLink(id: string, token: string, accept: boolean): Promise<void>;
  review(id: string, accept: boolean): Promise<void>;

  // Check-in (C)
  lastCheckIn(): Promise<CheckIn | null>;
  checkIn(pubId: string, pos: LatLon, accuracy: number): Promise<CheckInResult>;
  /** Freunde zu meinem Check-in verlinken (Gruppen-Check-in); Anzahl der Verlinkungen */
  tagFriends(checkinId: string, userIds: string[]): Promise<number>;
  pendingTags(): Promise<PendingTag[]>;
  confirmTag(id: string): Promise<boolean>;
  declineTag(id: string): Promise<void>;
  undoCheckIn(id: string): Promise<void>;
  saveDetails(checkinId: string, details: Omit<CheckInDetails, 'photoUrl'>, photo?: Blob | null): Promise<CheckIn>;
  deleteCheckIn(id: string): Promise<void>;

  // Sammlung (E)
  collection(userId?: string): Promise<CollectionEntry[]>;
  checkIns(userId?: string, pubId?: string): Promise<CheckIn[]>;

  // Freunde (F)
  searchUsers(query: string): Promise<PublicProfile[]>;
  profile(userId: string): Promise<PublicProfile | null>;
  sendFriendRequest(userId: string): Promise<void>;
  respondFriendRequest(userId: string, accept: boolean): Promise<void>;
  removeFriend(userId: string): Promise<void>;
  friendRequests(): Promise<FriendRequest[]>;

  // Mitteilungen
  notifications(): Promise<AppNotification[]>;
  markNotificationsRead(): Promise<void>;
  notifyPrefs(): Promise<NotifyPrefs>;
  setNotifyPrefs(prefs: NotifyPrefs): Promise<void>;
  /** öffentlicher Schlüssel für Web Push; null im Demo-Modus */
  pushKey(): Promise<string | null>;
  savePushSubscription(sub: PushSubscriptionJSON, lang: string): Promise<void>;
  removePushSubscription(endpoint: string): Promise<void>;
  /** anstehende Push-Mitteilungen verschicken lassen (läuft im Hintergrund) */
  flushPush(): void;
  /** Ladezeiten dieser Sitzung anonym speichern (lib/perf.ts) */
  reportPerf(data: unknown): void;
  friends(): Promise<PublicProfile[]>;
  /** du und deine Freunde mit Kneipen, Städten, Ländern, Check-ins */
  leaderboard(): Promise<RankEntry[]>;
  /** Freunde, die schon in dieser Kneipe eingecheckt haben (meiste Check-ins zuerst) */
  friendsAtPub(pubId: string): Promise<FriendAtPub[]>;
  /** die 5 Nutzer mit den meisten Check-ins in dieser Kneipe, Freunde markiert */
  pubTop(pubId: string): Promise<PubTopEntry[]>;
  /** Check-ins von Freunden, neueste zuerst, FEED_PAGE je Seite; `before` = Zeitpunkt des letzten geladenen Eintrags */
  feed(before?: string): Promise<FeedItem[]>;
  /** „Prost“ auf den Check-in eines Freundes, einmal je Check-in; der Besitzer bekommt eine Mitteilung */
  sendCheers(checkinId: string): Promise<void>;
  reportContent(checkinId: string, reason: string): Promise<void>;
  blockUser(userId: string): Promise<void>;
  unblockUser(userId: string): Promise<void>;
  blockedUsers(): Promise<PublicProfile[]>;
  reportQueue(): Promise<ReportItem[]>;
  /** Admin: alle Anfragen zu Kneipen (Server lässt nur Admins fremde sehen) */
  adminEdits(q: AdminEditQuery): Promise<PubEdit[]>;
  adminCounts(): Promise<AdminCounts>;
  /** nur Admins: Kneipe direkt ändern oder samt Check-ins löschen */
  adminUpdatePub(id: string, p: Pick<Pub, 'name' | 'type' | 'address' | 'city' | 'status'> & { openingHours: string }): Promise<void>;
  adminDeletePub(id: string): Promise<void>;
  /** nur Admins: Nutzer suchen, sperren/entsperren, löschen */
  adminUsers(q: { query?: string; before?: string }): Promise<AdminUser[]>;
  adminSetBan(id: string, ban: boolean): Promise<void>;
  adminDeleteUser(id: string): Promise<void>;
  /** nur Admins: erledigte Anfragen und Meldungen löschen; liefert die Anzahl */
  adminClearHistory(): Promise<number>;
  /** eigener noch offener Vorschlag zu dieser Kneipe (der neueste ersetzt jeweils den alten) */
  myOpenEdit(pubId: string, kind: 'aenderung' | 'geschlossen'): Promise<PubEdit['proposal'] | null>;
  /** erledigte Vorschläge nach 90 Tagen löschen */
  purgeOldEdits(): Promise<void>;
  resolveReport(item: ReportItem, removeContent: boolean): Promise<void>;
}
