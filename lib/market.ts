// Marketplace domain model shared by client and server. Pure functions only — no I/O — so the rules are unit-testable.
import { statusFor, type AppData, type Duty, type Lang, type WorkRecord } from './data.ts';
import { approxKm, haversineKm, type Place } from './geo.ts';

export type Role = 'worker' | 'household';
export const SERVICES = ['cooking', 'cleaning', 'eldercare', 'childcare', 'gardening', 'washing', 'other'] as const;
export type Service = (typeof SERVICES)[number];
export type PayUnit = 'month' | 'day' | 'hour' | 'visit';

export interface User { id: string; role: Role; phone: string | null; phone_verified: boolean; name: string; lang: Lang; env: 'live' | 'demo'; demo_login_id: string | null; created_at: string; deleted_at: string | null; email?: string | null; password_hash?: string | null }
/** A user row safe to send to a browser: never includes the password hash. */
export const safeUser = <T extends Partial<User>>(u: T): Omit<T, 'password_hash'> => { const { password_hash: _h, ...rest } = u; void _h; return rest; };

export interface Consent { discoverable: boolean; show_experience: boolean; show_languages: boolean; show_pay: boolean }
/** Each signal is independent. Phone verification never implies identity or background checks. */
export interface Verification { phone_verified: boolean; identity_checked: boolean; background_checked: boolean; reference_provided: boolean }

export interface WorkerProfile {
  id: string; skills: Service[]; languages: Lang[]; experience_years: number | null; locality: Place | null;
  pay_min: number | null; pay_max: number | null; pay_unit: PayUnit | null; bio: string; consent: Consent; verification: Verification; env: string; updated_at: string;
}
export interface HouseholdProfile { id: string; locality: Place | null; work_location: (Place & { label: string }) | null; about: string; home_type?: 'apartment' | 'independent' | 'other' | null; members?: number | null; env: string; updated_at: string }
/** Written only by a party of a completed arrangement; one per person per arrangement. */
export interface Review { id: string; connection_id: string; author_id: string; author_role: Role; target_id: string; rating: number; aspects: Record<string, number>; text: string; response: string | null; response_at: string | null; env: string; created_at: string }
export const ASPECTS = ['work_quality', 'punctuality', 'communication', 'reliability', 'behaviour'] as const;
/** Average rounded to one decimal; null when there are no reviews (never a made-up rating). */
export function ratingOf(rs: Pick<Review, 'rating'>[]) { return rs.length ? { avg: Math.round((rs.reduce((a, r) => a + r.rating, 0) / rs.length) * 10) / 10, count: rs.length } : null; }

export interface Availability {
  id: string; worker_id: string; services: Service[]; kind: 'temporary' | 'recurring';
  date: string | null; end_date: string | null; days: number[]; start_time: string; end_time: string;
  locality: Place | null; radius_km: number | null; pay_amount: number | null; pay_unit: PayUnit | null; note: string; source: 'voice' | 'form';
  status: 'published' | 'paused' | 'withdrawn' | 'expired'; expires_at: string | null; env: string; created_at: string; updated_at: string;
}

export type Frequency = 'one_time' | 'temporary' | 'recurring';
export interface Requirement {
  id: string; household_id: string; service: Service; duties: Duty[]; locality: Place | null; days: number[];
  start_time: string | null; end_time: string | null; frequency: Frequency; start_date: string | null; duration_days: number | null;
  budget_min: number | null; budget_max: number | null; pay_unit: PayUnit | null; notes: string; source: 'voice' | 'form';
  status: 'draft' | 'published' | 'fulfilled' | 'expired' | 'withdrawn'; expires_at: string | null; idem_key: string | null; env: string; created_at: string; updated_at: string;
}

export type ConnStatus = 'invited' | 'interested' | 'accepted' | 'negotiating' | 'agreement_pending' | 'confirmed' | 'active' | 'completed' | 'declined' | 'withdrawn' | 'expired' | 'cancelled';
export const OPEN: ConnStatus[] = ['invited', 'interested', 'accepted', 'negotiating', 'agreement_pending'];
export const LIVE: ConnStatus[] = ['confirmed', 'active'];
export const CLOSED: ConnStatus[] = ['completed', 'declined', 'withdrawn', 'expired', 'cancelled'];

export interface Connection {
  id: string; worker_id: string; household_id: string; requirement_id: string | null; availability_id: string | null;
  initiated_by: Role; status: ConnStatus; rev: number; current_version: number; confirmed_version: number;
  history: { status: ConnStatus | string; by: Role | 'system'; at: string; version?: number }[]; env: string; created_at: string; updated_at: string;
}

