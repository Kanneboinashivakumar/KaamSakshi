// Server-side marketplace service. Every function takes the authenticated user and enforces record-level access.
// Demo and live accounts are isolated: users only ever see rows with their own `env`.
import { db, DbError, newId, nowIso, type Db, type Where } from './db.ts';
import { forgetUser, HttpError } from './auth.ts';
import { DUTIES, emptyData, ymd, type AppData, type Duty, type Lang, type WorkRecord } from './data.ts';
import { approxKm, cleanPlace, haversineKm } from './geo.ts';
import { istNow } from './ask.ts';
import {
  afterConfirm, allocatePayment, availabilityState, balance, checkAction, CLOSED, endOfDayIst, householdView, LIVE, matchWorker, nextStatus, OPEN,
  other, REQUIREMENT_TTL_DAYS, SERVICES, sortCards, timeTransition, toCard, validTerms,
  type Action, type AgreementVersion, type Availability, type Connection, type HouseholdProfile, type Message, type Notification, type Payment,
  type Requirement, type Review, type Role, type SearchFilters, type Service, type Terms, type User, type WorkerProfile, ASPECTS, ratingOf, safeUser,
} from './market.ts';

const today = () => ymd(istNow());
const bad = (code: string) => new HttpError(400, code);
const notFound = () => new HttpError(404, 'not_found'); // also used for "exists but not yours" — never leak existence (IDOR)

// ---------------- audit & notifications ----------------
export async function audit(actor: User | null, action: string, entity: string, entityId: string | null, detail: Record<string, unknown> = {}, d: Db = db()) {
  await d.insert('ks_audit', { id: newId('au'), actor_id: actor?.id ?? null, action, entity, entity_id: entityId, detail, env: actor?.env ?? 'live', created_at: nowIso() });
}
export async function notify(userId: string, env: string, kind: string, params: Record<string, string | number>, link: string | null, d: Db = db()) {
  await d.insert('ks_notifications', { id: newId('nt'), user_id: userId, kind, params, link, read_at: null, env, created_at: nowIso() });
}
export async function listNotifications(u: User, d: Db = db()) {
  return d.select<Notification>('ks_notifications', { user_id: u.id }, { order: 'created_at', desc: true, limit: 50 });
}
export async function markNotificationsRead(u: User, d: Db = db()) {
  await d.update('ks_notifications', { user_id: u.id, read_at: null }, { read_at: nowIso() });
}

// ---------------- accounts ----------------
export function starterLedger(name: string, lang: Lang): AppData {
  return emptyData(
    { lang, onboarded: true, voiceReplies: true, notifications: true, textSize: 'normal', highContrast: false },
    { name: { te: name, hi: name, en: name }, phone: '', area: '', workingSince: new Date().getFullYear(), skills: [], languages: [lang] },
  );
}

export async function createAccount(p: { role: Role; name: string; lang: Lang; phone: string | null; env: 'live' | 'demo'; demo_login_id?: string | null; id?: string; ledger?: AppData; phoneProven?: boolean; email?: string | null; passwordHash?: string | null }, d: Db = db()): Promise<User> {
  const proven = !!p.phone && p.phoneProven !== false; // only an SMS-delivered code proves the number
  if (!p.name) throw bad('name_required');
  const user: User = { id: p.id ?? newId('u'), role: p.role, phone: p.phone, phone_verified: proven, name: p.name, lang: p.lang, env: p.env, demo_login_id: p.demo_login_id ?? null, created_at: nowIso(), deleted_at: null, ...(p.email ? { email: p.email } : {}), ...(p.passwordHash ? { password_hash: p.passwordHash } : {}) };
  try { await d.insert('ks_users', user); } catch (e) { if (e instanceof DbError && e.code === 'conflict') throw new HttpError(409, 'account_exists'); throw e; }
  await d.insert('ks_ledgers', { id: user.id, data: p.ledger ?? starterLedger(p.name, p.lang), rev: 1, env: p.env, updated_at: nowIso() });
  if (p.role === 'worker') {
    const wp: WorkerProfile = { id: user.id, skills: [], languages: [p.lang], experience_years: null, locality: null, pay_min: null, pay_max: null, pay_unit: null, bio: '',
      consent: { discoverable: false, show_experience: true, show_languages: true, show_pay: true },
      verification: { phone_verified: proven, identity_checked: false, background_checked: false, reference_provided: false }, env: p.env, updated_at: nowIso() };
    await d.insert('ks_worker_profiles', wp);
  } else {
    await d.insert('ks_household_profiles', { id: user.id, locality: null, work_location: null, about: '', env: p.env, updated_at: nowIso() });
  }
  await audit(user, 'account.create', 'user', user.id, { role: p.role }, d);
  return user;
}

/** Deletes the account and everything it owns. Counterparts keep their OWN ledgers (their work history is theirs). */
export async function deleteAccount(u: User, d: Db = db()) {
  const mineW: Where = u.role === 'worker' ? { worker_id: u.id } : { household_id: u.id };
  const conns = await d.select<Connection>('ks_connections', mineW);
  for (const c of conns) {
    for (const t of ['ks_agreement_versions', 'ks_messages', 'ks_payments', 'ks_reviews'] as const) await d.remove(t, { connection_id: c.id });
    await d.remove('ks_connections', { id: c.id });
  }
  for (const t of ['ks_availability'] as const) await d.remove(t, { worker_id: u.id });
  await d.remove('ks_requirements', { household_id: u.id });
  for (const t of ['ks_notifications', 'ks_sessions'] as const) await d.remove(t, { user_id: u.id });
  await d.remove('ks_reports', { reporter_id: u.id });
  for (const t of ['ks_ledgers', 'ks_worker_profiles', 'ks_household_profiles'] as const) await d.remove(t, { id: u.id });
  await d.remove('ks_users', { id: u.id });
  forgetUser(u.id);
  await audit(null, 'account.delete', 'user', u.id, {}, d);
}

export async function exportAccount(u: User, d: Db = db()) {
  const role: Where = u.role === 'worker' ? { worker_id: u.id } : { household_id: u.id };
  return {
    exportedAt: nowIso(), user: safeUser(u),
    ledger: (await d.select('ks_ledgers', { id: u.id }))[0]?.data ?? null,
    profile: (await d.select(u.role === 'worker' ? 'ks_worker_profiles' : 'ks_household_profiles', { id: u.id }))[0] ?? null,
    availability: u.role === 'worker' ? await d.select('ks_availability', { worker_id: u.id }) : [],
    requirements: u.role === 'household' ? await d.select('ks_requirements', { household_id: u.id }) : [],
    connections: await d.select('ks_connections', role),
    payments: await d.select('ks_payments', role),
    notifications: await listNotifications(u, d),
    reviews_written: await d.select('ks_reviews', { author_id: u.id }),
    reviews_received: await d.select('ks_reviews', { target_id: u.id }),
  };
}

