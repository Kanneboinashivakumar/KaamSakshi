// Run: npm test. Exercises the marketplace service against an isolated local JSON database (no network).
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

process.env.KS_DEMO_MODE = 'true';
const { useLocalDb } = await import('../lib/db.ts');
const file = join(tmpdir(), `ks-test-${process.pid}.json`);
rmSync(file, { force: true });
const d = useLocalDb(file);

const { checkAction, allocatePayment, availabilityState, diffTerms, validTerms, afterConfirm, timeTransition, availOnDay } = await import('../lib/market.ts');
const { cleanPlace, findLocality, haversineKm, approxKm, inHyderabad, directionsUrl } = await import('../lib/geo.ts');
const { parseQuestion, answerQuestion, answerText } = await import('../lib/ask.ts');
const { seedDemo, DEMO_ACCOUNTS } = await import('../lib/demo-seed.ts');
const M = await import('../lib/marketplace.ts');
const A = await import('../lib/auth.ts');
const { seedData, emptyData } = await import('../lib/data.ts');

const expectErr = async (p: Promise<unknown>, code: string) => {
  try { await p; } catch (e) { assert.equal((e as { code?: string }).code, code, `expected ${code}, got ${(e as Error).message}`); return; }
  assert.fail(`expected error ${code}`);
};

// ---------- state machine (pure) ----------
const base = { status: 'invited', initiated_by: 'household', current_version: 0, confirmed_version: 0 } as const;
assert.equal(checkAction(base, 'worker', 'accept'), null);
assert.equal(checkAction(base, 'household', 'accept'), 'not_recipient'); // can't accept your own invitation
assert.equal(checkAction(base, 'worker', 'confirm', { version: 1 }), 'invalid_state');
assert.equal(checkAction({ ...base, status: 'negotiating', current_version: 2 }, 'worker', 'confirm', { version: 1 }), 'stale_version');
assert.equal(checkAction({ ...base, status: 'negotiating', current_version: 2 }, 'worker', 'confirm', { version: 2, v: { worker_confirmed_at: null, household_confirmed_at: null } }), null);
assert.equal(checkAction({ ...base, status: 'agreement_pending', current_version: 2 }, 'worker', 'confirm', { version: 2, v: { worker_confirmed_at: 'x', household_confirmed_at: null } }), 'already_confirmed');
assert.equal(checkAction({ ...base, status: 'declined' }, 'worker', 'accept'), 'invalid_state');
assert.equal(afterConfirm('negotiating', false), 'agreement_pending');
assert.equal(afterConfirm('agreement_pending', true), 'confirmed');
assert.equal(afterConfirm('active', true), 'active');
const old = { status: 'invited', created_at: new Date(Date.now() - 8 * 864e5).toISOString() } as never;
assert.equal(timeTransition(old, null, '2026-01-01'), 'expired');
assert.equal(timeTransition({ status: 'confirmed', created_at: new Date().toISOString() } as never, '2026-01-01', '2026-01-02'), 'active');
const terms = { duties: ['cooking'], days: [1, 3], start_time: '07:00', end_time: '09:00', frequency: 'recurring', start_date: '2026-12-20', pay_amount: 5000, pay_unit: 'month', pay_cadence: 'monthly', trial_days: null, notes: '' };
assert.ok(validTerms(terms));
assert.equal(validTerms({ ...terms, end_time: '06:00' }), null);
assert.equal(validTerms({ ...terms, pay_amount: -5 }), null);
assert.deepEqual(diffTerms(validTerms(terms), validTerms({ ...terms, pay_amount: 5500 })!), ['pay_amount']);
console.log('state machine ok');

