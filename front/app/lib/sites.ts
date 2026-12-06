import opening_hours from "opening_hours";
import { Site } from "../types/sites";
import { TripPlan } from "../types/trip-plan";

export const API = 'https://api-t3.verycurious.xyz/api/v1';

export type MapSite = Pick<Site, 'id' | 'name' | 'type' | 'lat' | 'lng' | 'city' | 'department' | 'region' | 'visitors' | 'image' | 'hours' | 'labels' | 'access'>;
export type PlaceKind = 'city' | 'department' | 'region';
export type Place = { kind: PlaceKind; name: string; count: number };
export type Bounds = [[number, number], [number, number]];

// Throws the API's own message ("Invalid location", …) when there is one.
async function getJSON<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.message || `Request failed (${r.status})`);
  return body;
}

export async function fetchSites(): Promise<MapSite[]> {
  const { sites } = await getJSON<{ sites: any[][] }>(`${API}/sites`);
  return sites.map(([id, name, type, lat, lng, city, department, region, visitors, image, hours, labels, access]) =>
    ({ id, name, type, lat, lng, city, department, region, visitors, image: image ?? '', hours: hours ?? '', labels, access }));
}

export const fetchSite = (id: number) => getJSON<Site>(`${API}/sites/${id}`);

// One definition for reading a site and prefetching it, so both share the cache entry.
export const siteQuery = (id: number) => ({ queryKey: ['site', id], queryFn: () => fetchSite(id), staleTime: 60 * 60 * 1000 });

export async function fetchLocations(q: string): Promise<string[]> {
  const { locations } = await getJSON<{ locations: string[] | null }>(`${API}/locations?q=${encodeURIComponent(q)}`);
  return locations ?? [];
}

export const planTrip = (params: { location: string; days: number; types: string }) =>
  getJSON<TripPlan>(`${API}/tsp`, { method: 'POST', body: JSON.stringify(params) });

export async function fetchRoute(profile: string, stops: { lat: number; lng: number }[]) {
  const coordinates = stops.map(p => `${p.lng},${p.lat}`).join(';');
  const r = await getJSON<{ routes: { geometry: GeoJSON.LineString }[] }>(
    `https://api.mapbox.com/directions/v5/mapbox/${profile}/${coordinates}?geometries=geojson&access_token=${process.env.MAPBOX_ACCESS_TOKEN}`);
  return r.routes[0]?.geometry ?? null;
}

export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function placesOf(sites: MapSite[]): Place[] {
  const counts: Record<string, Place> = {};
  for (const s of sites) {
    for (const kind of ['city', 'department', 'region'] as PlaceKind[]) {
      const name = s[kind];
      if (!name) continue;
      const key = `${kind}:${name}`;
      (counts[key] ??= { kind, name, count: 0 }).count++;
    }
  }
  return Object.values(counts);
}

// Best matches first: names starting with the query, then the places with the most sites.
export function rank<T>(items: T[], query: string, name: (t: T) => string, weight: (t: T) => number, limit: number): T[] {
  const q = fold(query.trim());
  if (!q) return [];
  return items
    .map(t => ({ t, n: fold(name(t)) }))
    .filter(x => x.n.includes(q))
    .sort((a, b) => Number(b.n.startsWith(q)) - Number(a.n.startsWith(q)) || weight(b.t) - weight(a.t))
    .slice(0, limit)
    .map(x => x.t);
}

export function inPlace(s: MapSite, p: Place) {
  return s[p.kind] === p.name;
}

export function boundsOf(sites: { lat: number; lng: number }[]): Bounds {
  const lngs = sites.map(p => p.lng), lats = sites.map(p => p.lat);
  return [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]];
}

export function inBounds(s: MapSite, b: Bounds) {
  return s.lng >= b[0][0] && s.lng <= b[1][0] && s.lat >= b[0][1] && s.lat <= b[1][1];
}

export function formatVisitors(n: number) {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

export function hostname(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

// Commons photos resize on request; other sources serve their only size.
export function photo(url: string, width: number) {
  return url.replace(/^http:/, 'https:').replace(/\?width=\d+$/, `?width=${width}`);
}

export function googleMaps(site: { name: string; city: string }) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${site.name}, ${site.city}`)}`;
}

export function isResizable(url: string) {
  return /\?width=\d+$/.test(url);
}

export const LABELS: Record<string, string> = {
  'unesco': 'UNESCO World Heritage',
  'musee-de-france': 'Musée de France',
  'monument-historique': 'Historic monument',
  'monument-national': 'National monument',
  'jardin-remarquable': 'Remarkable garden',
  'maison-des-illustres': 'Maison des illustres',
  'architecture-contemporaine': 'Remarkable contemporary architecture',
};

export const ACCESS: Record<string, string> = {
  'wheelchair': 'Step-free entrance',
  'toilets': 'Accessible toilets',
  'parking': 'Disabled parking',
  'hearing': 'Hearing loop',
  'audio-description': 'Audio description',
};

const parsed = new Map<string, opening_hours | null>();

// shortcut: uses the visitor's clock, so "open now" is off for visitors outside France's time zone.
export function hoursOf(s: Pick<Site, 'hours' | 'lat' | 'lng'>): opening_hours | null {
  if (!s.hours) return null;
  if (!parsed.has(s.hours)) {
    try {
      parsed.set(s.hours, new opening_hours(s.hours, { lat: String(s.lat), lon: String(s.lng), address: { country_code: 'fr', state: '' } }));
    } catch {
      parsed.set(s.hours, null); // not valid opening_hours syntax: treat as unknown
    }
  }
  return parsed.get(s.hours) ?? null;
}

export const isOpen = (s: MapSite, at = new Date()) => hoursOf(s)?.getState(at) ?? false;

const time = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const day = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short' });

// "Open now · closes 18:00", "Closed · opens Tue 10:00", or null when the hours are unknown.
export function openStatus(s: Pick<Site, 'hours' | 'lat' | 'lng'>, at = new Date()): { open: boolean; text: string } | null {
  const oh = hoursOf(s);
  if (!oh) return null;
  const open = oh.getState(at);
  const next = oh.getNextChange(at);
  const when = !next ? '' : next.toDateString() === at.toDateString() ? time(next) : `${day(next)} ${time(next)}`;
  return { open, text: open ? `Open now${when && ` · closes ${when}`}` : `Closed${when && ` · opens ${when}`}` };
}

export const distance = (km: number) => km < 0.05 ? 'under 50 m' : km < 1 ? `${Math.round(km * 1000 / 10) * 10} m` : `${km.toFixed(1)} km`;

export function dateRange(start: string, end: string) {
  const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const a = new Date(start), b = new Date(end);
  return a.toDateString() === b.toDateString() ? `${fmt(a)}, ${time(a)}` : `${fmt(a)} – ${fmt(b)}`;
}

// The next seven days, today first: "10:00–12:30, 14:00–18:00" or "Closed".
export function weekHours(s: Pick<Site, 'hours' | 'lat' | 'lng'>, from = new Date()) {
  const oh = hoursOf(s);
  if (!oh) return [];
  return Array.from({ length: 7 }, (_, i) => {
    const start = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    const spans = oh.getOpenIntervals(start, end).map(([a, b]) => `${time(a)}–${b >= end ? '24:00' : time(b)}`);
    return { day: i === 0 ? 'Today' : day(start), today: i === 0, text: spans.join(', ') || 'Closed' };
  });
}
