// Security regression tests: account isolation, role checks, CSRF, sessions, rate limits, input validation, secret hygiene.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

process.env.KS_DEMO_MODE = 'true';
const { useLocalDb } = await import('../lib/db.ts');
const file = join(tmpdir(), `ks-sec-${process.pid}.json`);
rmSync(file, { force: true });
const d = useLocalDb(file);
const A = await import('../lib/auth.ts');
const M = await import('../lib/marketplace.ts');
const { seedDemo } = await import('../lib/demo-seed.ts');
const { guardPublic } = await import('../lib/http.ts');
await seedDemo(d);

const expectErr = async (p: Promise<unknown> | (() => unknown), code: string) => {
  try { await (typeof p === 'function' ? p() : p); } catch (e) { assert.equal((e as { code?: string }).code, code); return; }
  assert.fail('expected error ' + code);
};
type U = import('../lib/market.ts').User;
const user = async (id: string) => (await d.select<U>('ks_users', { id }))[0];
const hhA = await user('demo-household-01'), hhB = await user('demo-household-02');
const wA = await user('demo-worker-01'), wB = await user('demo-worker-02');
const req = (token: string, init: RequestInit & { origin?: string } = {}) =>
  new Request('http://app.test/api/x', { ...init, headers: { cookie: `ks_session=${token}`, host: 'app.test', ...(init.origin ? { origin: init.origin } : {}) } });

// 1. Record-level isolation (IDOR): another account's conversation is "not found", never leaked.
const own = (await M.listConnections(hhA, d))[0];
await expectErr(M.connectionDetail(hhB, own.id, d), 'not_found');
await expectErr(M.connectionDetail(wB, 'demo-cn-ananya-lakshmi', d), 'not_found');
await expectErr(M.act(wB, 'demo-cn-ananya-lakshmi', 'message', { text: 'hi' }, d), 'not_found');
await expectErr(M.recordPayment(hhB, 'demo-cn-ananya-lakshmi', { amount: 100, paid_on: '2026-01-01' }, d), 'not_found');
console.log('isolation ok');

// 2. Live-sync stamp only reflects the caller's own data.
const before = await M.pulse(hhB, d);
await M.act(hhA, 'demo-cn-ananya-lakshmi', 'message', { text: 'private to A and Lakshmi' }, d);
assert.equal((await M.pulse(hhB, d)).stamp, before.stamp, "another household's activity must not change my stamp");
assert.notEqual((await M.pulse(wA, d)).latest?.kind, undefined);
console.log('pulse scoping ok');

// 3. Sessions: role escalation blocked, cross-site writes blocked, logout is immediate (even with the session cache).
const tok = await A.createSession(wA.id, d);
assert.equal((await A.sessionUser(req(tok), d))?.id, wA.id);
await expectErr(A.requireUser(req(tok), 'household', d), 'wrong_role');
await expectErr(A.requireUser(req(tok, { method: 'POST', origin: 'https://evil.example' }), undefined, d), 'bad_origin');
assert.equal((await A.requireUser(req(tok, { method: 'POST', origin: 'http://app.test' }), undefined, d)).id, wA.id);
await A.destroySession(req(tok), d);
assert.equal(await A.sessionUser(req(tok), d), null, 'logout must not be served from the cache');
assert.equal(await A.sessionUser(req('x'.repeat(200)), d), null, 'oversized tokens rejected');
assert.equal(await A.sessionUser(req('forged-token'), d), null);
console.log('sessions ok');

// 4. Account changes invalidate the cached identity (e.g. deleted accounts lose access at once).
const live = await M.createAccount({ role: 'worker', name: 'Temp', lang: 'en', phone: '+919876500000', env: 'live' }, d);
const t2 = await A.createSession(live.id, d);
assert.equal((await A.sessionUser(req(t2), d))?.id, live.id);
await M.deleteAccount(live, d);
assert.equal(await A.sessionUser(req(t2), d), null, 'deleted account must not stay signed in');
console.log('account deletion ok');