// ---------- payments arithmetic ----------
const recs = [
  { id: 'a', date: '2026-11-01', householdId: 'h', expectedPay: 400, receivedPay: 0, paymentStatus: 'pending' },
  { id: 'b', date: '2026-11-02', householdId: 'h', expectedPay: 400, receivedPay: 100, paymentStatus: 'partial' },
  { id: 'c', date: '2026-11-03', householdId: 'x', expectedPay: 400, receivedPay: 0, paymentStatus: 'pending' },
] as never;
const alloc = allocatePayment(recs, 'h', 600);
assert.deepEqual(alloc.records.map((r) => [r.receivedPay, r.paymentStatus]), [[400, 'paid'], [300, 'partial'], [0, 'pending']]); // oldest first, other household untouched
assert.equal(alloc.unallocated, 0);
assert.equal(allocatePayment(recs, 'h', 1000).unallocated, 300);
console.log('payment allocation ok');

// ---------- availability ----------
assert.equal(availabilityState({ status: 'published', expires_at: new Date(Date.now() - 1000).toISOString() }), 'expired');
assert.equal(availabilityState({ status: 'paused', expires_at: null }), 'paused');
assert.equal(availOnDay({ kind: 'temporary', days: [], date: '2026-12-14', end_date: '2026-12-15' }, 1), true); // 14 Dec 2026 = Monday
assert.equal(availOnDay({ kind: 'temporary', days: [], date: '2026-12-14', end_date: '2026-12-15' }, 5), false);
console.log('availability ok');

// ---------- geo ----------
assert.equal(cleanPlace({ name: 'X', lat: 78.4, lng: 17.4 }), null); // swapped lat/lng rejected
assert.equal(cleanPlace({ name: 'Vijayawada', lat: 16.5, lng: 80.6 }), null); // outside Hyderabad
assert.equal(cleanPlace({ name: 'X', lat: 'a', lng: 1 }), null);
assert.ok(cleanPlace({ name: 'Kukatpally', lat: 17.493, lng: 78.405 }));
assert.equal(findLocality('free near LB Nagar tomorrow')?.name, 'LB Nagar');
assert.equal(findLocality('KPHB Colony lo')?.name, 'KPHB Colony'); // longest match wins over Kukatpally-area names
assert.equal(findLocality('కూకట్‌పల్లి దగ్గర')?.name, 'Kukatpally');
assert.equal(findLocality('Narnia'), null);
const km = haversineKm(findLocality('Kukatpally')!, findLocality('Madhapur')!);
assert.ok(km > 5 && km < 8, 'Kukatpally–Madhapur ≈ 6 km, got ' + km);
assert.equal(approxKm(0.2), 1);
assert.ok(inHyderabad(17.385, 78.4867));
assert.equal(directionsUrl({ lat: 17.49, lng: 78.4 }), 'https://www.google.com/maps/dir/?api=1&destination=17.49,78.4');
console.log('geo ok');

