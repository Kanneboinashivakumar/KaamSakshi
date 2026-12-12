// Server-side persistence for accounts & the marketplace. Two interchangeable backends:
//  • Supabase Postgres via PostgREST (when SUPABASE_URL + a service key are set) — used on Vercel.
//  • Local JSON file (default) — keeps `docker compose up` and keyless demos working with zero setup.
// Never import this from client components: it reads service credentials.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

export type Row = { id: string };
export type Any = Record<string, unknown> & Row;
export type Where = Record<string, string | number | boolean | null | (string | number)[]>;
export interface Opts { order?: string; desc?: boolean; limit?: number; columns?: string[] }

export const TABLES = [
  'ks_users', 'ks_sessions', 'ks_otps', 'ks_ledgers', 'ks_worker_profiles', 'ks_household_profiles', 'ks_availability',
  'ks_requirements', 'ks_connections', 'ks_agreement_versions', 'ks_messages', 'ks_payments', 'ks_notifications',
  'ks_reports', 'ks_audit', 'ks_geocache', 'ks_reviews',
] as const;
export type Table = (typeof TABLES)[number];

/** Unique constraints mirrored from the SQL migration so the local backend behaves the same. */
const UNIQUE: Partial<Record<Table, string[][]>> = {
  ks_users: [['phone'], ['demo_login_id'], ['email']],
  ks_agreement_versions: [['connection_id', 'version']],
  ks_requirements: [['idem_key']],
  ks_payments: [['idem_key']],
  ks_reviews: [['connection_id', 'author_id']],
};

export class DbError extends Error {
  code: 'conflict' | 'unavailable' | 'bad';
  constructor(code: 'conflict' | 'unavailable' | 'bad', msg: string) { super(msg); this.code = code; }
}

export interface Db {
  kind: 'supabase' | 'local';
  select<T extends object = Any>(t: Table, where?: Where, o?: Opts): Promise<T[]>;
  insert<T extends object>(t: Table, row: T): Promise<T>;
  /** Conditional update: only rows matching `where` change. Returns changed rows (empty ⇒ stale/absent). */
  update<T extends object = Any>(t: Table, where: Where, patch: Partial<T> | Record<string, unknown>): Promise<T[]>;
  remove(t: Table, where: Where): Promise<number>;
}

const matches = (row: Record<string, unknown>, where: Where = {}) =>
  Object.entries(where).every(([k, v]) =>
    Array.isArray(v) ? v.includes(row[k] as string) : v === null ? row[k] == null : row[k] === v);

// ---------------- local JSON backend ----------------
function localDb(): Db {
  const candidates = [process.env.KS_DATA_FILE, join(process.cwd(), '.data', 'kaamsakshi-db.json'), join(tmpdir(), 'kaamsakshi-db.json')].filter(Boolean) as string[];
  let file = '';
  let mem: Record<string, Any[]> = {};
  for (const f of candidates) {
    try {
      mkdirSync(dirname(f), { recursive: true });
      try { mem = JSON.parse(readFileSync(f, 'utf8')); } catch { writeFileSync(f, '{}'); }
      file = f;
      break;
    } catch { /* not writable — try next */ }
  }
  const save = () => {
    if (!file) return; // ponytail: memory-only if no writable path; data lasts for the process lifetime
    writeFileSync(file + '.tmp', JSON.stringify(mem));
    renameSync(file + '.tmp', file); // atomic replace
  };
  const tbl = (t: Table) => (mem[t] ??= []);
  const clone = <T,>(x: T): T => structuredClone(x);
  const checkUnique = (t: Table, row: Any, ignoreId?: string) => {
    for (const cols of UNIQUE[t] ?? []) {
      if (cols.some((c) => row[c] == null)) continue;
      if (tbl(t).some((r) => r.id !== ignoreId && cols.every((c) => r[c] === row[c]))) throw new DbError('conflict', `${t} duplicate ${cols.join(',')}`);
    }
  };
  return {
    kind: 'local',
    async select(t, where, o = {}) {
      let rows = tbl(t).filter((r) => matches(r, where));
      if (o.order) {
        const k = o.order;
        rows = [...rows].sort((a, b) => String(a[k] ?? '').localeCompare(String(b[k] ?? '')) * (o.desc ? -1 : 1));
      }
      if (o.limit) rows = rows.slice(0, o.limit);
      return clone(rows) as never;
    },
    async insert(t, row) {
      if (tbl(t).some((r) => r.id === (row as unknown as Any).id)) throw new DbError('conflict', `${t} duplicate id`);
      checkUnique(t, row as unknown as Any);
      tbl(t).push(clone(row) as unknown as Any);
      save();
      return clone(row);
    },
    async update(t, where, patch) {
      const hit = tbl(t).filter((r) => matches(r, where));
      for (const r of hit) checkUnique(t, { ...r, ...patch } as Any, r.id);
      for (const r of hit) Object.assign(r, clone(patch));
      if (hit.length) save();
      return clone(hit) as never;
    },
    async remove(t, where) {
      const before = tbl(t).length;
      mem[t] = tbl(t).filter((r) => !matches(r, where));
      if (mem[t].length !== before) save();
      return before - mem[t].length;
    },
  };
}

// ---------------- Supabase (PostgREST) backend ----------------
function supabaseDb(url: string, key: string): Db {
  const base = url.replace(/\/$/, '') + '/rest/v1/';
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`; // legacy JWT keys; sb_secret_* keys use apikey only
  const q = (where: Where = {}, o: Opts = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(where)) {
      if (Array.isArray(v)) p.append(k, `in.(${v.map((x) => `"${String(x).replace(/"/g, '')}"`).join(',')})`);
      else if (v === null) p.append(k, 'is.null');
      else p.append(k, `eq.${v}`);
    }
    if (o.order) p.append('order', `${o.order}.${o.desc ? 'desc' : 'asc'}`);
    if (o.limit) p.append('limit', String(o.limit));
    if (o.columns) p.append('select', o.columns.join(','));
    return p.toString();
  };
  const call = async (method: string, path: string, body?: unknown, prefer?: string) => {
    let res: Response;
    try {
      res = await fetch(base + path, { method, headers: { ...headers, ...(prefer ? { Prefer: prefer } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10_000), cache: 'no-store' });
    } catch (e) {
      throw new DbError('unavailable', `database unreachable: ${String(e).slice(0, 120)}`);
    }
    if (res.status === 409) throw new DbError('conflict', 'duplicate');
    if (!res.ok) throw new DbError(res.status >= 500 || res.status === 404 ? 'unavailable' : 'bad', `db ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.status === 204 ? [] : res.json();
  };
  return {
    kind: 'supabase',
    select: (t, where, o) => call('GET', `${t}?${q(where, o)}`),
    insert: async (t, row) => (await call('POST', t, row, 'return=representation'))[0],
    update: (t, where, patch) => call('PATCH', `${t}?${q(where)}`, patch, 'return=representation'),
    remove: async (t, where) => (await call('DELETE', `${t}?${q(where)}`, undefined, 'return=representation')).length,
  };
}

const g = globalThis as unknown as { __ksDb?: Db };
export function db(): Db {
  if (g.__ksDb) return g.__ksDb;
  const url = process.env.SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim();
  g.__ksDb = url && key && !key.startsWith('your_') ? supabaseDb(url, key) : localDb();
  return g.__ksDb;
}
/** Tests use an isolated local file. */
export function useLocalDb(file: string) {
  process.env.KS_DATA_FILE = file;
  g.__ksDb = localDb();
  return g.__ksDb;
}

export const nowIso = () => new Date().toISOString();
export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