export interface Terms {
  duties: Duty[]; days: number[]; start_time: string; end_time: string; frequency: Frequency; start_date: string;
  pay_amount: number; pay_unit: PayUnit; pay_cadence: 'monthly' | 'weekly' | 'daily' | 'per_visit'; trial_days: number | null; notes: string;
}
export interface AgreementVersion { id: string; connection_id: string; version: number; terms: Terms; proposed_by: Role; worker_confirmed_at: string | null; household_confirmed_at: string | null; env: string; created_at: string }
export interface Message { id: string; connection_id: string; sender_role: Role; text: string; via: 'voice' | 'text'; env: string; created_at: string }
export interface Payment { id: string; connection_id: string; worker_id: string; household_id: string; amount: number; paid_on: string; recorded_by: Role; acknowledged_at: string | null; applied_at: string | null; unallocated: number; note: string; idem_key: string | null; env: string; created_at: string }
export interface Notification { id: string; user_id: string; kind: string; params: Record<string, string | number>; link: string | null; read_at: string | null; env: string; created_at: string }

export const INVITE_TTL_DAYS = 7;
export const REQUIREMENT_TTL_DAYS = 30;
export const other = (r: Role): Role => (r === 'worker' ? 'household' : 'worker');

// ---------------- agreement state machine ----------------
export type Action = 'accept' | 'decline' | 'withdraw' | 'message' | 'propose' | 'confirm' | 'complete' | 'cancel';

/** Returns null when allowed, else a stable error code. AI code paths never call 'confirm' — only an explicit user action does. */
export function checkAction(c: Pick<Connection, 'status' | 'initiated_by' | 'current_version' | 'confirmed_version'>, role: Role, action: Action, opts: { version?: number; v?: Pick<AgreementVersion, 'worker_confirmed_at' | 'household_confirmed_at'> } = {}): string | null {
  const s = c.status;
  switch (action) {
    case 'accept':
    case 'decline':
      if (s !== 'invited' && s !== 'interested') return 'invalid_state';
      return role === c.initiated_by ? 'not_recipient' : null;
    case 'withdraw':
      if (s === 'invited' || s === 'interested') return role === c.initiated_by ? null : 'use_decline';
      return ['accepted', 'negotiating', 'agreement_pending'].includes(s) ? null : 'invalid_state';
    case 'message':
      return ['accepted', 'negotiating', 'agreement_pending', 'confirmed', 'active'].includes(s) ? null : 'invalid_state';
    case 'propose':
      return ['accepted', 'negotiating', 'agreement_pending', 'confirmed', 'active'].includes(s) ? null : 'invalid_state';
    case 'confirm': {
      if (!['negotiating', 'agreement_pending', 'confirmed', 'active'].includes(s)) return 'invalid_state';
      if (!c.current_version || opts.version !== c.current_version) return 'stale_version'; // must confirm the exact latest version
      if (c.confirmed_version === c.current_version) return 'already_confirmed';
      const mine = role === 'worker' ? opts.v?.worker_confirmed_at : opts.v?.household_confirmed_at;
      return mine ? 'already_confirmed' : null;
    }
    case 'complete':
    case 'cancel':
      return s === 'confirmed' || s === 'active' ? null : 'invalid_state';
  }
}

/** Status after a successful action (confirm handled by `afterConfirm`). */
export function nextStatus(s: ConnStatus, action: Action): ConnStatus {
  switch (action) {
    case 'accept': return 'accepted';
    case 'decline': return 'declined';
    case 'withdraw': return 'withdrawn';
    case 'message': return s === 'accepted' ? 'negotiating' : s;
    case 'propose': return LIVE.includes(s) ? s : 'negotiating'; // a change to a live arrangement keeps the old terms in force until reconfirmed
    case 'complete': return 'completed';
    case 'cancel': return 'cancelled';
    default: return s;
  }
}
export function afterConfirm(s: ConnStatus, bothConfirmed: boolean): ConnStatus {
  if (LIVE.includes(s)) return s;
  return bothConfirmed ? 'confirmed' : 'agreement_pending';
}

/** Lazy, time-based transitions applied on read: stale invitations expire; confirmed work becomes active on its start date. */
export function timeTransition(c: Connection, startDate: string | null, today: string, now = Date.now()): ConnStatus | null {
  if ((c.status === 'invited' || c.status === 'interested') && now - Date.parse(c.created_at) > INVITE_TTL_DAYS * 864e5) return 'expired';
  if (c.status === 'confirmed' && startDate && startDate <= today) return 'active';
  return null;
}