// ---------- Ask KaamSakshi: intents, scoping, languages, empty data ----------
const now = new Date(2026, 10, 29);
const data = seedData(now);
for (const [q, intent] of [
  ['How much payment is pending?', 'pending'], ['Who has not paid me?', 'pending'], ['Show my pending payments.', 'pending'],
  ['How much did I earn this month?', 'earned'], ['When was my last payment?', 'last_payment'], ['How many days did I work this month?', 'days'],
  ['ఏ చెల్లింపు బాకీ ఉంది?', 'pending'], ['ఈ నెల నేను ఎంత సంపాదించాను?', 'earned'], ['कितना पैसा बाकी है?', 'pending'], ['इस महीने कितने दिन काम किया?', 'days'],
] as const) assert.equal(parseQuestion(q, data).intent, intent, q);
let ans = answerText('How much payment is pending?', data, 'en', 'worker', now);
assert.match(ans.answer, /^You should receive ₹[\d,]+ in total:\n• .+: ₹[\d,]+ — \d+ unpaid work records?, /);
const pend = data.records.reduce((a, r) => a + Math.max(0, r.expectedPay - r.receivedPay), 0);
assert.equal(ans.highlight?.value, '₹' + pend.toLocaleString('en-IN')); // deterministic total
ans = answerText("What is Priya's pending amount?", data, 'en', 'worker', now);
assert.match(ans.answer, /^Priya owes you ₹/);
ans = answerText("What is Suresh's pending amount?", data, 'en', 'worker', now);
assert.ok(ans.clarify?.length, 'unknown person → clarification'); assert.match(ans.answer, /couldn’t find records for “Suresh”/);
const dup = { ...data, households: [...data.households, { id: 'h-priya2', names: { te: 'ప్రియ', hi: 'प्रिया', en: 'Priya' }, area: 'Uppal' }], records: [...data.records, { ...data.records[0], id: 'zz', householdId: 'h-priya2' }] };
ans = answerQuestion({ intent: 'pending', period: null, person: 'Priya' }, dup, 'en', 'worker', now);
assert.match(ans.answer, /More than one person matches/);
ans = answerText('ఎంత బాకీ ఉంది?', data, 'te', 'worker', now);
assert.match(ans.answer, /మీకు మొత్తం ₹[\d,]+ బాకీ రావాలి/);
ans = answerText('कितना बाकी है?', data, 'hi', 'worker', now);
assert.match(ans.answer, /आपको कुल ₹[\d,]+ मिलने बाकी हैं:\n• /);
const paid = { ...data, records: data.records.map((r) => ({ ...r, receivedPay: r.expectedPay, paymentStatus: 'paid' as const })) };
assert.equal(answerText('How much payment is pending?', paid, 'en', 'worker', now).answer, 'You currently have no pending payments recorded.');
const empty = emptyData(data.settings, data.profile);
assert.match(answerText('How much payment is pending?', empty, 'en', 'worker', now).answer, /no work records saved yet/);
ans = answerText('How much did I earn last month?', data, 'en', 'worker', now);
assert.match(ans.answer, /^Last month you earned/);
assert.match(answerText('What is my bank balance?', data, 'en', 'worker', now).answer, /isn’t recorded/);
console.log('ask engine ok');

// ---------- seeded demo + account isolation (service layer, local DB) ----------
const seeded = await seedDemo(d, new Date());
assert.equal(seeded.accounts, 6);
await seedDemo(d, new Date()); // re-runnable: no duplicate-key errors
assert.equal((await d.select('ks_users', { env: 'demo' })).length, 6);
const user = async (id: string) => (await d.select('ks_users', { id }))[0] as never;
const ananya = await user('demo-household-01'), rahul = await user('demo-household-02');
const lakshmi = await user('demo-worker-01'), swarna = await user('demo-worker-02'), meena = await user('demo-worker-04');

// IDOR: a different household/worker cannot read someone else's arrangement
await expectErr(M.connectionDetail(rahul, 'demo-cn-ananya-lakshmi', d), 'not_found');
await expectErr(M.connectionDetail(swarna, 'demo-cn-ananya-lakshmi', d), 'not_found');
const det = await M.connectionDetail(lakshmi, 'demo-cn-ananya-lakshmi', d);
assert.ok(det.household.work_location, 'confirmed arrangement reveals workplace to the worker');
const pre = await M.connectionDetail(meena, 'demo-cn-ananya-meena', d);
assert.equal(pre.household.work_location, null, 'no precise location before confirmation');

// Seeded arithmetic: outstanding = agreed − sum(applied payments)
const al = det.work;
const earned = al.reduce((a, r) => a + r.expectedPay, 0), received = al.reduce((a, r) => a + r.receivedPay, 0);
assert.equal(received, 5000);
assert.equal(det.balance.pending, earned - 5000);
assert.equal(det.unacknowledged, 1500);

