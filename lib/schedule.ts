// Deterministic visit schedule from mutually confirmed terms (no AI, no guessing). Shared by both roles.
import type { Terms } from './market.ts';

export interface Visit { date: string; start: string; end: string; connectionId: string; name: string; service: string }
const ymdLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Next visits on/after `from` (local date), up to `limit`, within `horizonDays`. Temporary terms run for 14 days unless days are listed. */
export function upcomingVisits(items: { connectionId: string; name: string; terms: Terms | null; status: string }[], from = new Date(), limit = 5, horizonDays = 21): Visit[] {
  const out: Visit[] = [];
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (const it of items) {
    const t = it.terms;
    if (!t || !['confirmed', 'active'].includes(it.status)) continue;
    for (let i = 0; i < horizonDays; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const ds = ymdLocal(d);
      if (ds < t.start_date) continue;
      const ok = t.frequency === 'recurring' ? t.days.includes(d.getDay())
        : t.frequency === 'one_time' ? ds === t.start_date
          : (t.days.length ? t.days.includes(d.getDay()) : true) && (Date.parse(ds) - Date.parse(t.start_date)) / 864e5 < 14;
      if (ok) out.push({ date: ds, start: t.start_time, end: t.end_time, connectionId: it.connectionId, name: it.name, service: t.duties[0] ?? 'other' });
    }
  }
  return out.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, limit);
}

/** "Today", "Tomorrow" or "Mon, 15 Dec". */
export function dayLabel(ds: string, now = new Date()) {
  const t = ymdLocal(now), tm = new Date(now); tm.setDate(now.getDate() + 1);
  if (ds === t) return 'Today';
  if (ds === ymdLocal(tm)) return 'Tomorrow';
  return new Date(ds + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}
/** 24h "15:00" → "3:00 PM". */
export const ampm = (t: string | null | undefined) => { if (!t) return '—'; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const DAYN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** [1,2,3,4,5] → "Mon – Fri"; [1,3,5] → "Mon, Wed, Fri"; all → "Daily". */
export function daysLabel(days: number[]) {
  const d = [...days].sort((a, b) => a - b);
  if (d.length === 7) return 'Daily';
  if (!d.length) return '';
  const run = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  return run && d.length > 2 ? `${DAYN[d[0]]} – ${DAYN[d[d.length - 1]]}` : d.map((x) => DAYN[x]).join(', ');
}
