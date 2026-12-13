// Accounts, phone OTP and sessions. Server-only (uses node:crypto + service DB credentials).
import { createHash, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { db, newId, nowIso, type Db } from './db.ts';
import type { Role, User } from './market.ts';
import type { Lang } from './data.ts';

export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) { super(code); this.status = status; this.code = code; }
}

/**
 * Demo access (one-tap demo accounts + on-screen OTP) is a configuration switch, never on by accident in production:
 * KS_DEMO_MODE=true enables it; unset means enabled only for `next dev`.
 */
export function demoMode() {
  const v = process.env.KS_DEMO_MODE?.trim().toLowerCase();
  if (v === 'true' || v === '1') return true;
  if (v === 'false' || v === '0') return false;
  return process.env.NODE_ENV !== 'production';
}
export const smsConfigured = () => !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const safeEq = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// ---------------- rate limiting ----------------
// ponytail: per-process memory window. On multi-instance hosting each instance limits separately; OTP limits are ALSO enforced in the DB below.
const hits = new Map<string, number[]>();
export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) throw new HttpError(429, 'rate_limited');
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
}
export const clientIp = (req: Request) => (req.headers.get('x-forwarded-for')?.split(',')[0] || req.headers.get('x-real-ip') || 'local').trim();

/** CSRF defence for cookie-authenticated mutations: the browser's Origin must match our host. */
export function checkOrigin(req: Request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  const origin = req.headers.get('origin');
  if (!origin) return; // non-browser clients (tests, curl) send no Origin; SameSite=Lax cookies already block cross-site form posts
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  try { if (new URL(origin).host === host) return; } catch { /* fallthrough */ }
  throw new HttpError(403, 'bad_origin');
}

// ---------------- phone + OTP ----------------
/** Indian mobile numbers only → +91XXXXXXXXXX, else null. */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const d = raw.replace(/[\s\-()]/g, '').replace(/^(\+91|0091|91(?=\d{10}$)|0(?=\d{10}$))/, '');
  return /^[6-9]\d{9}$/.test(d) ? `+91${d}` : null;
}
export const OTP_TTL_MS = 5 * 60_000;
export const OTP_COOLDOWN_MS = 30_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_PER_HOUR = 5;
/** Salt prefix marking a code that was shown on screen instead of delivered by SMS. */
const SCREEN = 'screen:';
const phoneKey = (phone: string) => sha256('ks-phone:' + phone);
const codeHash = (code: string, salt: string) => sha256(`${salt}:${code}`);

async function sendSms(phone: string, text: string) {
  // Twilio Messages API. Implemented to spec but NOT exercised in tests (no credentials in this project).
  const sid = process.env.TWILIO_ACCOUNT_SID!, tok = process.env.TWILIO_AUTH_TOKEN!;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: phone, From: process.env.TWILIO_FROM!, Body: text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { code?: number };
    // Log only Twilio's status and error code (e.g. 20003 = wrong credentials, 21608 = unverified number on trial) — never the number or text.
    console.error('sms failed: http', res.status, 'twilio code', j.code ?? 'n/a');
    throw new HttpError(502, 'sms_failed');
  }
}

/**
 * Always answers the same way whether or not the number is registered (no account enumeration).
 * In demo mode the code is returned to the client for on-screen display instead of being sent by SMS.
 */