/** Field-by-field differences between two term versions (deterministic — used to highlight changes). */
export function diffTerms(a: Terms | null | undefined, b: Terms): (keyof Terms)[] {
  if (!a) return [];
  return (Object.keys(b) as (keyof Terms)[]).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}

export function validTerms(t: unknown): Terms | null {
  if (!t || typeof t !== 'object') return null;
  const o = t as Record<string, unknown>;
  const time = (v: unknown) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
  const date = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
  const duties = Array.isArray(o.duties) ? (o.duties.filter((d) => typeof d === 'string') as Duty[]) : [];
  const days = Array.isArray(o.days) ? [...new Set(o.days.filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))].sort() : [];
  const st = time(o.start_time), et = time(o.end_time), sd = date(o.start_date);
  const pay = typeof o.pay_amount === 'number' && Number.isFinite(o.pay_amount) && o.pay_amount > 0 && o.pay_amount <= 500000 ? Math.round(o.pay_amount) : null;
  const unit = ['month', 'day', 'hour', 'visit'].includes(o.pay_unit as string) ? (o.pay_unit as PayUnit) : null;
  const cad = ['monthly', 'weekly', 'daily', 'per_visit'].includes(o.pay_cadence as string) ? (o.pay_cadence as Terms['pay_cadence']) : null;
  const freq = ['one_time', 'temporary', 'recurring'].includes(o.frequency as string) ? (o.frequency as Frequency) : null;
  if (!duties.length || !st || !et || st >= et || !sd || !pay || !unit || !cad || !freq || (freq === 'recurring' && !days.length)) return null;
  const trial = typeof o.trial_days === 'number' && o.trial_days >= 0 && o.trial_days <= 60 ? Math.round(o.trial_days) : null;
  return { duties, days, start_time: st, end_time: et, frequency: freq, start_date: sd, pay_amount: pay, pay_unit: unit, pay_cadence: cad, trial_days: trial, notes: typeof o.notes === 'string' ? o.notes.slice(0, 500) : '' };
}

// ---------------- payments ----------------
/** Apply a payment to a household's records, oldest outstanding first. outstanding = expected − received, never negative. */
export function allocatePayment(records: WorkRecord[], householdId: string, amount: number): { records: WorkRecord[]; unallocated: number } {
  let left = Math.round(amount);
  const order = records.map((r, i) => ({ r, i })).filter(({ r }) => r.householdId === householdId && r.expectedPay > r.receivedPay).sort((a, b) => a.r.date.localeCompare(b.r.date));
  const out = [...records];
  for (const { r, i } of order) {
    if (left <= 0) break;
    const take = Math.min(left, r.expectedPay - r.receivedPay);
    const received = r.receivedPay + take;
    out[i] = { ...r, receivedPay: received, paymentStatus: statusFor(r.expectedPay, received) };
    left -= take;
  }
  return { records: out, unallocated: left };
}

/** Balance summary per counterparty from linked records + unacknowledged payments (deterministic, INR). */
export function balance(records: WorkRecord[]) {
  let earned = 0, received = 0;
  for (const r of records) { earned += r.expectedPay; received += Math.min(r.receivedPay, r.expectedPay); }
  return { earned, received, pending: Math.max(0, earned - received) };
}

// ---------------- availability ----------------
export function availabilityState(a: Pick<Availability, 'status' | 'expires_at'>, now = Date.now()): Availability['status'] {
  if (a.status === 'published' && a.expires_at && Date.parse(a.expires_at) < now) return 'expired';
  return a.status;
}
/** Temporary availability expires at the end of its last day (local Hyderabad time, IST = UTC+5:30). */
export const endOfDayIst = (ymd: string) => new Date(Date.parse(`${ymd}T23:59:59+05:30`)).toISOString();

// ---------------- discovery ----------------
export interface WorkerCard {
  id: string; name: string; skills: Service[]; languages: Lang[] | null; experience_years: number | null;
  area: string | null; area_point: { lat: number; lng: number } | null; distance_km: number | null;
  pay: { min: number | null; max: number | null; unit: PayUnit | null } | null; verification: Verification;
  availability: Pick<Availability, 'id' | 'services' | 'kind' | 'date' | 'end_date' | 'days' | 'start_time' | 'end_time'>[]; bio: string; env: string;
  rating: { avg: number; count: number } | null;
}
export interface SearchFilters { service?: Service | ''; lang?: Lang | ''; day?: number | null; maxKm?: number | null; maxPay?: number | null; time?: 'morning' | 'afternoon' | 'evening' | ''; q?: string; sort?: 'distance' | 'experience' | 'pay' | 'rating' }