// 5. Demo and live worlds never mix.
assert.ok(!(await M.searchWorkers(hhA, {}, d)).some((w) => w.env !== 'demo'));
console.log('env separation ok');

// 6. Public AI/speech routes: other sites refused, size capped, per-IP budget enforced.
const pub = (origin: string, ip: string, len = 10) => new Request('http://app.test/api/tts', { method: 'POST', headers: { origin, host: 'app.test', 'x-forwarded-for': ip, 'content-length': String(len) } });
await expectErr(() => guardPublic(pub('https://evil.example', '1.1.1.1'), 't1', 5, 100), 'bad_origin');
await expectErr(() => guardPublic(pub('http://app.test', '1.1.1.2', 5000), 't1', 5, 100), 'too_large');
for (let i = 0; i < 3; i++) guardPublic(pub('http://app.test', '1.1.1.3'), 't2', 3, 100);
await expectErr(() => guardPublic(pub('http://app.test', '1.1.1.3'), 't2', 3, 100), 'rate_limited');
guardPublic(pub('http://app.test', '1.1.1.4'), 't2', 3, 100); // a different IP is unaffected
console.log('public route guard ok');

// 7. OTP: wrong codes, reuse and brute force are refused; numbers are validated.
await expectErr(A.requestOtp('12345', '9.9.9.9', d), 'invalid_phone');
const o = await A.requestOtp('9876543210', '9.9.9.9', d);
await expectErr(A.requestOtp('9876543210', '9.9.9.9', d), 'otp_cooldown');
for (let i = 0; i < 5; i++) await expectErr(A.verifyOtp('9876543210', '000000' === o.devCode ? '111111' : '000000', '9.9.9.9', d), 'invalid_code');
await expectErr(A.verifyOtp('9876543210', o.devCode!, '9.9.9.9', d), 'invalid_code'); // locked after 5 attempts
console.log('otp ok');

// 8. Input validation: bad terms, bad ledgers and script-y text are rejected or neutralised.
assert.equal(M.validLedger({ version: 1, records: [{ id: 1 }] }), null);
const c = await M.createConnection(hhB, { worker_id: 'demo-worker-04' }, d);
await expectErr(M.act(wA, c.id, 'accept', {}, d), 'not_found');
const acc = await M.act(await user('demo-worker-04'), c.id, 'accept', {}, d);
await expectErr(M.act(hhB, c.id, 'propose', { terms: { duties: ['cooking'], pay_amount: -5 } }, d), 'invalid_terms');
const named = await M.updateAccount(hhB, { name: '<script>alert(1)</script>Rahul' }, d);
assert.ok(!/[<>]/.test(named.name), 'angle brackets stripped from names');
assert.equal(acc.status, 'accepted');
console.log('validation ok');

// 9. Secret hygiene: no server keys or server-only modules referenced from client code.
const clientFiles: string[] = [];
const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) { if (!['api', 'node_modules'].includes(f)) walk(p); } else if (/\.tsx?$/.test(f)) clientFiles.push(p); } };
walk('app'); walk('components');
for (const f of [...clientFiles, 'lib/mk.tsx', 'lib/store.tsx', 'lib/pulse.ts', 'lib/tx.ts']) {
  const src = readFileSync(f, 'utf8');
  if (!src.includes("'use client'")) continue;
  assert.ok(!/SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY|GEMINI_API_KEY|GNANI_API_KEY|TWILIO_AUTH_TOKEN/.test(src), `secret name referenced in client file ${f}`);
  assert.ok(!/from '@\/lib\/(server|db|auth|marketplace|demo-seed)'/.test(src), `server-only module imported by client file ${f}`);
}
console.log('secret hygiene ok');

