// Geocoding behind a provider interface. Default provider: OpenStreetMap Nominatim, used within its usage policy
// (identifying User-Agent, ≤1 request/second, results cached). Self-host or switch provider via env without touching product code.
import { db, nowIso, type Db } from './db.ts';
import { HttpError } from './auth.ts';
import { cleanPlace, findLocality, haversineKm, HYD, LOCALITIES, type Place } from './geo.ts';

export interface Candidate extends Place { approximate: boolean }
interface Provider { name: string; search(q: string): Promise<Candidate[]> }

let last = 0;
const nominatim: Provider = {
  name: 'nominatim',
  async search(q) {
    const wait = last + 1100 - Date.now(); // ponytail: per-process 1 req/s throttle; a shared queue would be needed across many instances
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const base = (process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
    const url = `${base}/search?format=jsonv2&limit=5&countrycodes=in&bounded=1&viewbox=${HYD.west},${HYD.north},${HYD.east},${HYD.south}&q=${encodeURIComponent(q + ', Hyderabad')}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'KaamSakshi-prototype/0.2 (+https://github.com/Kanneboinashivakumar/KaamSakshi)', 'Accept-Language': 'en' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new HttpError(503, 'geocode_failed');
    const rows = (await res.json()) as { lat: string; lon: string; display_name: string; name?: string }[];
    return rows.flatMap((r) => {
      const p = cleanPlace({ name: r.name || r.display_name.split(',')[0], lat: Number(r.lat), lng: Number(r.lon), display: r.display_name, source: 'OpenStreetMap/Nominatim' });
      return p ? [{ ...p, approximate: false }] : [];
    });
  },
};
const provider = (): Provider | null => (process.env.GEOCODER === 'off' ? null : nominatim);

/** Distinct candidates (≥1 km apart). More than one ⇒ the UI must ask the user to choose. */
function dedupe(c: Candidate[]) {
  const out: Candidate[] = [];
  for (const x of c) if (!out.some((y) => haversineKm(x, y) < 1)) out.push(x);
  return out;
}

export async function geocode(raw: string, d: Db = db()): Promise<{ candidates: Candidate[]; ambiguous: boolean; provider: string }> {
  const q = raw.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (q.length < 3) throw new HttpError(400, 'query_too_short');
  const key = q.toLowerCase();
  const known = findLocality(q);
  // 1) Exactly a known locality name → the pre-resolved OSM centroid (no network).
  if (known && [known.name.toLowerCase(), known.te, known.hi].includes(key)) {
    return { candidates: [{ name: known.name, lat: known.lat, lng: known.lng, display: known.display, source: 'OpenStreetMap/Nominatim (cached)', approximate: true }], ambiguous: false, provider: 'cache' };
  }
  // 2) Cached provider answer.
  const [hit] = await d.select<{ id: string; results: Candidate[] }>('ks_geocache', { id: key }).catch(() => []);
  let found: Candidate[] | null = hit?.results ?? null;
  let used = 'cache';
  // 3) Live provider.
  if (!found) {
    const p = provider();
    if (p) {
      try { found = await p.search(q); used = p.name; await d.insert('ks_geocache', { id: key, results: found, created_at: nowIso() }).catch(() => {}); }
      catch { found = null; }
    }
  }
  const out = dedupe([...(found ?? []), ...(known ? [{ name: known.name, lat: known.lat, lng: known.lng, display: `${known.name} (locality centre)`, source: 'OpenStreetMap/Nominatim (cached)', approximate: true }] : [])]);
  if (!out.length) {
    if (found === null) throw new HttpError(503, 'geocode_failed'); // provider down and nothing known → caller offers manual locality list
    return { candidates: [], ambiguous: false, provider: used };
  }
  return { candidates: out.slice(0, 5), ambiguous: out.length > 1, provider: used };
}

export const manualLocalities = () => LOCALITIES.map(({ name, te, hi, lat, lng, display }) => ({ name, te, hi, lat, lng, display, source: 'OpenStreetMap/Nominatim (cached)', approximate: true }));