// ---------------- ledger (worker records, also settings for both roles) ----------------
const isRecord = (r: unknown): r is WorkRecord => !!r && typeof r === 'object' && typeof (r as WorkRecord).id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test((r as WorkRecord).date)
  && typeof (r as WorkRecord).householdId === 'string' && Number.isFinite((r as WorkRecord).expectedPay) && Number.isFinite((r as WorkRecord).receivedPay) && Number.isFinite((r as WorkRecord).hours);
export function validLedger(x: unknown): AppData | null {
  const o = x as AppData;
  if (!o || o.version !== 1 || !o.profile || !o.settings) return null;
  if (!['households', 'records', 'agreements', 'reminders'].every((k) => Array.isArray((o as unknown as Record<string, unknown>)[k]))) return null;
  if (o.records.length > 20000 || !o.records.every(isRecord)) return null;
  return o;
}
export async function getLedger(u: User, d: Db = db()) {
  const [l] = await d.select<{ id: string; data: AppData; rev: number }>('ks_ledgers', { id: u.id });
  if (!l) throw notFound();
  return { data: l.data, rev: l.rev };
}
/** Saves the client's ledger. If the server copy changed meanwhile (e.g. a confirmed agreement was added), merge by id — client wins on conflicts. */
export async function putLedger(u: User, data: unknown, baseRev: number, d: Db = db()) {
  const clean = validLedger(data);
  if (!clean) throw bad('invalid_ledger');
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = await getLedger(u, d);
    const next = cur.rev === baseRev ? clean : mergeLedger(cur.data, clean);
    const done = await d.update('ks_ledgers', { id: u.id, rev: cur.rev }, { data: next, rev: cur.rev + 1, updated_at: nowIso() });
    if (done.length) return { data: next, rev: cur.rev + 1, merged: cur.rev !== baseRev };
  }
  throw new HttpError(409, 'stale');
}
export function mergeLedger(server: AppData, client: AppData): AppData {
  const m = <T extends { id: string }>(s: T[], c: T[]) => { const ids = new Set(c.map((x) => x.id)); return [...c, ...s.filter((x) => !ids.has(x.id))]; };
  return { ...client, households: m(server.households, client.households), records: m(server.records, client.records).sort((a, b) => b.date.localeCompare(a.date)), agreements: m(server.agreements, client.agreements), reminders: m(server.reminders, client.reminders) };
}
/** Server-side ledger mutation with optimistic concurrency (used by confirmations & payment acknowledgements). */
async function mutateLedger(userId: string, fn: (l: AppData) => AppData, d: Db) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const [l] = await d.select<{ id: string; data: AppData; rev: number }>('ks_ledgers', { id: userId });
    if (!l) throw notFound();
    const done = await d.update('ks_ledgers', { id: userId, rev: l.rev }, { data: fn(l.data), rev: l.rev + 1, updated_at: nowIso() });
    if (done.length) return;
  }
  throw new HttpError(409, 'stale');
}

// ---------------- profiles ----------------
const ints = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : null);
const unit = (v: unknown) => (['month', 'day', 'hour', 'visit'].includes(v as string) ? (v as WorkerProfile['pay_unit']) : null);
const services = (v: unknown): Service[] => (Array.isArray(v) ? [...new Set(v.filter((s): s is Service => (SERVICES as readonly string[]).includes(s as string)))] : []);
const duties = (v: unknown): Duty[] => (Array.isArray(v) ? [...new Set(v.filter((s): s is Duty => (DUTIES as readonly string[]).includes(s as string)))] : []);
const langs = (v: unknown): Lang[] => (Array.isArray(v) ? [...new Set(v.filter((s): s is Lang => ['te', 'hi', 'en'].includes(s as string)))] : []);
const text = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n) : '');
const timeOk = (v: unknown) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
const dateOk = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
const days = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 6))].sort() : []);

export async function getMyProfile(u: User, d: Db = db()) {
  const [p] = await d.select(u.role === 'worker' ? 'ks_worker_profiles' : 'ks_household_profiles', { id: u.id });
  return p ?? null;
}
export async function updateWorkerProfile(u: User, b: Record<string, unknown>, d: Db = db()) {
  const [cur] = await d.select<WorkerProfile>('ks_worker_profiles', { id: u.id });
  if (!cur) throw notFound();
  const patch: Partial<WorkerProfile> = { updated_at: nowIso() };
  if ('skills' in b) patch.skills = services(b.skills);
  if ('languages' in b) patch.languages = langs(b.languages);
  if ('experience_years' in b) patch.experience_years = ints(b.experience_years, 0, 60);
  if ('locality' in b) { const l = b.locality === null ? null : cleanPlace(b.locality); if (b.locality !== null && !l) throw bad('invalid_locality'); patch.locality = l; }
  if ('pay_min' in b) patch.pay_min = ints(b.pay_min, 0, 500000);
  if ('pay_max' in b) patch.pay_max = ints(b.pay_max, 0, 500000);
  if ('pay_unit' in b) patch.pay_unit = unit(b.pay_unit);
  if ('bio' in b) patch.bio = text(b.bio, 300);
  if (b.consent && typeof b.consent === 'object') { const c = b.consent as Record<string, unknown>; patch.consent = { ...cur.consent, ...Object.fromEntries(Object.entries(c).filter(([k, v]) => k in cur.consent && typeof v === 'boolean')) } as WorkerProfile['consent']; }
  if (patch.consent?.discoverable && !(patch.locality ?? cur.locality)) throw bad('locality_required');
  if ((patch.pay_min ?? cur.pay_min) != null && (patch.pay_max ?? cur.pay_max) != null && (patch.pay_min ?? cur.pay_min)! > (patch.pay_max ?? cur.pay_max)!) throw bad('invalid_pay_range');
  // verification flags are NOT user-editable: phone_verified comes from OTP; identity/background checks are never self-asserted.
  const [p] = await d.update<WorkerProfile>('ks_worker_profiles', { id: u.id }, patch);
  return p;
}
export async function updateHouseholdProfile(u: User, b: Record<string, unknown>, d: Db = db()) {
  const patch: Partial<HouseholdProfile> = { updated_at: nowIso() };
  if ('locality' in b) { const l = b.locality === null ? null : cleanPlace(b.locality); if (b.locality !== null && !l) throw bad('invalid_locality'); patch.locality = l; }
  if ('work_location' in b) {
    if (b.work_location === null) patch.work_location = null;
    else { const l = cleanPlace(b.work_location); const label = text((b.work_location as Record<string, unknown>)?.label, 160); if (!l || !label) throw bad('invalid_work_location'); patch.work_location = { ...l, label }; }
  }
  if ('about' in b) patch.about = text(b.about, 300);
  if ('home_type' in b) patch.home_type = ['apartment', 'independent', 'other'].includes(b.home_type as string) ? (b.home_type as HouseholdProfile['home_type']) : null;
  if ('members' in b) patch.members = ints(b.members, 1, 30);
  const [p] = await d.update<HouseholdProfile>('ks_household_profiles', { id: u.id }, patch);
  if (!p) throw notFound();
  return p;
}
export async function updateAccount(u: User, b: Record<string, unknown>, d: Db = db()) {
  const patch: Partial<User> = {};
  if (typeof b.name === 'string') { const n = text(b.name, 60).replace(/[<>{}]/g, ''); if (!n) throw bad('name_required'); patch.name = n; }
  if (['te', 'hi', 'en'].includes(b.lang as string)) patch.lang = b.lang as Lang;
  const [x] = await d.update<User>('ks_users', { id: u.id }, patch);
  forgetUser(u.id);
  return x;
}