// Discovery: approximate area only, consent respected, filters change results
const cooks = await M.searchWorkers(ananya, { service: 'cooking' }, d);
assert.ok(cooks.length >= 2 && cooks.every((c) => c.skills.includes('cooking') || c.availability.some((a) => a.services.includes('cooking'))));
assert.ok(cooks.every((c) => !('work_location' in c) && !('phone' in c)));
const garden = await M.searchWorkers(ananya, { service: 'gardening' }, d);
assert.deepEqual(garden.map((c) => c.name), ['Meena']);
assert.equal((await M.searchWorkers(ananya, { service: 'cooking', lang: 'hi' }, d)).every((c) => c.languages?.includes('hi')), true);
assert.ok((await M.searchWorkers(ananya, { maxKm: 2 }, d)).every((c) => (c.distance_km ?? 99) <= 2));
assert.equal(cooks.every((c) => c.verification.identity_checked === false && c.verification.phone_verified === false), true); // no false badges on demo data
await M.updateWorkerProfile(meena, { consent: { discoverable: false } }, d);
assert.equal((await M.searchWorkers(ananya, { service: 'gardening' }, d)).length, 0, 'non-discoverable worker hidden');
await M.updateWorkerProfile(meena, { consent: { discoverable: true } }, d);
await expectErr(M.updateWorkerProfile(meena, { locality: { name: 'X', lat: 78.4, lng: 17.4 } }, d), 'invalid_locality');

// Requirement: missing fields, idempotency
await expectErr(M.createRequirement(ananya, { service: 'cooking', publish: true }, d), 'missing_fields');
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const reqBody = { service: 'cooking', duties: ['cooking'], locality: cleanPlace({ ...findLocality('Kukatpally')!, name: 'Kukatpally' }), frequency: 'recurring', days: [1, 2], start_time: '08:00', end_time: '10:00', start_date: today, budget_max: 5000, publish: true, idem_key: 'test-idem-0001' };
const r1 = await M.createRequirement(ananya, reqBody, d);
const r2 = await M.createRequirement(ananya, reqBody, d);
assert.equal(r1.requirement.id, r2.requirement.id); assert.equal(r2.duplicate, true);

// Full lifecycle: invite → accept → propose → change → both confirm the same version → ledger agreement
const c = await M.createConnection(ananya, { worker_id: 'demo-worker-04', requirement_id: r1.requirement.id, message: 'Hi' }, d);
await expectErr(M.createConnection(ananya, { worker_id: 'demo-worker-04', requirement_id: r1.requirement.id }, d), 'duplicate_invitation');
await expectErr(M.act(ananya, c.id, 'accept', {}, d), 'not_recipient');
await expectErr(M.act(swarna, c.id, 'accept', {}, d), 'not_found');
await M.act(meena, c.id, 'accept', {}, d);
const t = { ...terms, start_date: today };
await M.act(ananya, c.id, 'propose', { terms: t }, d);
await M.act(meena, c.id, 'confirm', { version: 1 }, d);
await M.act(meena, c.id, 'propose', { terms: { ...t, pay_amount: 5500 } }, d); // change ⇒ new version
await expectErr(M.act(ananya, c.id, 'confirm', { version: 1 }, d), 'stale_version'); // can't confirm superseded version
let cc = await M.act(ananya, c.id, 'confirm', { version: 2 }, d);
assert.equal(cc.status, 'agreement_pending');
await expectErr(M.act(ananya, c.id, 'confirm', { version: 2 }, d), 'already_confirmed'); // replay rejected
await expectErr(M.act(meena, c.id, 'confirm', { version: 2, rev: 1 }, d), 'stale'); // outdated screen rejected
cc = await M.act(meena, c.id, 'confirm', { version: 2 }, d);
assert.equal(cc.status, 'confirmed'); assert.equal(cc.confirmed_version, 2);
const ml = await M.getLedger(meena, d);
assert.ok(ml.data.agreements.some((a) => a.connectionId === c.id && a.version === 2 && a.acknowledgement === 'employer_acknowledged'));
assert.equal((await d.select('ks_requirements', { id: r1.requirement.id }))[0].status, 'fulfilled');