// 10. With an SMS provider configured, the code goes by SMS and is NEVER returned to the browser (even in evaluation builds).
{
  const realFetch = globalThis.fetch;
  const sent: { url: string; body: string }[] = [];
  process.env.TWILIO_ACCOUNT_SID = 'ACtest'; process.env.TWILIO_AUTH_TOKEN = 'tok'; process.env.TWILIO_FROM = '+15005550006';
  globalThis.fetch = (async (url: string, init: RequestInit) => { sent.push({ url: String(url), body: String(init.body) }); return new Response('{}', { status: 201 }); }) as typeof fetch;
  const r = await A.requestOtp('9123456780', '8.8.8.8', d);
  assert.equal(r.delivery, 'sms'); assert.equal(r.devCode, undefined, 'code must not be shown when SMS is used');
  assert.ok(sent[0].url.includes('api.twilio.com') && /To=%2B919123456780/.test(sent[0].body));
  globalThis.fetch = (async () => new Response('{"code":21608}', { status: 400 })) as typeof fetch;
  // Evaluation build (KS_DEMO_MODE=true): undeliverable SMS falls back to an on-screen code…
  const fb = await A.requestOtp('9123456781', '8.8.8.8', d);
  assert.equal(fb.delivery, 'screen'); assert.match(fb.devCode!, /^\d{6}$/);
  const v = await A.verifyOtp('9123456781', fb.devCode!, '8.8.8.8', d) as { ticket: string };
  const det = await A.consumeTicketDetail(v.ticket, '9123456781', d);
  assert.equal(det.proven, false, 'an on-screen code does not prove phone ownership');
  const acct = await M.createAccount({ role: 'worker', name: 'Screen', lang: 'en', phone: det.phone, env: 'live', phoneProven: det.proven }, d);
  assert.equal(acct.phone_verified, false, 'account from an on-screen code is not marked phone verified');
  // …while a real build refuses, and the failed send doesn't trigger the resend cooldown.
  process.env.KS_DEMO_MODE = 'false';
  await expectErr(A.requestOtp('9123456782', '8.8.8.8', d), 'sms_failed');
  await expectErr(A.requestOtp('9123456782', '8.8.8.8', d), 'sms_failed');
  process.env.KS_DEMO_MODE = 'true';
  globalThis.fetch = realFetch;
  delete process.env.TWILIO_ACCOUNT_SID; delete process.env.TWILIO_AUTH_TOKEN; delete process.env.TWILIO_FROM;
  console.log('sms delivery ok');
}

// 11. Showcase spaces: isolated per table; password sign-in is constant-time, configured, and username-checked.
{
  const S = await import('../lib/demo-seed.ts');
  assert.deepEqual(S.resolveShowcase('Ananya3'), { k: 3, id: 'w3-household-01' });
  for (const bad of ['ananya9', 'admin1', 'ananya', 'ananya0', 'w1-household-01', 42]) assert.equal(S.resolveShowcase(bad), null, String(bad));
  process.env.KS_SHOWCASE_PASSWORD = '';
  assert.equal(A.showcasePasswordOk(''), false, 'no configured password → login off');
  process.env.KS_SHOWCASE_PASSWORD = 'Correct-Horse-7';
  assert.equal(A.showcasePasswordOk('Correct-Horse-7'), true);
  assert.equal(A.showcasePasswordOk('correct-horse-7'), false);
  assert.equal(A.showcasePasswordOk(undefined), false);
  for (let i = 0; i < 8; i++) A.passwordAttempt('meena2', '7.7.7.7');
  await expectErr(() => A.passwordAttempt('meena2', '7.7.7.8'), 'rate_limited'); // per-username budget, even from a new IP
  await S.ensureSpace(1, d); await S.ensureSpace(2, d);
  const h1 = await user('w1-household-01'), h2 = await user('w2-household-01');
  assert.equal(h1.env, 'w1'); assert.equal(h2.env, 'w2');
  assert.ok((await M.searchWorkers(h1, {}, d)).every((w) => w.id.startsWith('w1-')), 'space 1 sees only space-1 workers');
  const c2 = (await M.listConnections(h2, d))[0];
  await expectErr(M.connectionDetail(h1, c2.id, d), 'not_found');
  await M.act(h2, c2.id, 'message', { text: 'only in space 2' }, d);
  const before1 = (await M.pulse(h1, d)).stamp;
  await S.resetSpace(1, d);
  assert.ok((await M.connectionDetail(h2, c2.id, d)).messages.some((m: { text: string }) => m.text === 'only in space 2'), 'resetting space 1 leaves space 2 untouched');
  assert.ok(before1.length > 0);
  delete process.env.KS_SHOWCASE_PASSWORD;
  console.log('showcase spaces ok');
}