export async function requestOtp(rawPhone: unknown, ip: string, d: Db = db()): Promise<{ cooldownSec: number; devCode?: string; delivery: 'sms' | 'screen' }> {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new HttpError(400, 'invalid_phone');
  rateLimit('otp-ip:' + ip, 20, 3600_000);
  const ph = phoneKey(phone);
  const recent = await d.select<{ id: string; created_at: string }>('ks_otps', { phone_hash: ph }, { order: 'created_at', desc: true, limit: OTP_MAX_PER_HOUR + 1 });
  const now = Date.now();
  if (recent[0] && now - Date.parse(recent[0].created_at) < OTP_COOLDOWN_MS) throw new HttpError(429, 'otp_cooldown');
  if (recent.filter((r) => now - Date.parse(r.created_at) < 3600_000).length >= OTP_MAX_PER_HOUR) throw new HttpError(429, 'rate_limited');
  const demo = demoMode();
  if (!demo && !smsConfigured()) throw new HttpError(503, 'sms_not_configured');
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const salt = randomBytes(12).toString('hex');
  await d.insert('ks_otps', { id: newId('otp'), phone_hash: ph, code_hash: codeHash(code, salt), salt, attempts: 0, expires_at: new Date(now + OTP_TTL_MS).toISOString(), verified_at: null, consumed_at: null, created_at: nowIso() });
  // Real SMS whenever Twilio is configured (even in evaluation builds); the on-screen code is only a fallback when no SMS provider exists.
  if (smsConfigured()) {
    try {
      await sendSms(phone, `Your KaamSakshi code is ${code}. It expires in 5 minutes. Do not share it.`);
      return { cooldownSec: 30, delivery: 'sms' };
    } catch (e) {
      if (!demo) { await d.remove('ks_otps', { phone_hash: ph, code_hash: codeHash(code, salt) }); throw e; } // real builds: fail, and don't burn the cooldown
      // Evaluation builds: SMS couldn't be delivered (e.g. a trial account) → fall back to the on-screen code below.
    }
  }
  // On-screen codes prove nothing about owning the number: remember that, so the account is NOT marked "phone verified".
  await d.update('ks_otps', { phone_hash: ph, code_hash: codeHash(code, salt) }, { salt: SCREEN + salt, code_hash: codeHash(code, SCREEN + salt) });
  return { cooldownSec: 30, devCode: code, delivery: 'screen' };
}

/** Verifies the latest code. Success ⇒ existing user (log in) or a short-lived signup ticket bound to the verified phone. */
export async function verifyOtp(rawPhone: unknown, rawCode: unknown, ip: string, d: Db = db()): Promise<{ user: User } | { ticket: string }> {
  const phone = normalizePhone(rawPhone);
  const code = typeof rawCode === 'string' ? rawCode.trim() : '';
  if (!phone || !/^\d{6}$/.test(code)) throw new HttpError(400, 'invalid_code');
  rateLimit('otp-verify-ip:' + ip, 30, 15 * 60_000);
  const [otp] = await d.select<{ id: string; code_hash: string; salt: string; attempts: number; expires_at: string; verified_at: string | null; consumed_at: string | null }>('ks_otps', { phone_hash: phoneKey(phone) }, { order: 'created_at', desc: true, limit: 1 });
  if (!otp || otp.verified_at || otp.consumed_at || Date.parse(otp.expires_at) < Date.now() || otp.attempts >= OTP_MAX_ATTEMPTS) throw new HttpError(400, 'invalid_code');
  // Count the attempt first (conditional on the old count) so parallel guesses can't exceed the limit.
  const bumped = await d.update('ks_otps', { id: otp.id, attempts: otp.attempts }, { attempts: otp.attempts + 1 });
  if (!bumped.length) throw new HttpError(400, 'invalid_code');
  if (!safeEq(codeHash(code, otp.salt), otp.code_hash)) throw new HttpError(400, 'invalid_code');
  const [user] = await d.select<User>('ks_users', { phone, deleted_at: null });
  if (user) {
    await d.update('ks_otps', { id: otp.id }, { verified_at: nowIso(), consumed_at: nowIso() });
    return { user };
  }
  await d.update('ks_otps', { id: otp.id }, { verified_at: nowIso() });
  return { ticket: otp.id };
}