// Payments: household-recorded waits for worker acknowledgement; can't self-acknowledge
const ledgerAdd = { ...ml.data, records: [{ id: 'w1', date: today, householdId: 'c-' + c.id, duties: ['cleaning'], hours: 3, expectedPay: 300, receivedPay: 0, paymentStatus: 'pending', notes: '', source: 'voice', confirmedAt: new Date().toISOString() }, ...ml.data.records] };
await M.putLedger(meena, ledgerAdd, ml.rev, d);
const pay = await M.recordPayment(ananya, c.id, { amount: 200, paid_on: today }, d) as { id: string };
await expectErr(M.acknowledgePayment(ananya, c.id, pay.id, d), 'cannot_acknowledge_own');
let md = await M.connectionDetail(meena, c.id, d);
assert.equal(md.balance.pending, 300);
await M.acknowledgePayment(meena, c.id, pay.id, d);
md = await M.connectionDetail(meena, c.id, d);
assert.equal(md.balance.pending, 100); assert.equal(md.work[0].paymentStatus, 'partial');
await expectErr(M.acknowledgePayment(meena, c.id, pay.id, d), 'already_acknowledged');

// Ask KaamSakshi uses the right account's data
const hv = await M.askData(ananya, d);
const hAns = answerText('How much payment is pending?', hv, 'en', 'household', new Date());
assert.match(hAns.answer, /You have ₹[\d,]+ pending to pay across 2 workers/);
assert.match(answerText("What is Lakshmi aunty's pending amount?", hv, 'en', 'household', new Date()).answer, /pending for Lakshmi/);
const rv = await M.askData(rahul, d);
assert.ok(!rv.households.some((h) => h.id.includes('ananya')) && !rv.records.some((r) => r.householdId.includes('ananya')), 'Rahul cannot see the Ananya ↔ Lakshmi arrangement');
assert.match(answerText('How much payment is pending?', await M.askData(lakshmi, d), 'en', 'worker', new Date()).answer, /Ananya Rao/);
console.log('marketplace lifecycle + isolation ok');

// ---------- OTP & sessions ----------
assert.equal(A.normalizePhone('98765 43210'), '+919876543210');
assert.equal(A.normalizePhone('+91-98765-43210'), '+919876543210');
assert.equal(A.normalizePhone('12345'), null);
assert.equal(A.normalizePhone('5876543210'), null);
const o = await A.requestOtp('9000000001', 'ip1', d);
assert.equal(o.delivery, 'screen'); assert.match(o.devCode!, /^\d{6}$/);
await expectErr(A.requestOtp('9000000001', 'ip1', d), 'otp_cooldown');
const wrong = o.devCode === '000000' ? '111111' : '000000';
await expectErr(A.verifyOtp('9000000001', wrong, 'ip1', d), 'invalid_code');
const v = await A.verifyOtp('9000000001', o.devCode, 'ip1', d) as { ticket: string };
assert.ok(v.ticket);
await expectErr(A.verifyOtp('9000000001', o.devCode, 'ip1', d), 'invalid_code'); // single use
const phone = await A.consumeTicket(v.ticket, '9000000001', d);
await expectErr(A.consumeTicket(v.ticket, '9000000001', d), 'invalid_ticket'); // ticket single use
const nu = await M.createAccount({ role: 'worker', name: 'Test', lang: 'en', phone, env: 'live' }, d);
assert.equal((await d.select('ks_worker_profiles', { id: nu.id }) as any[])[0].verification.phone_verified, true);
assert.equal((await d.select('ks_worker_profiles', { id: nu.id }) as any[])[0].verification.identity_checked, false);
assert.equal((await M.searchWorkers(ananya, {}, d)).some((w) => w.id === nu.id), false, 'live accounts never appear to demo accounts');
// attempt limit
const [otp2] = await d.select('ks_otps', {}, { order: 'created_at', desc: true, limit: 1 });
await d.update('ks_otps', { id: otp2.id }, { created_at: new Date(Date.now() - 60_000).toISOString() });
const o3 = await A.requestOtp('9000000001', 'ip1', d);
for (let i = 0; i < 5; i++) await expectErr(A.verifyOtp('9000000001', o3.devCode === '999999' ? '999998' : '999999', 'ip9', d), 'invalid_code');
await expectErr(A.verifyOtp('9000000001', o3.devCode, 'ip9', d), 'invalid_code'); // locked after 5 wrong attempts
// expiry
const [otp3] = await d.select('ks_otps', {}, { order: 'created_at', desc: true, limit: 1 });
await d.update('ks_otps', { id: otp3.id }, { created_at: new Date(Date.now() - 60_000).toISOString() });
const o4 = await A.requestOtp('9000000001', 'ip2', d);
const [otp4] = await d.select('ks_otps', {}, { order: 'created_at', desc: true, limit: 1 });
await d.update('ks_otps', { id: otp4.id }, { expires_at: new Date(Date.now() - 1).toISOString() });
await expectErr(A.verifyOtp('9000000001', o4.devCode, 'ip2', d), 'invalid_code');
// sessions
const tok = await A.createSession(nu.id, d);
const req = (t: string) => new Request('http://x/api', { headers: { cookie: `ks_session=${t}` } });
assert.equal((await A.sessionUser(req(tok), d))?.id, nu.id);
await A.destroySession(req(tok), d);
assert.equal(await A.sessionUser(req(tok), d), null, 'logout invalidates the session');
await expectErr(A.requireUser(new Request('http://x/api', { method: 'POST', headers: { origin: 'https://evil.example', host: 'x' } }), undefined, d), 'bad_origin');
const wtok = await A.createSession((lakshmi as { id: string }).id, d);
await expectErr(A.requireUser(req(wtok), 'household', d), 'wrong_role'); // role escalation blocked
// production config disables demo OTP
process.env.KS_DEMO_MODE = 'false';
await expectErr(A.requestOtp('9000000002', 'ip3', d), 'sms_not_configured');
await assert.rejects(seedDemo(d), /refused/);
process.env.KS_DEMO_MODE = 'true';
assert.equal(DEMO_ACCOUNTS.length, 6);
console.log('auth ok');