// ---------------- blocks ----------------
async function blockedPairs(u: User, d: Db) {
  const [mine, theirs] = await Promise.all([
    d.select<{ target_id: string }>('ks_reports', { reporter_id: u.id, block: true }),
    d.select<{ reporter_id: string }>('ks_reports', { target_id: u.id, block: true }),
  ]);
  return new Set([...mine.map((r) => r.target_id), ...theirs.map((r) => r.reporter_id)]);
}
export async function report(u: User, b: Record<string, unknown>, d: Db = db()) {
  const target = typeof b.target_id === 'string' ? b.target_id : '';
  const [t] = await d.select<User>('ks_users', { id: target, env: u.env });
  if (!t || t.id === u.id) throw notFound();
  const reason = text(b.reason, 300);
  if (!reason) throw bad('reason_required');
  await d.insert('ks_reports', { id: newId('rp'), reporter_id: u.id, target_id: t.id, reason, block: b.block === true, env: u.env, created_at: nowIso() });
  await audit(u, b.block ? 'user.block' : 'user.report', 'user', t.id, {}, d); // moderation hook: reports are queued in ks_reports for review
  return { ok: true };
}

// ---------------- availability ----------------
export function parseAvailability(b: Record<string, unknown>): Omit<Availability, 'id' | 'worker_id' | 'env' | 'created_at' | 'updated_at' | 'status' | 'expires_at'> {
  const kind = b.kind === 'recurring' ? 'recurring' : b.kind === 'temporary' ? 'temporary' : null;
  const sv = services(b.services), st = timeOk(b.start_time), et = timeOk(b.end_time), loc = cleanPlace(b.locality);
  const missing: string[] = [];
  if (!sv.length) missing.push('services');
  if (!kind) missing.push('kind');
  if (!st || !et || st >= et) missing.push('time');
  if (!loc) missing.push('locality');
  const date = dateOk(b.date), end = dateOk(b.end_date) ?? date;
  if (kind === 'temporary' && (!date || (end && end < date) || (end && Date.parse(end) - Date.parse(date) > 60 * 864e5))) missing.push('date');
  const ds = days(b.days);
  if (kind === 'recurring' && !ds.length) missing.push('days');
  if (missing.length) throw Object.assign(bad('missing_fields'), { fields: missing });
  return { services: sv, kind: kind!, date: kind === 'temporary' ? date : null, end_date: kind === 'temporary' ? end : null, days: kind === 'recurring' ? ds : [], start_time: st!, end_time: et!, locality: loc, radius_km: ints(b.radius_km, 1, 25) ?? 5, pay_amount: ints(b.pay_amount, 1, 500000), pay_unit: unit(b.pay_unit), note: text(b.note, 300), source: b.source === 'voice' ? 'voice' : 'form' };
}
export async function createAvailability(u: User, b: Record<string, unknown>, d: Db = db()) {
  const a = parseAvailability(b);
  if (a.kind === 'temporary' && a.end_date! < today()) throw Object.assign(bad('missing_fields'), { fields: ['date'] });
  const row: Availability = { ...a, id: newId('av'), worker_id: u.id, status: 'published', expires_at: a.kind === 'temporary' ? endOfDayIst(a.end_date!) : null, env: u.env, created_at: nowIso(), updated_at: nowIso() };
  await d.insert('ks_availability', row);
  await audit(u, 'availability.publish', 'availability', row.id, { source: a.source }, d);
  return row;
}
export async function myAvailability(u: User, d: Db = db()) {
  const rows = await d.select<Availability>('ks_availability', { worker_id: u.id }, { order: 'created_at', desc: true, limit: 100 });
  return rows.map((a) => ({ ...a, status: availabilityState(a) }));
}
export async function setAvailabilityStatus(u: User, id: string, status: unknown, d: Db = db()) {
  const [a] = await d.select<Availability>('ks_availability', { id, worker_id: u.id });
  if (!a) throw notFound();
  const cur = availabilityState(a);
  const allowed: Record<string, string[]> = { published: ['paused', 'withdrawn'], paused: ['published', 'withdrawn'] };
  if (!allowed[cur]?.includes(status as string)) throw new HttpError(409, 'invalid_state');
  const [x] = await d.update<Availability>('ks_availability', { id, status: a.status }, { status: status as Availability['status'], updated_at: nowIso() });
  if (!x) throw new HttpError(409, 'stale');
  await audit(u, `availability.${status}`, 'availability', id, {}, d);
  return x;
}

