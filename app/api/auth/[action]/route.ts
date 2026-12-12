import {
  checkOrigin, clientIp, cleanLang, cleanName, consumeTicketDetail, createSession, demoMode, destroySession, findByIdentifier, forgetUser, hashPassword, HttpError, normalizeEmail, normalizePhone, passwordProblem, rateLimit, requestOtp, sessionCookie, sessionUser, smsConfigured, verifyOtp, verifyPassword,
} from '@/lib/auth';
import { db } from '@/lib/db';
import { body, handle } from '@/lib/http';
import { createAccount, getMyProfile } from '@/lib/marketplace';
import { ensureSpace, resolveShowcase } from '@/lib/demo-seed';
import { passwordAttempt, showcasePasswordOk } from '@/lib/auth';
import type { User } from '@/lib/market';

// First demo sign-in seeds the demo world (~120 rows); give it room on serverless hosts.
export const maxDuration = 60;

const publicUser = (u: User) => ({ id: u.id, role: u.role, name: u.name, lang: u.lang, env: u.env, phone_verified: u.phone_verified, has_password: !!u.password_hash, phone: u.phone ? u.phone.slice(0, 3) + ' •••••' + u.phone.slice(-4) : null });

/** Profile complete = locality set (and at least one skill for workers). Used for routing after sign-in and on every visit. */
async function onboarded(u: User) {
  const prof = (await getMyProfile(u).catch(() => null)) as { locality?: unknown; skills?: unknown[] } | null;
  return !!prof?.locality && (u.role === 'household' || !!prof.skills?.length);
}

async function signedIn(req: Request, u: User) {
  const token = await createSession(u.id);
  // `token` lets this tab keep its own session (see X-KS-Session); the cookie still covers new tabs.
  return new Response(JSON.stringify({ user: { ...publicUser(u), onboarded: await onboarded(u) }, token }), { headers: { 'Content-Type': 'application/json', 'Set-Cookie': sessionCookie(req, token), 'Cache-Control': 'no-store' } });
}

export async function GET(req: Request, { params }: { params: Promise<{ action: string }> }) {
  return handle(async () => {
    const { action } = await params;
    if (action !== 'me') throw new HttpError(404, 'not_found');
    const u = await sessionUser(req).catch(() => null);
    return { user: u ? { ...publicUser(u), onboarded: await onboarded(u) } : null, passwordLogin: true, demoMode: demoMode(), sms: smsConfigured(), backend: db().kind };
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  return handle(async () => {
    checkOrigin(req);
    const { action } = await params;
    const ip = clientIp(req);
    if (action === 'logout') {
      await destroySession(req);
      return new Response('{"ok":true}', { headers: { 'Content-Type': 'application/json', 'Set-Cookie': sessionCookie(req, null) } });
    }
    const b = await body(req, 5000);
    if (action === 'otp-request') return requestOtp(b.phone, ip);
    if (action === 'otp-verify') {
      const r = await verifyOtp(b.phone, b.code, ip);
      return 'user' in r ? signedIn(req, r.user) : { needsSignup: true, ticket: r.ticket };
    }
    if (action === 'signup') {
      const name = cleanName(b.name);
      const role = b.role === 'household' ? 'household' : b.role === 'worker' ? 'worker' : null;
      if (!name || !role) throw new HttpError(400, 'invalid_signup');
      const { phone, proven } = await consumeTicketDetail(b.ticket, b.phone);
      return signedIn(req, await createAccount({ role, name, lang: cleanLang(b.lang), phone, env: 'live', phoneProven: proven }));
    }
    if (action === 'password') {
      // One box: mobile number, email, or a prepared username. Same error for "no such account" and "wrong password".
      const id = typeof b.username === 'string' ? b.username.trim().slice(0, 254) : '';
      const pw = typeof b.password === 'string' ? b.password : '';
      passwordAttempt(id, ip);
      const acc = resolveShowcase(id);
      if (acc) {
        if (!showcasePasswordOk(pw)) throw new HttpError(401, 'invalid_login');
        await ensureSpace(acc.k);
        const [u] = await db().select<User>('ks_users', { id: acc.id });
        if (!u) throw new HttpError(503, 'records_unavailable');
        return signedIn(req, u);
      }
      const u = await findByIdentifier(id);
      const ok = await verifyPassword(pw, u?.password_hash); // runs even when u is missing (equal timing)
      if (!u || !ok) throw new HttpError(401, 'invalid_login');
      return signedIn(req, u);
    }
    if (action === 'set-password') {
      // Signed-in users add or change a password (e.g. an account first created with a mobile code).
      const u = await sessionUser(req);
      if (!u) throw new HttpError(401, 'unauthorized');
      if (u.env !== 'live') throw new HttpError(403, 'not_allowed'); // prepared accounts use the shared password
      rateLimit('setpw:' + u.id, 5, 15 * 60_000);
      if (u.password_hash && !(await verifyPassword(String(b.current ?? ''), u.password_hash))) throw new HttpError(401, 'wrong_current_password');
      const weak = passwordProblem(b.password);
      if (weak) throw new HttpError(400, weak);
      await db().update('ks_users', { id: u.id }, { password_hash: await hashPassword(String(b.password)) });
      forgetUser(u.id);
      return { ok: true };
    }
    if (action === 'register') {
      // Sign up with mobile + password or email + password (no code needed). Not marked "phone verified".
      rateLimit('register-ip:' + ip, 10, 60 * 60_000);
      const name = cleanName(b.name);
      const role = b.role === 'household' ? 'household' : b.role === 'worker' ? 'worker' : null;
      const phone = b.method === 'phone' ? normalizePhone(b.phone) : null;
      const email = b.method === 'email' ? normalizeEmail(b.email) : null;
      if (!name || !role) throw new HttpError(400, 'invalid_signup');
      if (b.method === 'phone' && !phone) throw new HttpError(400, 'invalid_phone');
      if (b.method === 'email' && !email) throw new HttpError(400, 'invalid_email');
      if (!phone && !email) throw new HttpError(400, 'invalid_signup');
      const weak = passwordProblem(b.password);
      if (weak) throw new HttpError(400, weak);
      if (await findByIdentifier(phone ?? email)) throw new HttpError(409, 'account_exists');
      const passwordHash = await hashPassword(String(b.password));
      return signedIn(req, await createAccount({ role, name, lang: cleanLang(b.lang), phone, env: 'live', phoneProven: false, email, passwordHash })); // duplicate → 409 account_exists
    }
    throw new HttpError(404, 'not_found');
  });
}
