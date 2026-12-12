// Pure geo helpers (client + server). Coordinates are always {lat, lng} — never [lng, lat] arrays — to avoid swaps.
import LOC from './localities.json' with { type: 'json' };

export interface Place { name: string; lat: number; lng: number; display?: string; source?: string }
export interface Locality extends Place { te: string; hi: string; osm: string }

export const LOCALITIES: Locality[] = LOC.localities;
export const GEO_SOURCE = LOC.source;

/** Greater Hyderabad bounding box. Geocoder results outside it are rejected (no silent other-city matches). */
export const HYD = { south: 17.2, north: 17.65, west: 78.2, east: 78.75 };

export function validCoords(lat: unknown, lng: unknown): boolean {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}
export const inHyderabad = (lat: number, lng: number) => lat >= HYD.south && lat <= HYD.north && lng >= HYD.west && lng <= HYD.east;

/** Validates an untrusted place object; rejects swapped/out-of-range/outside-Hyderabad coordinates. */
export function cleanPlace(p: unknown): Place | null {
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name.trim().slice(0, 120) : '';
  if (!name || !validCoords(o.lat, o.lng)) return null;
  const lat = o.lat as number, lng = o.lng as number;
  if (!inHyderabad(lat, lng)) return null; // also catches lat/lng swaps (78.x is not a valid Hyderabad latitude)
  return { name, lat: round5(lat), lng: round5(lng), display: typeof o.display === 'string' ? o.display.slice(0, 200) : undefined, source: typeof o.source === 'string' ? o.source.slice(0, 60) : undefined };
}
const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Public distance label: rounded to 0.5 km, never below 1 km, so it can't be used to triangulate a home. */
export const approxKm = (km: number) => Math.max(1, Math.round(km * 2) / 2);

/** Match a typed/spoken locality against the resolved list (English, Telugu or Hindi name). */
export function findLocality(text: string): Locality | null {
  const t = text.toLowerCase();
  let best: Locality | null = null;
  for (const l of LOCALITIES) {
    const names = [l.name.toLowerCase(), l.te, l.hi, l.name.toLowerCase().replace(/\s+/g, '')];
    if (names.some((n) => n && t.includes(n)) && (!best || l.name.length > best.name.length)) best = l; // longest wins: "KPHB Colony" over "Kukatpally"
  }
  return best;
}

export const localityLabel = (l: Pick<Locality, 'name'> & Partial<Locality>, lang: 'te' | 'hi' | 'en') => (lang === 'te' ? l.te : lang === 'hi' ? l.hi : null) || l.name;

/** External directions deep link to confirmed coordinates (opens Google Maps app/web; works without an API key). */
export const directionsUrl = (p: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
export const osmUrl = (p: { lat: number; lng: number }, zoom = 15) => `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=${zoom}/${p.lat}/${p.lng}`;

// ---- Web-Mercator tile math for the lightweight map component ----
export function project(lat: number, lng: number, zoom: number) {
  const n = 256 * 2 ** zoom;
  const x = ((lng + 180) / 360) * n;
  const s = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
  return { x, y };
}
/** Highest zoom (≤15) at which all points fit in the given pixel box. */
export function fitZoom(points: { lat: number; lng: number }[], w: number, h: number, max = 15) {
  for (let z = max; z >= 9; z--) {
    const ps = points.map((p) => project(p.lat, p.lng, z));
    const dx = Math.max(...ps.map((p) => p.x)) - Math.min(...ps.map((p) => p.x));
    const dy = Math.max(...ps.map((p) => p.y)) - Math.min(...ps.map((p) => p.y));
    if (dx <= w * 0.75 && dy <= h * 0.7) return z;
  }
  return 9;
}

/**
 * Closest known Hyderabad areas to a device position (computed on the device — coordinates are never sent anywhere).
 * Returns [] outside Greater Hyderabad or when nothing is within `maxKm`, so we never suggest a misleading area.
 * Only the area centroid is ever saved, never the device's exact position.
 */
export function nearestLocalities(lat: number, lng: number, maxKm = 6, limit = 3): { loc: Locality; km: number }[] {
  if (!validCoords(lat, lng) || !inHyderabad(lat, lng)) return [];
  return LOCALITIES.map((loc) => ({ loc, km: haversineKm({ lat, lng }, loc) }))
    .filter((x) => x.km <= maxKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, limit);
}