// ---------------- requirements ----------------
export function parseRequirement(b: Record<string, unknown>) {
  const service = (SERVICES as readonly string[]).includes(b.service as string) ? (b.service as Service) : null;
  const freq = ['one_time', 'temporary', 'recurring'].includes(b.frequency as string) ? (b.frequency as Requirement['frequency']) : null;
  const loc = cleanPlace(b.locality), st = timeOk(b.start_time), et = timeOk(b.end_time), sd = dateOk(b.start_date);
  const bmin = ints(b.budget_min, 0, 500000), bmax = ints(b.budget_max, 0, 500000);
  const ds = days(b.days);
  const missing: string[] = [];
  if (!service) missing.push('service');
  if (!loc) missing.push('locality');
  if (!freq) missing.push('frequency');
  if (!sd) missing.push('start_date');
  if (!st || !et || st >= et) missing.push('time');
  if (freq === 'recurring' && !ds.length) missing.push('days');
  if (bmax == null && bmin == null) missing.push('budget');
  if (bmin != null && bmax != null && bmin > bmax) missing.push('budget');
  return { missing, value: { service: service!, duties: duties(b.duties), locality: loc, days: ds, start_time: st, end_time: et, frequency: freq!, start_date: sd, duration_days: ints(b.duration_days, 1, 365), budget_min: bmin, budget_max: bmax ?? bmin, pay_unit: unit(b.pay_unit) ?? 'month', notes: text(b.notes, 500), source: (b.source === 'voice' ? 'voice' : 'form') as Requirement['source'] } };
}
export async function createRequirement(u: User, b: Record<string, unknown>, d: Db = db()) {
  const idem = typeof b.idem_key === 'string' && /^[\w-]{8,64}$/.test(b.idem_key) ? `${u.id}:${b.idem_key}` : null;
  if (idem) { const [dup] = await d.select<Requirement>('ks_requirements', { idem_key: idem }); if (dup) return { requirement: dup, duplicate: true }; }
  const { missing, value } = parseRequirement(b);
  const publish = b.publish === true;
  if (publish && missing.length) throw Object.assign(bad('missing_fields'), { fields: missing });
  if (publish && value.start_date! < today() && value.frequency !== 'recurring') throw Object.assign(bad('missing_fields'), { fields: ['start_date'] });
  const expires = value.frequency === 'one_time' && value.start_date ? endOfDayIst(value.start_date) : new Date(Date.now() + REQUIREMENT_TTL_DAYS * 864e5).toISOString();
  const row: Requirement = { ...value, id: newId('rq'), household_id: u.id, status: publish ? 'published' : 'draft', expires_at: expires, idem_key: idem, env: u.env, created_at: nowIso(), updated_at: nowIso() };
  try { await d.insert('ks_requirements', row); } catch (e) {
    if (e instanceof DbError && e.code === 'conflict' && idem) { const [dup] = await d.select<Requirement>('ks_requirements', { idem_key: idem }); if (dup) return { requirement: dup, duplicate: true }; }
    throw e;
  }
  await audit(u, publish ? 'requirement.publish' : 'requirement.draft', 'requirement', row.id, { source: row.source }, d);
  return { requirement: row, duplicate: false };
}
const reqState = (r: Requirement) => (r.status === 'published' && r.expires_at && Date.parse(r.expires_at) < Date.now() ? 'expired' : r.status);
export async function myRequirements(u: User, d: Db = db()) {
  return (await d.select<Requirement>('ks_requirements', { household_id: u.id }, { order: 'created_at', desc: true, limit: 100 })).map((r) => ({ ...r, status: reqState(r) }));
}
export async function setRequirementStatus(u: User, id: string, status: unknown, d: Db = db()) {
  const [r] = await d.select<Requirement>('ks_requirements', { id, household_id: u.id });
  if (!r) throw notFound();
  const cur = reqState(r);
  const allowed: Record<string, string[]> = { draft: ['published', 'withdrawn'], published: ['withdrawn', 'fulfilled'] };
  if (!allowed[cur]?.includes(status as string)) throw new HttpError(409, 'invalid_state');
  if (status === 'published') { const { missing } = parseRequirement(r as unknown as Record<string, unknown>); if (missing.length) throw Object.assign(bad('missing_fields'), { fields: missing }); }
  const [x] = await d.update<Requirement>('ks_requirements', { id, status: r.status }, { status: status as Requirement['status'], updated_at: nowIso() });
  if (!x) throw new HttpError(409, 'stale');
  return x;
}
/** Published requirements for workers, nearest first. Exact addresses are never included — only the area. */
export async function browseRequirements(u: User, f: { service?: string }, d: Db = db()) {
  const [wp] = await d.select<WorkerProfile>('ks_worker_profiles', { id: u.id });
  const blocked = await blockedPairs(u, d);
  const rows = (await d.select<Requirement>('ks_requirements', { status: 'published', env: u.env }, { order: 'created_at', desc: true, limit: 300 }))
    .filter((r) => reqState(r) === 'published' && !blocked.has(r.household_id) && (!f.service || r.service === f.service));
  const hh = rows.length ? await d.select<User>('ks_users', { id: [...new Set(rows.map((r) => r.household_id))] }) : [];
  const mine = await d.select<Connection>('ks_connections', { worker_id: u.id });
  return rows.map((r) => ({
    ...r, idem_key: null, household_name: hh.find((h) => h.id === r.household_id)?.name ?? '',
    distance_km: wp?.locality && r.locality ? approxKm(haversineKm(wp.locality, r.locality)) : null,
    my_connection: mine.find((c) => c.requirement_id === r.id && !CLOSED.includes(c.status))?.id ?? null,
  })).sort((a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999));
}

// ---------------- discovery ----------------
async function workerCards(viewer: User, d: Db, onlyId?: string) {
  // Two parallel batches instead of seven sequential round trips.
  const [[hp], blocked, allProfiles] = await Promise.all([
    d.select<HouseholdProfile>('ks_household_profiles', { id: viewer.id }),
    blockedPairs(viewer, d),
    d.select<WorkerProfile>('ks_worker_profiles', onlyId ? { id: onlyId, env: viewer.env } : { env: viewer.env }, { limit: 500 }),
  ]);
  const profiles = allProfiles.filter((p) => p.consent.discoverable && p.locality && !blocked.has(p.id));
  if (!profiles.length) return [];
  const ids = profiles.map((p) => p.id);
  const [users, availAll, reviews] = await Promise.all([
    d.select<User>('ks_users', { id: ids, deleted_at: null }),
    d.select<Availability>('ks_availability', { worker_id: ids }),
    d.select<Review>('ks_reviews', { target_id: ids }),
  ]);
  const avail = availAll.filter((a) => availabilityState(a) === 'published');
  return profiles.flatMap((p) => {
    const u = users.find((x) => x.id === p.id);
    if (!u) return [];
    const av = avail.filter((a) => a.worker_id === p.id);
    return [{ card: toCard(u, p, av, hp?.locality ?? null, reviews.filter((r) => r.target_id === p.id)), avail: av }];
  });
}
export async function searchWorkers(u: User, f: SearchFilters, d: Db = db()) {
  const all = await workerCards(u, d);
  return sortCards(all.filter((x) => matchWorker(x.card, x.avail, f)).map((x) => x.card), f.sort);
}
export async function workerDetail(u: User, workerId: string, d: Db = db()) {
  const [x] = await workerCards(u, d, workerId);
  if (!x) throw notFound();
  const conns = await d.select<Connection>('ks_connections', { worker_id: workerId, household_id: u.id });
  return { ...x.card, open_connection: conns.find((c) => !CLOSED.includes(c.status))?.id ?? null, reviews: await reviewsFor(workerId, d) };
}