/** Signup ticket = a verified, unconsumed OTP row for this phone, at most 10 minutes old. Single use. */
/** Returns the verified phone and whether ownership was proven by SMS (on-screen evaluation codes are not proof). */
export async function consumeTicketDetail(ticket: unknown, rawPhone: unknown, d: Db = db()): Promise<{ phone: string; proven: boolean }> {
  const [otp] = typeof ticket === 'string' ? await d.select<{ salt: string }>('ks_otps', { id: ticket }) : [];
  const phone = await consumeTicket(ticket, rawPhone, d);
  return { phone, proven: !otp?.salt.startsWith(SCREEN) };
}
export async function consumeTicket(ticket: unknown, rawPhone: unknown, d: Db = db()): Promise<string> {
  const phone = normalizePhone(rawPhone);
  if (typeof ticket !== 'string' || !phone) throw new HttpError(400, 'invalid_ticket');
  const [otp] = await d.select<{ id: string; phone_hash: string; verified_at: string | null; consumed_at: string | null }>('ks_otps', { id: ticket });
  if (!otp || otp.phone_hash !== phoneKey(phone) || !otp.verified_at || otp.consumed_at || Date.now() - Date.parse(otp.verified_at) > 10 * 60_000) throw new HttpError(400, 'invalid_ticket');
  const used = await d.update('ks_otps', { id: ticket, consumed_at: null }, { consumed_at: nowIso() });
  if (!used.length) throw new HttpError(400, 'invalid_ticket');
  return phone;
}

// ---------------- sessions ----------------
export const SESSION_COOKIE = 'ks_session';
export const SESSION_TTL_MS = 7 * 24 * 3600_000;

export async function createSession(userId: string, d: Db = db()) {
  const token = randomBytes(32).toString('base64url');
  await d.insert('ks_sessions', { id: sha256(token), user_id: userId, created_at: nowIso(), expires_at: new Date(Date.now() + SESSION_TTL_MS).toISOString() });
  return token;
}
const readCookie = (req: Request, name: string) => req.headers.get('cookie')?.split(/;\s*/).find((c) => c.startsWith(name + '='))?.slice(name.length + 1) ?? null;
/**
 * Per-tab sessions: a tab that signed in sends its own token as `X-KS-Session`, so two accounts can be open side by side
 * in one browser. The header wins over the shared cookie. Custom headers can't be sent cross-site, so this path is CSRF-safe.
 */
const sessionToken = (req: Request) => {
  const h = req.headers.get('x-ks-session');
  return h && /^[\w-]{20,100}$/.test(h) ? h : readCookie(req, SESSION_COOKIE);
};

// Every request (including the 2-second live-sync check) needs the signed-in user. Two database round trips each time is
// most of the latency on a remote database, so remember the answer briefly.
// ponytail: per-instance memory, 15 s. Logout/account changes clear it here; another server instance may honour a
// just-revoked session for at most 15 s. Use a shared cache (e.g. Redis) if that window ever matters.
const SESSION_CACHE_MS = 15_000;
const sessionCache = new Map<string, { user: User; until: number; expires: number }>();
export function forgetUser(userId: string) { for (const [k, v] of sessionCache) if (v.user.id === userId) sessionCache.delete(k); }

export async function sessionUser(req: Request, d: Db = db()): Promise<User | null> {
  const token = sessionToken(req);
  if (!token || token.length > 100) return null;
  const key = sha256(token), now = Date.now();
  const hit = sessionCache.get(key);
  if (hit && hit.until > now && hit.expires > now) return hit.user;
  const [s] = await d.select<{ id: string; user_id: string; expires_at: string }>('ks_sessions', { id: key });
  if (!s) { sessionCache.delete(key); return null; }
  if (Date.parse(s.expires_at) < now) { sessionCache.delete(key); await d.remove('ks_sessions', { id: s.id }); return null; }
  const [u] = await d.select<User>('ks_users', { id: s.user_id, deleted_at: null });
  if (!u) return null;
  if (sessionCache.size > 5000) sessionCache.clear();
  sessionCache.set(key, { user: u, until: now + SESSION_CACHE_MS, expires: Date.parse(s.expires_at) });
  return u;
}
export async function destroySession(req: Request, d: Db = db()) {
  const token = sessionToken(req);
  if (token) { sessionCache.delete(sha256(token)); await d.remove('ks_sessions', { id: sha256(token) }); }
}
export function sessionCookie(req: Request, token: string | null) {
  const secure = new URL(req.url).protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
  const base = `${SESSION_COOKIE}=${token ?? ''}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
  return token ? `${base}; Max-Age=${SESSION_TTL_MS / 1000}` : `${base}; Max-Age=0`;
}

/** Route guard: authenticated user, optionally of a given role. */
export async function requireUser(req: Request, role?: Role, d: Db = db()): Promise<User> {
  checkOrigin(req);
  const u = await sessionUser(req, d);
  if (!u) throw new HttpError(401, 'unauthenticated');
  if (role && u.role !== role) throw new HttpError(403, 'wrong_role');
  return u;
}

export const cleanName = (v: unknown) => (typeof v === 'string' ? v.replace(/[<>{}\u0000-\u001f]/g, '').trim().slice(0, 60) : '');
export const cleanLang = (v: unknown): Lang => (v === 'te' || v === 'hi' || v === 'en' ? v : 'te');

// ---------------- password sign-in for prepared showcase accounts ----------------
/**
 * Prepared evaluation accounts sign in with a username + one shared password set in the environment
 * (KS_SHOWCASE_PASSWORD, ≥ 8 chars). Disabled unless demo mode is on AND the password is configured.
 * Same response for unknown user and wrong password; limited per IP and per username.
 */
export function showcasePasswordOk(given: unknown): boolean {
  const secret = process.env.KS_SHOWCASE_PASSWORD ?? '';
  if (!demoMode() || secret.length < 8 || typeof given !== 'string' || given.length > 200) return false;
  return safeEq(sha256('pw:' + given), sha256('pw:' + secret));
}
export const passwordLoginEnabled = () => demoMode() && (process.env.KS_SHOWCASE_PASSWORD ?? '').length >= 8;
export function passwordAttempt(username: string, ip: string) {
  rateLimit('pw-ip:' + ip, 60, 15 * 60_000);
  rateLimit('pw-user:' + username.toLowerCase(), 8, 15 * 60_000);
}

// ---------------- account passwords (mobile or email + password) ----------------
const scrypt = (pw: string, salt: string, len: number, opts: { N: number; r: number; p: number; maxmem: number }) =>
  new Promise<Buffer>((res, rej) => scryptCb(pw, salt, len, opts, (e, k) => (e ? rej(e) : res(k))));
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SEP = '$';
// Same work for unknown accounts, so response time doesn't reveal whether an account exists.
const DUMMY = ['scrypt', '16384', '8', '1', 'AAAAAAAAAAAAAAAAAAAAAA', 'AAAA'].join(SEP);

/** scrypt (memory-hard) with a per-user random salt; stored as scrypt|N|r|p|salt|hash joined by SEP. */
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16).toString('base64url');
  const key = await scrypt(pw.normalize('NFKC'), salt, 64, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt, key.toString('base64url')].join(SEP);
}
export async function verifyPassword(pw: string, stored: string | null | undefined): Promise<boolean> {
  const parts = (stored ?? DUMMY).split(SEP);
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, salt, hash] = parts;
  const key = await scrypt(pw.normalize('NFKC'), salt, 64, { N: Number(N), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem });
  const want = Buffer.from(hash, 'base64url');
  return !!stored && want.length === key.length && timingSafeEqual(want, key);
}
/** At least 8 characters with a letter and a number; at most 128. */
export function passwordProblem(pw: unknown): string | null {
  if (typeof pw !== 'string' || pw.length < 8 || pw.length > 128) return 'weak_password';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'weak_password';
  return null;
}
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : null;
}
/** Finds an account by mobile or email for password sign-in. */
export async function findByIdentifier(raw: unknown, d: Db = db()): Promise<User | null> {
  const email = normalizeEmail(raw);
  if (email) return (await d.select<User>('ks_users', { email, deleted_at: null }))[0] ?? null;
  const phone = normalizePhone(raw);
  if (phone) return (await d.select<User>('ks_users', { phone, deleted_at: null }))[0] ?? null;
  return null;
}