const overlaps = (a: Availability, time: SearchFilters['time']) => {
  if (!time) return true;
  const [s, e] = time === 'morning' ? ['05:00', '12:00'] : time === 'afternoon' ? ['12:00', '17:00'] : ['17:00', '22:00'];
  return a.start_time < e && a.end_time > s;
};
/** Recurring: listed weekdays. Temporary: any date in [date, end_date] falling on that weekday. */
export function availOnDay(a: Pick<Availability, 'kind' | 'days' | 'date' | 'end_date'>, day: number) {
  if (a.kind === 'recurring') return a.days.includes(day);
  if (!a.date) return false;
  const [y, m, d] = a.date.split('-').map(Number);
  const end = a.end_date ?? a.date;
  for (let i = 0; i < 7; i++) {
    const dt = new Date(y, m - 1, d + i);
    const s = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    if (s > end) break;
    if (dt.getDay() === day) return true;
  }
  return false;
}

/**
 * Consent-respecting public card. Only an approximate area centroid and a rounded distance are shared — never a home address.
 * Filters are applied by the caller via `matchWorker`; ranking uses only distance, experience or pay — never sensitive traits.
 */
export function toCard(u: Pick<User, 'id' | 'name' | 'env'>, p: WorkerProfile, avail: Availability[], from: { lat: number; lng: number } | null, reviews: Pick<Review, 'rating'>[] = []): WorkerCard {
  const c = p.consent;
  return {
    id: u.id, name: u.name, skills: p.skills, env: u.env,
    languages: c.show_languages ? p.languages : null,
    experience_years: c.show_experience ? p.experience_years : null,
    area: p.locality?.name ?? null,
    area_point: p.locality ? { lat: p.locality.lat, lng: p.locality.lng } : null,
    distance_km: p.locality && from ? approxKm(haversineKm(from, p.locality)) : null,
    pay: c.show_pay ? { min: p.pay_min, max: p.pay_max, unit: p.pay_unit } : null,
    verification: p.verification,
    availability: avail.map(({ id, services, kind, date, end_date, days, start_time, end_time }) => ({ id, services, kind, date, end_date, days, start_time, end_time })),
    bio: p.bio,
    rating: ratingOf(reviews),
  };
}

export function matchWorker(card: WorkerCard, avail: Availability[], f: SearchFilters): boolean {
  if (f.service && !card.skills.includes(f.service) && !avail.some((a) => a.services.includes(f.service as Service))) return false;
  if (f.lang && !(card.languages ?? []).includes(f.lang)) return false;
  if (f.maxKm != null && (card.distance_km == null || card.distance_km > f.maxKm)) return false;
  if (f.maxPay != null && card.pay?.min != null && card.pay.min > f.maxPay) return false;
  if (f.day != null || f.time) {
    const ok = avail.some((a) => (f.day == null || availOnDay(a, f.day)) && overlaps(a, f.time));
    if (!ok) return false;
  }
  if (f.q) {
    const q = f.q.toLowerCase();
    if (![card.name, card.area ?? '', card.bio, ...card.skills].some((s) => s.toLowerCase().includes(q))) return false;
  }
  return true;
}

export function sortCards(cards: WorkerCard[], sort: SearchFilters['sort'] = 'distance') {
  const big = Number.MAX_SAFE_INTEGER;
  return [...cards].sort((a, b) =>
    sort === 'experience' ? (b.experience_years ?? -1) - (a.experience_years ?? -1)
      : sort === 'pay' ? (a.pay?.min ?? big) - (b.pay?.min ?? big)
        : sort === 'rating' ? (b.rating?.avg ?? -1) - (a.rating?.avg ?? -1) || (b.rating?.count ?? 0) - (a.rating?.count ?? 0)
          : (a.distance_km ?? big) - (b.distance_km ?? big) || a.name.localeCompare(b.name));
}

// ---------------- household view for Ask KaamSakshi ----------------
/** Builds an AppData-shaped view of the work linked to a household's arrangements, so the same deterministic engine answers both roles. */
export function householdView(base: AppData, links: { workerName: string; connectionId: string; records: WorkRecord[] }[]): AppData {
  return {
    ...base,
    households: links.map((l) => ({ id: 'w-' + l.connectionId, names: { te: l.workerName, hi: l.workerName, en: l.workerName } })),
    records: links.flatMap((l) => l.records.map((r) => ({ ...r, householdId: 'w-' + l.connectionId }))).sort((a, b) => b.date.localeCompare(a.date)),
    agreements: [], reminders: [],
  };
}