// ---------------- connections (invitation → negotiation → agreement) ----------------
async function loadConn(u: User, id: string, d: Db): Promise<Connection> {
  const [c] = await d.select<Connection>('ks_connections', { id });
  if (!c || (c.worker_id !== u.id && c.household_id !== u.id)) throw notFound();
  return applyTime(c, d);
}
async function applyTime(c: Connection, d: Db): Promise<Connection> {
  let start: string | null = null;
  if (c.status === 'confirmed' && c.confirmed_version) [start] = (await d.select<AgreementVersion>('ks_agreement_versions', { connection_id: c.id, version: c.confirmed_version })).map((v) => v.terms.start_date);
  const next = timeTransition(c, start, today());
  if (!next) return c;
  const [x] = await d.update<Connection>('ks_connections', { id: c.id, rev: c.rev }, { status: next, rev: c.rev + 1, updated_at: nowIso(), history: [...c.history, { status: next, by: 'system', at: nowIso() }] });
  return x ?? c;
}

export async function createConnection(u: User, b: Record<string, unknown>, d: Db = db()) {
  let workerId: string, householdId: string, requirementId: string | null = null;
  if (u.role === 'household') {
    workerId = typeof b.worker_id === 'string' ? b.worker_id : '';
    householdId = u.id;
    if (typeof b.requirement_id === 'string' && b.requirement_id) {
      const [r] = await d.select<Requirement>('ks_requirements', { id: b.requirement_id, household_id: u.id });
      if (!r || reqState(r) !== 'published') throw bad('requirement_not_open');
      requirementId = r.id;
    }
    const [card] = await workerCards(u, d, workerId);
    if (!card) throw notFound(); // not discoverable, blocked, other env, or nonexistent
  } else {
    const [r] = await d.select<Requirement>('ks_requirements', { id: typeof b.requirement_id === 'string' ? b.requirement_id : '', env: u.env });
    if (!r || reqState(r) !== 'published') throw notFound();
    if ((await blockedPairs(u, d)).has(r.household_id)) throw notFound();
    workerId = u.id; householdId = r.household_id; requirementId = r.id;
  }
  const existing = await d.select<Connection>('ks_connections', { worker_id: workerId, household_id: householdId });
  const dup = existing.find((c) => OPEN.includes(c.status) && (c.requirement_id ?? null) === requirementId);
  if (dup) throw Object.assign(new HttpError(409, 'duplicate_invitation'), { id: dup.id });
  const status = u.role === 'household' ? 'invited' : 'interested';
  const c: Connection = { id: newId('cn'), worker_id: workerId, household_id: householdId, requirement_id: requirementId, availability_id: null, initiated_by: u.role, status, rev: 1, current_version: 0, confirmed_version: 0, history: [{ status, by: u.role, at: nowIso() }], env: u.env, created_at: nowIso(), updated_at: nowIso() };
  try { await d.insert('ks_connections', c); } catch (e) { if (e instanceof DbError && e.code === 'conflict') throw new HttpError(409, 'duplicate_invitation'); throw e; }
  const msg = text(b.message, 500);
  if (msg) await d.insert('ks_messages', { id: newId('ms'), connection_id: c.id, sender_role: u.role, text: msg, via: b.via === 'voice' ? 'voice' : 'text', env: u.env, created_at: nowIso() });
  await notify(u.role === 'household' ? workerId : householdId, u.env, status === 'invited' ? 'invite_received' : 'interest_received', { name: u.name }, `/connections/${c.id}`, d);
  await audit(u, `connection.${status}`, 'connection', c.id, { requirement_id: requirementId }, d);
  return c;
}

export async function listConnections(u: User, d: Db = db()) {
  const scope: Where = u.role === 'worker' ? { worker_id: u.id } : { household_id: u.id };
  const rows = await d.select<Connection>('ks_connections', scope, { order: 'updated_at', desc: true, limit: 200 });
  const conns = await Promise.all(rows.map((c) => applyTime(c, d)));
  if (!conns.length) return [];
  const reqIds = conns.map((c) => c.requirement_id).filter(Boolean) as string[];
  const [others, reqs, versions] = await Promise.all([
    d.select<User>('ks_users', { id: [...new Set(conns.map((c) => (u.role === 'worker' ? c.household_id : c.worker_id)))] }),
    reqIds.length ? d.select<Requirement>('ks_requirements', { id: reqIds }) : Promise.resolve([] as Requirement[]),
    d.select<AgreementVersion>('ks_agreement_versions', { connection_id: conns.map((c) => c.id) }),
  ]);
  return conns.map((c) => {
    const v = versions.filter((x) => x.connection_id === c.id).sort((a, b) => b.version - a.version)[0];
    const r = reqs.find((x) => x.id === c.requirement_id);
    const confirmed = c.confirmed_version ? versions.find((x) => x.connection_id === c.id && x.version === c.confirmed_version)?.terms ?? null : null;
    return { ...c, counterpart: others.find((o) => o.id === (u.role === 'worker' ? c.household_id : c.worker_id))?.name ?? '—', requirement: r ? { id: r.id, service: r.service, area: r.locality?.name ?? null } : null, latest: v ?? null, confirmed_terms: confirmed, awaiting_me: !!v && c.current_version > c.confirmed_version && !(u.role === 'worker' ? v.worker_confirmed_at : v.household_confirmed_at) };
  });
}