// 12. Per-tab sessions: header token wins over the cookie; malformed header ignored; logout via header revokes it.
{
  const t1 = await A.createSession(hhA.id, d), t2 = await A.createSession(wA.id, d);
  const both = (cookieTok: string, headerTok?: string) => new Request('http://app.test/api/x', { headers: { cookie: `ks_session=${cookieTok}`, host: 'app.test', ...(headerTok !== undefined ? { 'x-ks-session': headerTok } : {}) } });
  assert.equal((await A.sessionUser(both(t2, t1), d))?.id, hhA.id, 'tab header beats the shared cookie');
  assert.equal((await A.sessionUser(both(t2), d))?.id, wA.id, 'no header → cookie');
  assert.equal((await A.sessionUser(both(t2, 'bad token!'), d))?.id, wA.id, 'malformed header ignored');
  await A.destroySession(both(t2, t1), d);
  assert.equal(await A.sessionUser(both('x', t1), d), null, 'logout from a tab revokes that tab’s session');
  assert.equal((await A.sessionUser(both(t2), d))?.id, wA.id, '…and leaves the other account signed in');
  console.log('per-tab sessions ok');
}
// 13. Mobile/email + password accounts: salted scrypt, policy, lookup, no hash leaks, honest verification flag.
{
  const { safeUser } = await import('../lib/market.ts');
  const h = await A.hashPassword('Mango2026x');
  assert.match(h, /^scrypt\$16384\$8\$1\$[\w-]{22}\$[\w-]{86}$/);
  assert.notEqual(h, await A.hashPassword('Mango2026x'), 'random salt → different hashes');
  assert.equal(await A.verifyPassword('Mango2026x', h), true);
  assert.equal(await A.verifyPassword('mango2026x', h), false);
  assert.equal(await A.verifyPassword('Mango2026x', null), false, 'unknown account never verifies');
  for (const bad of ['short1', 'alllettersonly', '1234567890', 'x'.repeat(129) + '1']) assert.equal(A.passwordProblem(bad), 'weak_password', bad);
  assert.equal(A.passwordProblem('Kaam2026ok'), null);
  assert.equal(A.normalizeEmail('  Priya.R@Example.COM '), 'priya.r@example.com');
  assert.equal(A.normalizeEmail('not-an-email'), null);
  const pu = await M.createAccount({ role: 'household', name: 'Pw User', lang: 'en', phone: '+919811122233', env: 'live', phoneProven: false, email: 'pw.user@example.com', passwordHash: h }, d);
  assert.equal(pu.phone_verified, false, 'password sign-up does not claim a verified phone');
  assert.equal((await A.findByIdentifier('9811122233', d))?.id, pu.id);
  assert.equal((await A.findByIdentifier('PW.User@example.com', d))?.id, pu.id);
  assert.equal(await A.findByIdentifier('nobody@example.com', d), null);
  await expectErr(M.createAccount({ role: 'worker', name: 'Dup', lang: 'en', phone: null, env: 'live', email: 'pw.user@example.com' }, d), 'account_exists');
  assert.ok(!('password_hash' in safeUser(pu)), 'safeUser strips the hash');
  const exp = await M.exportAccount(pu, d);
  assert.ok(!JSON.stringify(exp).includes('scrypt'), 'export never includes the password hash');
  console.log('password accounts ok');
}

rmSync(file, { force: true });
console.log('all security tests passed');
