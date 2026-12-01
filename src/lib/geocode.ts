import { LANG } from './i18n';
import { distanceM, type LatLon } from './geo';

// Adresssuche über OpenStreetMap mit Photon (photon.komoot.io): für Vorschläge beim Tippen gedacht.
// Nominatim verbietet genau das (Autovervollständigung), deshalb nicht Nominatim.
// Gesendet werden nur der eingetippte Text und der ungefähre Kartenausschnitt, nichts über die Person.

const PHOTON = 'https://photon.komoot.io';
const TIMEOUT_MS = 8000;
/** Deutschland, Nachbarländer, Italien, Spanien */
const BBOX = '-10,35,25,58';

export interface Place {
  street: string;
  housenumber: string;
  postcode: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
}

/** „Hafenstraße 12“ */
export const streetLine = (p: Pick<Place, 'street' | 'housenumber'>) => [p.street, p.housenumber].filter(Boolean).join(' ');
/** „Hafenstraße 12, 20359 Hamburg“ */
export const placeLabel = (p: Place) => [streetLine(p), [p.postcode, p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');

type Feature = { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> };

function toPlace(f: Feature): Place | null {
  const p = f.properties;
  const street = p.street ?? (p.osm_key === 'highway' ? p.name : undefined);
  if (!street) return null;
  return {
    street,
    housenumber: p.housenumber ?? '',
    postcode: p.postcode ?? '',
    city: p.city ?? p.town ?? p.village ?? p.district ?? p.county ?? '',
    country: p.countrycode ?? '',
    lat: f.geometry.coordinates[1],
    lon: f.geometry.coordinates[0],
  };
}

async function get(path: string, signal?: AbortSignal): Promise<Feature[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  signal?.addEventListener('abort', () => ctrl.abort(), { once: true });
  try {
    const r = await fetch(`${PHOTON}${path}`, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`Adresssuche: ${r.status}`);
    return ((await r.json()) as { features?: Feature[] }).features ?? [];
  } finally {
    clearTimeout(timer);
  }
}

const memo = new Map<string, Place[]>();

/** Adressen zu einem Suchtext, die nächsten zu `near` zuerst. Doppelte (gleiche Straße, Nummer, Ort) fallen weg. */
export async function searchAddress(q: string, near?: LatLon, signal?: AbortSignal): Promise<Place[]> {
  const text = q.trim();
  if (text.length < 3) return [];
  const key = `${text.toLowerCase()}|${near ? `${near.lat.toFixed(2)},${near.lon.toFixed(2)}` : ''}`;
  const hit = memo.get(key);
  if (hit) return hit;
  const lang = LANG === 'en' ? 'en' : 'de';
  const bias = near ? `&lat=${near.lat.toFixed(4)}&lon=${near.lon.toFixed(4)}` : '';
  const feats = await get(`/api/?q=${encodeURIComponent(text)}&lang=${lang}&limit=8&layer=house&layer=street&bbox=${BBOX}${bias}`, signal);
  const seen = new Set<string>();
  const list = feats
    .map(toPlace)
    .filter((p): p is Place => !!p)
    .filter((p) => {
      const k = `${norm(p.street)}|${p.housenumber}|${norm(p.city)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 6);
  memo.set(key, list);
  return list;
}

/** Adresse an einem Punkt (nächstes Haus oder nächste Straße), null wenn nichts in der Nähe */
export async function reverseAddress(pos: LatLon, signal?: AbortSignal): Promise<Place | null> {
  const lang = LANG === 'en' ? 'en' : 'de';
  const feats = await get(`/reverse?lat=${pos.lat.toFixed(6)}&lon=${pos.lon.toFixed(6)}&lang=${lang}&limit=5&radius=0.1`, signal);
  const places = feats.map(toPlace).filter((p): p is Place => !!p);
  // ein Haus mit Nummer schlägt die bloße Straße
  return places.find((p) => p.housenumber) ?? places[0] ?? null;
}

/** Für den Vergleich: klein, ß → ss, „Str.“ → „strasse“, ohne Satzzeichen und Leerzeichen */
export function norm(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/\bstr\b\.?|str\.(?=\s|$)/g, 'strasse')
    .replace(/strasse\b/g, 'strasse')
    .replace(/[^a-z0-9]/g, '')
    .replace(/str$/, 'strasse');
}

/** Passen eingetippte Straße und Ort zu einer Adresse aus OpenStreetMap? Hausnummer nur, wenn beide eine haben. */
export function sameAddress(street: string, city: string, p: Place) {
  const m = /^(.*?)[\s,]*(\d+\s*[a-zA-Z]?(?:\s*[-/]\s*\d+\s*[a-zA-Z]?)?)$/.exec(street.trim());
  const typedStreet = m ? m[1] : street;
  const typedNumber = m ? m[2] : '';
  if (!typedStreet.trim() || norm(typedStreet) !== norm(p.street)) return false;
  if (typedNumber && p.housenumber && norm(typedNumber) !== norm(p.housenumber)) return false;
  if (city.trim() && p.city && norm(city) !== norm(p.city)) return false;
  return true;
}

export const metersBetween = (a: LatLon, b: LatLon) => Math.round(distanceM(a, b));