export async function connectionDetail(u: User, id: string, d: Db = db()) {
  const c = await loadConn(u, id, d);
  const revealed = c.confirmed_version > 0 && [...LIVE, 'completed'].includes(c.status); // precise location only after mutual confirmation
  // Independent reads in parallel: one round trip instead of nine (matters on a remote database during live demos).
  const [[w], [h], [hp], [wp], vs, messages, pays, reqs, ledgers] = await Promise.all([
    d.select<User>('ks_users', { id: c.worker_id }),
    d.select<User>('ks_users', { id: c.household_id }),
    d.select<HouseholdProfile>('ks_household_profiles', { id: c.household_id }),
    d.select<WorkerProfile>('ks_worker_profiles', { id: c.worker_id }),
    d.select<AgreementVersion>('ks_agreement_versions', { connection_id: c.id }),
    d.select<Message>('ks_messages', { connection_id: c.id }, { order: 'created_at' }),
    d.select<Payment>('ks_payments', { connection_id: c.id }, { order: 'created_at', desc: true }),
    c.requirement_id ? d.select<Requirement>('ks_requirements', { id: c.requirement_id }) : Promise.resolve([] as Requirement[]),
    revealed || c.status === 'cancelled' ? d.select<{ data: AppData }>('ks_ledgers', { id: c.worker_id }) : Promise.resolve([] as { data: AppData }[]),
  ]);
  const versions = vs.sort((a, b) => a.version - b.version);
  const payments = pays.map((p) => ({ ...p, idem_key: null }));
  const [req] = reqs;
  const work: WorkRecord[] = (ledgers[0]?.data.records ?? []).filter((r) => r.householdId === 'c-' + c.id).slice(0, 200);
  return {
    connection: c, me: u.role,
    worker: { id: w?.id, name: w?.name ?? '—', area: wp?.locality?.name ?? null, phone_verified: !!wp?.verification.phone_verified },
    household: { id: h?.id, name: h?.name ?? '—', area: hp?.locality?.name ?? null, work_location: revealed ? hp?.work_location ?? null : null },
    requirement: req ? { ...req, idem_key: null } : null,
    versions, messages, payments, work, balance: balance(work),
    unacknowledged: payments.filter((p) => !p.acknowledged_at).reduce((a, p) => a + p.amount, 0),
  };
}

function monthlyEstimate(t: Terms) {
  const perWeek = t.frequency === 'recurring' ? t.days.length : 1;
  const hrs = (Date.parse(`1970-01-01T${t.end_time}:00Z`) - Date.parse(`1970-01-01T${t.start_time}:00Z`)) / 3600_000;
  const m = t.pay_unit === 'month' ? t.pay_amount : t.pay_unit === 'day' || t.pay_unit === 'visit' ? t.pay_amount * perWeek * 4.33 : t.pay_amount * hrs * perWeek * 4.33;
  return Math.round(m);
}

export async function act(u: User, id: string, action: Action, b: Record<string, unknown>, d: Db = db()) {
  const c = await loadConn(u, id, d);
  if (typeof b.rev === 'number' && b.rev !== c.rev) throw new HttpError(409, 'stale'); // replayed/outdated screen
  const role = u.role;
  let version: AgreementVersion | undefined;
  if (action === 'confirm') [version] = await d.select<AgreementVersion>('ks_agreement_versions', { connection_id: c.id, version: c.current_version });
  const err = checkAction(c, role, action, { version: b.version as number, v: version });
  if (err) throw new HttpError(409, err);
  const at = nowIso();
  let status = nextStatus(c.status, action);
  const patch: Partial<Connection> = { rev: c.rev + 1, updated_at: at };
  const otherId = role === 'worker' ? c.household_id : c.worker_id;
  let kind = '';
  const params: Record<string, string | number> = { name: u.name };

  if (action === 'message') {
    const t = text(b.text, 1000);
    if (!t) throw bad('empty_message');
    await d.insert('ks_messages', { id: newId('ms'), connection_id: c.id, sender_role: role, text: t, via: b.via === 'voice' ? 'voice' : 'text', env: u.env, created_at: at });
    kind = 'message';
  } else if (action === 'propose') {
    const terms = validTerms(b.terms);
    if (!terms) throw bad('invalid_terms');
    const v = c.current_version + 1;
    try { await d.insert('ks_agreement_versions', { id: newId('av'), connection_id: c.id, version: v, terms, proposed_by: role, worker_confirmed_at: null, household_confirmed_at: null, env: u.env, created_at: at }); }
    catch (e) { if (e instanceof DbError && e.code === 'conflict') throw new HttpError(409, 'stale'); throw e; }
    patch.current_version = v;
    params.version = v;
    kind = 'proposal';
  } else if (action === 'confirm') {
    const field = role === 'worker' ? 'worker_confirmed_at' : 'household_confirmed_at';
    const [v] = await d.update<AgreementVersion>('ks_agreement_versions', { id: version!.id, [field]: null }, { [field]: at } as Partial<AgreementVersion>);
    if (!v) throw new HttpError(409, 'already_confirmed');
    const both = !!(v.worker_confirmed_at && v.household_confirmed_at);
    status = afterConfirm(c.status, both);
    params.version = v.version;
    kind = both ? 'confirmed_both' : 'confirmed_one';
    if (both) patch.confirmed_version = v.version;
  } else {
    kind = action === 'accept' ? 'accepted' : action === 'decline' ? 'declined' : action === 'withdraw' ? 'withdrawn' : action === 'complete' ? 'completed' : 'cancelled';
  }
  patch.status = status;
  if (status !== c.status || action === 'propose' || action === 'confirm') patch.history = [...c.history, { status: action === 'propose' ? 'proposed' : action === 'confirm' ? 'confirmed_by_' + role : status, by: role, at, ...(params.version ? { version: Number(params.version) } : {}) }];
  const [x] = await d.update<Connection>('ks_connections', { id: c.id, rev: c.rev }, patch);
  if (!x) throw new HttpError(409, 'stale');

  // Side effects are independent of each other: run them together (each is a round trip to the database).
  const selfNote = async () => {
    const [o] = await d.select<User>('ks_users', { id: role === 'worker' ? c.household_id : c.worker_id });
    await notify(u.id, u.env, kind, { name: o?.name ?? '', version: params.version }, `/connections/${c.id}`, d);
  };
  await Promise.all([
    kind === 'confirmed_both' ? onMutuallyConfirmed(x, d) : null,
    notify(otherId, u.env, kind, params, `/connections/${c.id}`, d),
    kind === 'confirmed_both' ? selfNote() : null,
    audit(u, `connection.${action}`, 'connection', c.id, { from: c.status, to: status, version: params.version ?? null }, d),
  ]);
  return x;
}

