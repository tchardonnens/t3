import { Site } from "../types/sites";

export const API = 'https://api-t3.verycurious.xyz/api/v1';

export type MapSite = Pick<Site, 'id' | 'name' | 'type' | 'lat' | 'lng' | 'city' | 'department' | 'region' | 'visitors' | 'image'>;
export type PlaceKind = 'city' | 'department' | 'region';
export type Place = { kind: PlaceKind; name: string; count: number };
export type Bounds = [[number, number], [number, number]];

export async function fetchSites(): Promise<MapSite[]> {
  const r = await fetch(`${API}/sites`);
  const { sites } = await r.json();
  return sites.map(([id, name, type, lat, lng, city, department, region, visitors, image]: any[]) =>
    ({ id, name, type, lat, lng, city, department, region, visitors, image: image ?? '' }));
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