// account deletion removes owned data only
await M.deleteAccount(nu, d);
assert.equal((await d.select('ks_users', { id: nu.id })).length, 0);
assert.equal((await d.select('ks_ledgers', { id: nu.id })).length, 0);
rmSync(file, { force: true });
console.log('all marketplace tests passed');
import { parseMoney as _pm } from '../lib/market-extract.ts';
assert.deepEqual(_pm('7000 per month').amounts, [7000]);
assert.equal(_pm('7000 per month').unit, 'month');
assert.deepEqual(_pm('from 7 to 10').amounts, [], 'times are not money');
console.log('bare per-unit amounts ok');

// reviews: only after completion, one per person per arrangement, target-only replies, real averages
{
  const { ratingOf: ro } = await import('../lib/market.ts');
  assert.equal(ro([]), null, 'no reviews → no rating (never invented)');
  assert.deepEqual(ro([{ rating: 5 }, { rating: 4 }]), { avg: 4.5, count: 2 });
  await expectErr(M.createReview(ananya, 'demo-cn-ananya-lakshmi', { rating: 5 }, d), 'not_completed');
  await expectErr(M.createReview(ananya, 'demo-cn-rahul-lakshmi-done', { rating: 5 }, d), 'not_found'); // not her arrangement
  const r = await M.createReview(rahul, 'demo-cn-rahul-lakshmi-done', { rating: 4, text: 'Good', aspects: { punctuality: 5, bogus: 3 } }, d);
  assert.deepEqual(r.aspects, { punctuality: 5 });
  await expectErr(M.createReview(rahul, 'demo-cn-rahul-lakshmi-done', { rating: 5 }, d), 'already_reviewed');
  await expectErr(M.respondReview(rahul, r.id, { text: 'self reply' }, d), 'not_found');
  assert.equal((await M.respondReview(lakshmi, r.id, { text: 'Thank you' }, d)).response, 'Thank you');
  const mine = await M.myReviews(lakshmi, d);
  assert.equal(mine.summary?.count, 1);
  assert.ok(mine.pending.some((p) => p.connection_id === 'demo-cn-rahul-lakshmi-done'), 'Lakshmi still owes her review');
  const card = (await M.searchWorkers(rahul, {}, d)).find((w) => w.id === 'demo-worker-01');
  assert.deepEqual(card?.rating, { avg: 4, count: 1 });
  console.log('reviews ok');
}
// schedule: deterministic next visits from confirmed terms
{
  const S = await import('../lib/schedule.ts');
  const base = { duties: ['cooking'], days: [1, 3], start_time: '09:00', end_time: '11:00', frequency: 'recurring', start_date: '2026-12-01', pay_amount: 6000, pay_unit: 'month', pay_cadence: 'monthly', trial_days: null, notes: '' } as const;
  const from = new Date(2026, 11, 13); // Sunday 13 Dec 2026
  const v = S.upcomingVisits([{ connectionId: 'c1', name: 'L', terms: { ...base, days: [1, 3] } as never, status: 'active' }], from, 3);
  assert.deepEqual(v.map((x) => x.date), ['2026-12-14', '2026-12-16', '2026-12-21']);
  assert.equal(S.upcomingVisits([{ connectionId: 'c1', name: 'L', terms: base as never, status: 'negotiating' }], from).length, 0, 'unconfirmed terms never create visits');
  assert.equal(S.upcomingVisits([{ connectionId: 'c1', name: 'L', terms: { ...base, start_date: '2026-12-20' } as never, status: 'confirmed' }], from, 1)[0].date, '2026-12-21', 'no visits before start date');
  assert.equal(S.daysLabel([1, 2, 3, 4, 5]), 'Mon – Fri');
  assert.equal(S.daysLabel([1, 3, 5]), 'Mon, Wed, Fri');
  assert.equal(S.ampm('15:00'), '3:00 PM');
  assert.equal(S.ampm('00:30'), '12:30 AM');
  console.log('schedule ok');
}
// Ask: spoken code-mixed questions (STT returns English loanwords in Telugu/Hindi script) must still be understood
{
  const { parseQuestion: pq } = await import('../lib/ask.ts');
  const hh = { households: [] };
  for (const q of ['fetch any payments pending', 'ఫెచ్ ఏనీ పేమెంట్స్ పెండింగ్', 'ఏమైనా పేమెంట్ పెండింగ్ ఉందా', 'బ్యాలెన్స్ ఎంత', 'पेमेंट पेंडिंग है क्या', 'कोई ड्यू है', 'any dues?', 'balance amount']) assert.equal(pq(q, hh).intent, 'pending', q);
  assert.deepEqual([pq('ఈ మంత్ ఎంత ఎర్న్ చేశాను', hh).intent, pq('ఈ మంత్ ఎంత ఎర్న్ చేశాను', hh).period], ['earned', 'this_month']);
  assert.deepEqual([pq('इस वीक कितने आवर्स', hh).intent, pq('इस वीक कितने आवर्स', hh).period], ['hours', 'this_week']);
  assert.equal(pq('లాస్ట్ పేమెంట్ ఎప్పుడు', hh).intent, 'last_payment');
  for (const q of ['What is my bank balance?', 'బ్యాంక్ బ్యాలెన్స్ ఎంత', 'मेरा बैंक बैलेंस']) assert.notEqual(pq(q, hh).intent, 'pending', q);
  console.log('ask code-mixed ok');
}

// Voice log screen: questions go to Ask; work logs stay work logs
{
  const { isRecordQuestion: q } = await import('../lib/ask.ts');
  const hh = { households: [] };
  for (const t of ['So which payments are pending? Just mention give me', 'any payments pending', 'ఏమైనా పేమెంట్ పెండింగ్ ఉందా', 'నాకు ఎంత డబ్బు రావాలి', 'कितना पैसा बाकी है', 'How much did I earn this month?', 'how many hours this week']) assert.ok(q(t, hh), 'question: ' + t);
  for (const t of ['I worked at Ramya madam house 4 hours, cleaning, 500 pending', 'రమ్య గారి ఇంట్లో 4 గంటలు పని చేశాను, 500 బాకీ', 'आज शर्मा जी के घर 3 घंटे काम किया, 400 बाकी', 'Cleaned at Priya house today 3 hours']) assert.ok(!q(t, hh), 'work log: ' + t);
  console.log('question vs work-log routing ok');
}
// Location detection: nearest known area, nothing for far-away or swapped coordinates
{
  const { nearestLocalities: near, LOCALITIES: L } = await import('../lib/geo.ts');
  const kp = L.find((l) => l.name === 'Kukatpally')!;
  const r = near(kp.lat + 0.002, kp.lng + 0.002);
  assert.equal(r[0].loc.name, 'Kukatpally'); assert.ok(r[0].km < 0.5); assert.ok(r.length <= 3);
  assert.deepEqual(near(12.9716, 77.5946), [], 'Bengaluru is outside Hyderabad → no suggestion');
  assert.deepEqual(near(78.4, 17.4), [], 'swapped lat/lng rejected');
  assert.deepEqual(near(NaN, 78.4), []);
  console.log('location detection ok');
}

// Pending analysis: household lines with counts, dates, partly-paid note, ₹0 for paid homes; romanized questions are read-only
{
  const { answerText: at, isRecordQuestion: q } = await import('../lib/ask.ts');
  const { seedData: sd } = await import('../lib/data.ts');
  const data = sd(new Date());
  const a = at('How much money is pending?', data, 'en').answer;
  const lines = a.split('\n');
  const total = Number(lines[0].match(/₹([\d,]+)/)![1].replace(/,/g, ''));
  const sum = lines.slice(1).reduce((s, l) => s + Number((l.match(/: ₹([\d,]+)/) ?? ['', '0'])[1].replace(/,/g, '')), 0);
  assert.equal(sum, total, 'household lines add up to the total');
  assert.ok(lines.some((l) => /₹0 \(all paid\)/.test(l)), 'paid households shown with ₹0');
  assert.ok(lines.some((l) => /partly paid/.test(l)), 'partly-paid records are counted');
  assert.match(at('Naaku pending amounts entha ravali?', data, 'te').answer, /^మీకు మొత్తం ₹[\d,]+ బాకీ రావాలి:\n• /);
  for (const t of ['Naaku pending amounts entha ravali?', "Which houses haven't paid me?", 'kitna baaki hai', 'ee nela entha sampadinchanu']) assert.ok(q(t, data), 'read-only question: ' + t);
  for (const t of ['Ramya garu intlo 4 gantalu pani chesanu 500 ravali', 'aaj Sharma ji ke ghar kaam kiya 400 baaki']) assert.ok(!q(t, data), 'work log: ' + t);
  const none = at('any payments pending?', { ...data, records: data.records.map((r) => ({ ...r, receivedPay: r.expectedPay, paymentStatus: 'paid' as const })) }, 'en').answer;
  assert.match(none, /no payments are pending|no pending/i, 'clear message when nothing is pending');
  console.log('pending analysis ok');
}
// One mic for everything: worker utterances go to the right place; real work logs stay work logs
{
  const { routeWorkerUtterance: r } = await import('../lib/intent.ts');
  const hh = { households: [] };
  const cases: [string, string][] = [
    ['I am free tomorrow 9 to 12 for cooking near LB Nagar', 'availability'],
    ['నేను రేపు ఉదయం 9 నుండి 12 వరకు ఖాళీగా ఉన్నాను', 'availability'],
    ['kal subah 9 se 12 tak free hoon', 'availability'],
    ['find cooking work near me', 'find_work'],
    ['నాకు వంట పని కావాలి', 'find_work'],
    ['mujhe kaam chahiye', 'find_work'],
    ['show my invitations', 'invitations'],
    ['ఆహ్వానాలు చూపించు', 'invitations'],
    ['How much payment is pending?', 'ask'],
    ['Naaku pending amounts entha ravali?', 'ask'],
    ['I worked at Ramya madam house 4 hours cleaning, 500 pending', 'work_log'],
    ['ఈరోజు రమ్య గారి ఇంట్లో నాలుగు గంటలు పని చేశాను', 'work_log'],
    ['aaj Sharma ji ke ghar kaam kiya 400 baaki', 'work_log'],
  ];
  for (const [t, want] of cases) assert.equal(r(t, hh).to, want, t);
  console.log('voice routing ok');
}