/** Both parties confirmed the same version: mirror it into the worker's ledger as a mutually confirmed agreement. */
async function onMutuallyConfirmed(c: Connection, d: Db) {
  const [v] = await d.select<AgreementVersion>('ks_agreement_versions', { connection_id: c.id, version: c.confirmed_version });
  const [h] = await d.select<User>('ks_users', { id: c.household_id });
  const [hp] = await d.select<HouseholdProfile>('ks_household_profiles', { id: c.household_id });
  const t = v.terms;
  const hid = 'c-' + c.id;
  await mutateLedger(c.worker_id, (l) => ({
    ...l,
    households: [...l.households.filter((x) => x.id !== hid), { id: hid, names: { te: h.name, hi: h.name, en: h.name }, area: hp?.locality?.name }],
    agreements: [{
      id: 'ag-' + c.id, householdId: hid, duties: t.duties, days: t.days, startTime: t.start_time, endTime: t.end_time, monthlySalary: monthlyEstimate(t), startDate: t.start_date,
      notes: `₹${t.pay_amount} / ${t.pay_unit}, paid ${t.pay_cadence.replace('_', ' ')}${t.trial_days ? `, ${t.trial_days}-day trial` : ''}. ${t.notes}`.trim(),
      status: 'active', acknowledgement: 'employer_acknowledged', connectionId: c.id, version: v.version,
    }, ...l.agreements.filter((a) => a.id !== 'ag-' + c.id)],
  }), d);
  if (c.requirement_id) await d.update('ks_requirements', { id: c.requirement_id, status: 'published' }, { status: 'fulfilled', updated_at: nowIso() });
}

// ---------------- payments ----------------
export async function recordPayment(u: User, id: string, b: Record<string, unknown>, d: Db = db()) {
  const c = await loadConn(u, id, d);
  if (!c.confirmed_version || ![...LIVE, 'completed'].includes(c.status)) throw new HttpError(409, 'invalid_state');
  const amount = ints(b.amount, 1, 500000), paidOn = dateOk(b.paid_on);
  if (!amount || !paidOn || paidOn > today()) throw bad('invalid_payment');
  const idem = typeof b.idem_key === 'string' && /^[\w-]{8,64}$/.test(b.idem_key) ? `${u.id}:${b.idem_key}` : null;
  if (idem) { const [dup] = await d.select<Payment>('ks_payments', { idem_key: idem }); if (dup) return dup; }
  const p: Payment = { id: newId('py'), connection_id: c.id, worker_id: c.worker_id, household_id: c.household_id, amount, paid_on: paidOn, recorded_by: u.role, acknowledged_at: null, applied_at: null, unallocated: 0, note: text(b.note, 200), idem_key: idem, env: u.env, created_at: nowIso() };
  // A worker's own entry updates her ledger immediately; a household's entry waits for the worker's acknowledgement.
  if (u.role === 'worker') { p.unallocated = await applyToLedger(c, amount, d); p.applied_at = nowIso(); }
  try { await d.insert('ks_payments', p); } catch (e) { if (e instanceof DbError && e.code === 'conflict' && idem) return (await d.select<Payment>('ks_payments', { idem_key: idem }))[0]; throw e; }
  await notify(u.role === 'worker' ? c.household_id : c.worker_id, u.env, 'payment_recorded', { name: u.name, amount }, `/connections/${c.id}`, d);
  await audit(u, 'payment.record', 'payment', p.id, { amount, connection_id: c.id }, d);
  return { ...p, idem_key: null };
}
async function applyToLedger(c: Connection, amount: number, d: Db) {
  let left = 0;
  await mutateLedger(c.worker_id, (l) => { const r = allocatePayment(l.records, 'c-' + c.id, amount); left = r.unallocated; return { ...l, records: r.records }; }, d);
  return left;
}
export async function acknowledgePayment(u: User, id: string, paymentId: string, d: Db = db()) {
  const c = await loadConn(u, id, d);
  const [p] = await d.select<Payment>('ks_payments', { id: paymentId, connection_id: c.id });
  if (!p) throw notFound();
  if (p.recorded_by === u.role) throw new HttpError(409, 'cannot_acknowledge_own');
  if (p.acknowledged_at) throw new HttpError(409, 'already_acknowledged');
  const patch: Partial<Payment> = { acknowledged_at: nowIso() };
  const [x] = await d.update<Payment>('ks_payments', { id: p.id, acknowledged_at: null }, patch);
  if (!x) throw new HttpError(409, 'already_acknowledged');
  if (u.role === 'worker' && !p.applied_at) {
    const left = await applyToLedger(c, p.amount, d);
    await d.update('ks_payments', { id: p.id }, { applied_at: nowIso(), unallocated: left });
  }
  await notify(other(u.role) === 'worker' ? c.worker_id : c.household_id, u.env, 'payment_acknowledged', { name: u.name, amount: p.amount }, `/connections/${c.id}`, d);
  await audit(u, 'payment.acknowledge', 'payment', p.id, {}, d);
  return { ok: true };
}
/** Household acknowledges a worker-logged work record of their arrangement (provenance, not payment). */
export async function acknowledgeWork(u: User, id: string, recordId: string, d: Db = db()) {
  const c = await loadConn(u, id, d);
  if (u.role !== 'household') throw new HttpError(403, 'wrong_role');
  let found = false;
  await mutateLedger(c.worker_id, (l) => ({ ...l, records: l.records.map((r) => (r.id === recordId && r.householdId === 'c-' + c.id ? ((found = true), { ...r, householdAckAt: r.householdAckAt ?? nowIso() }) : r)) }), d);
  if (!found) throw notFound();
  return { ok: true };
}

// ---------------- data for Ask KaamSakshi ----------------
/** The authoritative, account-scoped dataset the Q&A engine reads. Households see only work linked to their own arrangements. */
export async function askData(u: User, d: Db = db()): Promise<AppData> {
  const { data } = await getLedger(u, d);
  if (u.role === 'worker') return data;
  const conns = (await d.select<Connection>('ks_connections', { household_id: u.id })).filter((c) => c.confirmed_version > 0);
  const workers = conns.length ? await d.select<User>('ks_users', { id: conns.map((c) => c.worker_id) }) : [];
  const links = [];
  for (const c of conns) {
    const [l] = await d.select<{ data: AppData }>('ks_ledgers', { id: c.worker_id });
    links.push({ workerName: workers.find((w) => w.id === c.worker_id)?.name ?? '—', connectionId: c.id, records: (l?.data.records ?? []).filter((r) => r.householdId === 'c-' + c.id) });
  }
  return householdView(data, links);
}

/** Household dashboard numbers (deterministic). */
export async function householdSummary(u: User, d: Db = db()) {
  const view = await askData(u, d);
  const ym = today().slice(0, 7);
  const month = view.records.filter((r) => r.date.startsWith(ym));
  return { all: balance(view.records), month: balance(month), workers: view.households.length };
}


// ---------------- reviews & feedback (only after a completed arrangement) ----------------
/** Public reviews about one person, newest first, with the author's display name only. */
export async function reviewsFor(targetId: string, d: Db = db()) {
  const rs = (await d.select<Review>('ks_reviews', { target_id: targetId }, { order: 'created_at', desc: true, limit: 20 }));
  const authors = rs.length ? await d.select<User>('ks_users', { id: [...new Set(rs.map((r) => r.author_id))] }) : [];
  return rs.map((r) => ({ ...r, author_name: authors.find((a) => a.id === r.author_id)?.name ?? '—' }));
}
export async function createReview(u: User, id: string, b: Record<string, unknown>, d: Db = db()) {
  const c = await loadConn(u, id, d);
  if (c.status !== 'completed') throw new HttpError(409, 'not_completed'); // feedback only after the work is finished
  const rating = ints(b.rating, 1, 5);
  const body = text(b.text, 300);
  if (!rating) throw bad('rating_required');
  const aspects: Record<string, number> = {};
  if (b.aspects && typeof b.aspects === 'object') for (const k of ASPECTS) { const v = ints((b.aspects as Record<string, unknown>)[k], 1, 5); if (v) aspects[k] = v; }
  const target = u.role === 'worker' ? c.household_id : c.worker_id;
  const r: Review = { id: newId('rv'), connection_id: c.id, author_id: u.id, author_role: u.role, target_id: target, rating, aspects, text: body, response: null, response_at: null, env: u.env, created_at: nowIso() };
  try { await d.insert('ks_reviews', r); } catch (e) { if (e instanceof DbError && e.code === 'conflict') throw new HttpError(409, 'already_reviewed'); throw e; }
  await notify(target, u.env, 'review_received', { name: u.name, rating }, `/deals/${c.id}`, d);
  await audit(u, 'review.create', 'review', r.id, { connection_id: c.id, rating }, d);
  return r;
}
export async function respondReview(u: User, reviewId: string, b: Record<string, unknown>, d: Db = db()) {
  const [r] = await d.select<Review>('ks_reviews', { id: reviewId, target_id: u.id });
  if (!r) throw notFound();
  const t = text(b.text, 300);
  if (!t) throw bad('empty_message');
  const [x] = await d.update<Review>('ks_reviews', { id: r.id, response: null }, { response: t, response_at: nowIso() });
  if (!x) throw new HttpError(409, 'already_responded');
  return x;
}
/** My review dashboard: completed arrangements still waiting for my review, reviews I wrote, and reviews about me. */
export async function myReviews(u: User, d: Db = db()) {
  const scope: Where = u.role === 'worker' ? { worker_id: u.id } : { household_id: u.id };
  const done = (await d.select<Connection>('ks_connections', scope)).filter((c) => c.status === 'completed');
  const written = await d.select<Review>('ks_reviews', { author_id: u.id }, { order: 'created_at', desc: true });
  const others = done.length ? await d.select<User>('ks_users', { id: done.map((c) => (u.role === 'worker' ? c.household_id : c.worker_id)) }) : [];
  const name = (id: string) => others.find((o) => o.id === id)?.name ?? '—';
  const otherOf = (c: Connection) => (u.role === 'worker' ? c.household_id : c.worker_id);
  const received = await reviewsFor(u.id, d);
  return {
    pending: done.filter((c) => !written.some((w) => w.connection_id === c.id)).map((c) => ({ connection_id: c.id, name: name(otherOf(c)), completed_at: c.updated_at })),
    written: written.map((w) => ({ ...w, target_name: name(w.target_id) })),
    received, summary: ratingOf(received),
  };
}

// ---------------- live sync: a tiny "has anything changed for me?" stamp, polled every ~2 s by signed-in devices ----------------
/**
 * Cheap change detector so two phones see each other's actions within seconds without websockets.
 * Covers: my conversations (every action bumps rev), my notifications, my ledger (worker), and the shared discovery feeds.
 * ponytail: polling, not push. Swap for Supabase Realtime if device count grows beyond a demo.
 */
export async function pulse(u: User, d: Db = db()) {
  const scope: Where = u.role === 'worker' ? { worker_id: u.id } : { household_id: u.id };
  const [conns, notes, ledger, reqs, avail] = await Promise.all([
    d.select<{ id: string; rev: number }>('ks_connections', scope, { columns: ['id', 'rev'], limit: 500 }),
    d.select<Notification>('ks_notifications', { user_id: u.id }, { order: 'created_at', desc: true, limit: 30, columns: ['id', 'kind', 'params', 'link', 'read_at', 'created_at'] }),
    u.role === 'worker' ? d.select<{ rev: number }>('ks_ledgers', { id: u.id }, { columns: ['rev'] }) : Promise.resolve([]),
    d.select<{ id: string; updated_at: string }>('ks_requirements', { env: u.env }, { order: 'updated_at', desc: true, limit: 1, columns: ['id', 'updated_at'] }),
    d.select<{ id: string; updated_at: string }>('ks_availability', { env: u.env }, { order: 'updated_at', desc: true, limit: 1, columns: ['id', 'updated_at'] }),
  ]);
  const connSig = conns.map((c) => `${c.id}:${c.rev}`).sort().join(',');
  const unread = notes.filter((n) => !n.read_at).length;
  const ledgerRev = (ledger[0] as { rev: number } | undefined)?.rev ?? null;
  const stamp = [conns.length, connSig.length, hashStr(connSig), notes[0]?.id ?? '', unread, ledgerRev ?? '', reqs[0]?.updated_at ?? '', avail[0]?.updated_at ?? ''].join('|');
  return { stamp, unread, ledgerRev, latest: notes[0] ?? null };
}
function hashStr(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }
