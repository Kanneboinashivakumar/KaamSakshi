// Deterministic, re-runnable judge-demo dataset. Fictional people only; every row is tagged env='demo'.
// Reset deletes ONLY env='demo' rows and recreates them. Refuses to run unless demo mode is enabled.
import { db, nowIso, TABLES, type Db } from './db.ts';
import { addDays, seedData, statusFor, ymd, type AppData, type Duty, type WorkRecord } from './data.ts';
import { LOCALITIES, type Place } from './geo.ts';
import { allocatePayment, endOfDayIst, type AgreementVersion, type Availability, type Connection, type Payment, type Requirement, type Terms } from './market.ts';
import { istNow } from './ask.ts';
import { createAccount, starterLedger } from './marketplace.ts';
import { demoMode } from './auth.ts';

export const DEMO_ACCOUNTS = [
  { id: 'demo-household-01', role: 'household', name: 'Ananya Rao', lang: 'en', login: 'HOUSEHOLD-DEMO-01', scenario: 'Household looking for recurring cooking and cleaning support.' },
  { id: 'demo-household-02', role: 'household', name: 'Rahul Mehta', lang: 'hi', login: 'HOUSEHOLD-DEMO-02', scenario: 'Household with a temporary elder-care requirement.' },
  { id: 'demo-worker-01', role: 'worker', name: 'Lakshmi', lang: 'te', login: 'WORKER-DEMO-01', scenario: 'Cooking and cleaning; recurring weekday availability; has a pending payment record.' },
  { id: 'demo-worker-02', role: 'worker', name: 'Swarna', lang: 'te', login: 'WORKER-DEMO-02', scenario: 'Cooking; afternoon availability; one active arrangement.' },
  { id: 'demo-worker-03', role: 'worker', name: 'Farida', lang: 'hi', login: 'WORKER-DEMO-03', scenario: 'Elder-care experience; temporary availability.' },
  { id: 'demo-worker-04', role: 'worker', name: 'Meena', lang: 'en', login: 'WORKER-DEMO-04', scenario: 'Cleaning and gardening; recurring morning availability.' },
] as const;

const loc = (name: string): Place => {
  const l = LOCALITIES.find((x) => x.name === name);
  if (!l) throw new Error('unknown locality ' + name);
  return { name: l.name, lat: l.lat, lng: l.lng, display: l.display, source: 'OpenStreetMap/Nominatim' };
};

export async function wipeDemo(d: Db = db()) {
  const ids = DEMO_ACCOUNTS.map((a) => a.id);
  await d.remove('ks_sessions', { user_id: ids as unknown as string[] });
  for (const t of [...TABLES].reverse()) if (!['ks_sessions', 'ks_otps', 'ks_geocache'].includes(t)) await d.remove(t, { env: 'demo' });
}

export async function seedDemo(d: Db = db(), now = istNow()) {
  if (!demoMode()) throw new Error('Demo seed refused: KS_DEMO_MODE is not enabled (never seed demo data into production).');
  await wipeDemo(d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = (n: number) => ymd(addDays(today, n));
  const iso = (n: number, h = 10) => new Date(addDays(today, n).getTime() + h * 3600_000).toISOString();

  // ---- worker ledgers ----
  const lakshmi = seedData(now);
  lakshmi.settings = { ...lakshmi.settings, onboarded: true, lang: 'te' };
  lakshmi.profile = { ...lakshmi.profile, phone: '' }; // no phone numbers in demo data
  lakshmi.reminders = lakshmi.reminders.map((r) => ({ ...r, history: [{ at: iso(-3, 9), action: 'shared' as const }] }));
  const ledgers: Record<string, AppData> = {
    'demo-worker-01': lakshmi,
    'demo-worker-02': { ...starterLedger('Swarna', 'te'), profile: { ...starterLedger('Swarna', 'te').profile, area: 'Ameerpet, Hyderabad', workingSince: today.getFullYear() - 5, skills: ['cooking', 'dishes'], languages: ['te', 'hi'] } },
    'demo-worker-03': { ...starterLedger('Farida', 'hi'), profile: { ...starterLedger('Farida', 'hi').profile, area: 'Madhapur, Hyderabad', workingSince: today.getFullYear() - 11, skills: ['eldercare', 'cooking'], languages: ['hi', 'te'] } },
    'demo-worker-04': { ...starterLedger('Meena', 'en'), profile: { ...starterLedger('Meena', 'en').profile, area: 'Kondapur, Hyderabad', workingSince: today.getFullYear() - 3, skills: ['cleaning', 'gardening', 'washing'], languages: ['en', 'te'] } },
  };

  // ---- accounts & profiles ----
  for (const a of DEMO_ACCOUNTS) await createAccount({ id: a.id, role: a.role, name: a.name, lang: a.lang, phone: null, env: 'demo', demo_login_id: a.login, ledger: ledgers[a.id] }, d);
  const wp = (id: string, p: Record<string, unknown>) => d.update('ks_worker_profiles', { id }, { ...p, consent: { discoverable: true, show_experience: true, show_languages: true, show_pay: true } });
  await wp('demo-worker-01', { skills: ['cooking', 'cleaning', 'washing'], languages: ['te', 'hi'], experience_years: 8, locality: loc('Kukatpally'), pay_min: 110, pay_max: 140, pay_unit: 'hour', bio: 'Home-style Telugu cooking and careful cleaning. Prefers homes near Kukatpally.' });
  await wp('demo-worker-02', { skills: ['cooking'], languages: ['te', 'hi'], experience_years: 5, locality: loc('Ameerpet'), pay_min: 4000, pay_max: 5000, pay_unit: 'month', bio: 'Afternoon cooking — North and South Indian meals.' });
  await wp('demo-worker-03', { skills: ['eldercare', 'cooking'], languages: ['hi', 'te'], experience_years: 11, locality: loc('Madhapur'), pay_min: 700, pay_max: 900, pay_unit: 'day', bio: 'Experienced with elderly care after hospital discharge: meals, medicines reminders, companionship.' });
  await wp('demo-worker-04', { skills: ['cleaning', 'gardening', 'washing'], languages: ['en', 'te'], experience_years: 3, locality: loc('Kondapur'), pay_min: 3000, pay_max: 4000, pay_unit: 'month', bio: 'Early-morning cleaning and balcony/terrace gardening.' });
  const kphb = loc('KPHB Colony'), madhapur = loc('Madhapur');
  await d.update('ks_household_profiles', { id: 'demo-household-01' }, { locality: kphb, work_location: { ...kphb, label: 'Flat 302, Sunrise Residency, KPHB Colony (fictional demo address; pin at locality centre)' }, about: 'Family of four, two working parents.', home_type: 'apartment', members: 4 });
  await d.update('ks_household_profiles', { id: 'demo-household-02' }, { locality: madhapur, work_location: { ...madhapur, label: 'Villa 12, Lake View Enclave, Madhapur (fictional demo address; pin at locality centre)' }, about: 'Caring for an elderly parent recovering from surgery.', home_type: 'independent', members: 3 });

  // ---- availability (temporary + recurring, incl. expired and paused) ----
  const av = (a: Partial<Availability> & Pick<Availability, 'id' | 'worker_id' | 'services' | 'kind' | 'start_time' | 'end_time'>): Availability => ({
    date: null, end_date: null, days: [], locality: null, radius_km: 5, pay_amount: null, pay_unit: null, note: '', source: 'form', status: 'published', expires_at: null, env: 'demo', created_at: iso(-6), updated_at: iso(-6), ...a,
  });
  const avs = [
    av({ id: 'demo-av-lakshmi', worker_id: 'demo-worker-01', services: ['cooking', 'cleaning'], kind: 'recurring', days: [2, 4], start_time: '12:00', end_time: '16:00', locality: loc('Kukatpally'), radius_km: 4, pay_amount: 120, pay_unit: 'hour', source: 'voice', note: 'Free Tuesday & Thursday afternoons.' }),
    av({ id: 'demo-av-swarna', worker_id: 'demo-worker-02', services: ['cooking'], kind: 'recurring', days: [1, 2, 3, 4, 5, 6], start_time: '13:00', end_time: '15:30', locality: loc('Ameerpet'), radius_km: 6, pay_amount: 4000, pay_unit: 'month' }),
    av({ id: 'demo-av-farida', worker_id: 'demo-worker-03', services: ['eldercare'], kind: 'temporary', date: day(0), end_date: day(10), start_time: '09:00', end_time: '17:00', locality: madhapur, radius_km: 8, pay_amount: 800, pay_unit: 'day', expires_at: endOfDayIst(day(10)), note: 'Available for the next 10 days.' }),
    av({ id: 'demo-av-farida-old', worker_id: 'demo-worker-03', services: ['eldercare'], kind: 'temporary', date: day(-6), end_date: day(-2), start_time: '08:00', end_time: '14:00', locality: madhapur, expires_at: endOfDayIst(day(-2)), created_at: iso(-8), updated_at: iso(-8) }),
    av({ id: 'demo-av-meena', worker_id: 'demo-worker-04', services: ['cleaning', 'gardening'], kind: 'recurring', days: [2, 4, 6], start_time: '06:30', end_time: '09:30', locality: loc('Kondapur'), radius_km: 5, pay_amount: 3500, pay_unit: 'month' }),
    av({ id: 'demo-av-meena-sun', worker_id: 'demo-worker-04', services: ['gardening'], kind: 'recurring', days: [0], start_time: '07:00', end_time: '10:00', locality: loc('Kondapur'), status: 'paused' }),
  ];
  for (const a of avs) await d.insert('ks_availability', a);

  // ---- requirements (published, draft, expired, fulfilled) ----
  const rq = (r: Partial<Requirement> & Pick<Requirement, 'id' | 'household_id' | 'service' | 'frequency'>): Requirement => ({
    duties: [], locality: null, days: [], start_time: null, end_time: null, start_date: null, duration_days: null, budget_min: null, budget_max: null, pay_unit: 'month', notes: '', source: 'form', status: 'published' as Requirement['status'],
    expires_at: new Date(Date.now() + 30 * 864e5).toISOString(), idem_key: null, env: 'demo', created_at: iso(-3), updated_at: iso(-3), ...r,
  });
  const reqs = [
    rq({ id: 'demo-rq-ananya-cook', household_id: 'demo-household-01', service: 'cooking', duties: ['cooking', 'cleaning'], locality: kphb, days: [1, 2, 3, 4, 5, 6], start_time: '07:00', end_time: '10:00', frequency: 'recurring', start_date: day(7), budget_min: 6000, budget_max: 8000, notes: 'Breakfast and lunch for 4, light cleaning of kitchen.', source: 'voice' }),
    rq({ id: 'demo-rq-rahul-elder', household_id: 'demo-household-02', service: 'eldercare', duties: ['eldercare', 'cooking'], locality: madhapur, days: [], start_time: '09:00', end_time: '17:00', frequency: 'temporary', start_date: day(1), duration_days: 14, budget_min: 700, budget_max: 900, pay_unit: 'day', notes: 'Father recovering from knee surgery; help with meals and walking.' }),
    rq({ id: 'demo-rq-ananya-child', household_id: 'demo-household-01', service: 'childcare', duties: ['childcare'], locality: loc('Kukatpally'), days: [1, 2, 3, 4, 5], start_time: '16:00', end_time: '19:00', frequency: 'recurring', start_date: null, status: 'draft' }),
    rq({ id: 'demo-rq-rahul-garden', household_id: 'demo-household-02', service: 'gardening', duties: ['gardening'], locality: madhapur, start_time: '07:00', end_time: '10:00', frequency: 'one_time', start_date: day(-5), budget_min: 500, budget_max: 700, pay_unit: 'visit', status: 'expired', expires_at: endOfDayIst(day(-5)), created_at: iso(-12) }),
    rq({ id: 'demo-rq-ananya-clean', household_id: 'demo-household-01', service: 'cleaning', duties: ['cleaning', 'cooking'], locality: kphb, days: [1, 3, 5, 6], start_time: '15:00', end_time: '17:00', frequency: 'recurring', start_date: day(-40), budget_min: 6500, budget_max: 7500, status: 'fulfilled', created_at: iso(-48) }),
  ];
  for (const r of reqs) await d.insert('ks_requirements', r);

  // ---- connections in many states ----
  const conn = (c: Partial<Connection> & Pick<Connection, 'id' | 'worker_id' | 'household_id' | 'initiated_by' | 'status'>): Connection => ({
    requirement_id: null, availability_id: null, rev: 1, current_version: 0, confirmed_version: 0, history: [], env: 'demo', created_at: iso(-2), updated_at: iso(-2), ...c,
  });
  const T1: Terms = { duties: ['cooking', 'cleaning'], days: [1, 3, 5, 6], start_time: '15:00', end_time: '17:00', frequency: 'recurring', start_date: day(-40), pay_amount: 7000, pay_unit: 'month', pay_cadence: 'monthly', trial_days: 7, notes: 'Evening snacks and dinner prep, kitchen cleaning.' };
  const T1b: Terms = { ...T1, pay_amount: 7500, notes: 'Evening snacks and dinner prep, kitchen cleaning. Includes Saturday deep-clean of kitchen.' };
  const T2: Terms = { duties: ['cooking'], days: [1, 2, 3, 4, 5], start_time: '16:00', end_time: '18:00', frequency: 'recurring', start_date: day(-20), pay_amount: 4500, pay_unit: 'month', pay_cadence: 'monthly', trial_days: null, notes: 'Dinner for 3, low-oil.' };
  const conns = [
    conn({ id: 'demo-cn-ananya-lakshmi', worker_id: 'demo-worker-01', household_id: 'demo-household-01', requirement_id: 'demo-rq-ananya-clean', initiated_by: 'household', status: 'active', rev: 7, current_version: 2, confirmed_version: 2, created_at: iso(-47), updated_at: iso(-40),
      history: [{ status: 'invited', by: 'household', at: iso(-47) }, { status: 'accepted', by: 'worker', at: iso(-46) }, { status: 'proposed', by: 'household', at: iso(-46), version: 1 }, { status: 'proposed', by: 'worker', at: iso(-45), version: 2 }, { status: 'confirmed_by_worker', by: 'worker', at: iso(-45), version: 2 }, { status: 'confirmed', by: 'household', at: iso(-44), version: 2 }, { status: 'active', by: 'system', at: iso(-40) }] }),
    conn({ id: 'demo-cn-rahul-swarna', worker_id: 'demo-worker-02', household_id: 'demo-household-02', initiated_by: 'household', status: 'active', rev: 5, current_version: 1, confirmed_version: 1, created_at: iso(-25), updated_at: iso(-20),
      history: [{ status: 'invited', by: 'household', at: iso(-25) }, { status: 'accepted', by: 'worker', at: iso(-24) }, { status: 'proposed', by: 'household', at: iso(-24), version: 1 }, { status: 'confirmed_by_worker', by: 'worker', at: iso(-23), version: 1 }, { status: 'confirmed', by: 'household', at: iso(-23), version: 1 }, { status: 'active', by: 'system', at: iso(-20) }] }),
    conn({ id: 'demo-cn-rahul-farida', worker_id: 'demo-worker-03', household_id: 'demo-household-02', requirement_id: 'demo-rq-rahul-elder', initiated_by: 'household', status: 'invited', created_at: iso(-1), updated_at: iso(-1), history: [{ status: 'invited', by: 'household', at: iso(-1) }] }),
    conn({ id: 'demo-cn-ananya-meena', worker_id: 'demo-worker-04', household_id: 'demo-household-01', requirement_id: 'demo-rq-ananya-cook', initiated_by: 'worker', status: 'accepted', rev: 2, created_at: iso(-2), updated_at: iso(-1), history: [{ status: 'interested', by: 'worker', at: iso(-2) }, { status: 'accepted', by: 'household', at: iso(-1) }] }),
    conn({ id: 'demo-cn-ananya-farida', worker_id: 'demo-worker-03', household_id: 'demo-household-01', initiated_by: 'household', status: 'declined', rev: 2, created_at: iso(-6), updated_at: iso(-5), history: [{ status: 'invited', by: 'household', at: iso(-6) }, { status: 'declined', by: 'worker', at: iso(-5) }] }),
    conn({ id: 'demo-cn-ananya-swarna-done', worker_id: 'demo-worker-02', household_id: 'demo-household-01', initiated_by: 'household', status: 'completed', rev: 6, current_version: 1, confirmed_version: 1, created_at: iso(-80), updated_at: iso(-21),
      history: [{ status: 'invited', by: 'household', at: iso(-80) }, { status: 'accepted', by: 'worker', at: iso(-79) }, { status: 'proposed', by: 'household', at: iso(-79), version: 1 }, { status: 'confirmed_by_worker', by: 'worker', at: iso(-78), version: 1 }, { status: 'confirmed', by: 'household', at: iso(-78), version: 1 }, { status: 'active', by: 'system', at: iso(-75) }, { status: 'completed', by: 'household', at: iso(-21) }] }),
    conn({ id: 'demo-cn-rahul-lakshmi-done', worker_id: 'demo-worker-01', household_id: 'demo-household-02', initiated_by: 'worker', status: 'completed', rev: 6, current_version: 1, confirmed_version: 1, created_at: iso(-30), updated_at: iso(-3),
      history: [{ status: 'interested', by: 'worker', at: iso(-30) }, { status: 'accepted', by: 'household', at: iso(-29) }, { status: 'proposed', by: 'household', at: iso(-29), version: 1 }, { status: 'confirmed_by_worker', by: 'worker', at: iso(-28), version: 1 }, { status: 'confirmed', by: 'household', at: iso(-28), version: 1 }, { status: 'active', by: 'system', at: iso(-27) }, { status: 'completed', by: 'worker', at: iso(-3) }] }),
    conn({ id: 'demo-cn-rahul-swarna-garden', worker_id: 'demo-worker-02', household_id: 'demo-household-02', requirement_id: 'demo-rq-rahul-garden', initiated_by: 'worker', status: 'expired', rev: 2, created_at: iso(-11), updated_at: iso(-4), history: [{ status: 'interested', by: 'worker', at: iso(-11) }, { status: 'expired', by: 'system', at: iso(-4) }] }),
  ];
  for (const c of conns) await d.insert('ks_connections', c);
  const ver = (v: Omit<AgreementVersion, 'env'>): AgreementVersion => ({ ...v, env: 'demo' });
  for (const v of [
    ver({ id: 'demo-ver-al-1', connection_id: 'demo-cn-ananya-lakshmi', version: 1, terms: T1, proposed_by: 'household', worker_confirmed_at: null, household_confirmed_at: null, created_at: iso(-46) }),
    ver({ id: 'demo-ver-al-2', connection_id: 'demo-cn-ananya-lakshmi', version: 2, terms: T1b, proposed_by: 'worker', worker_confirmed_at: iso(-45), household_confirmed_at: iso(-44), created_at: iso(-45) }),
    ver({ id: 'demo-ver-rs-1', connection_id: 'demo-cn-rahul-swarna', version: 1, terms: T2, proposed_by: 'household', worker_confirmed_at: iso(-23, 9), household_confirmed_at: iso(-23, 11), created_at: iso(-24) }),
    ver({ id: 'demo-ver-asd-1', connection_id: 'demo-cn-ananya-swarna-done', version: 1, terms: { ...T2, days: [1, 2, 3, 4, 5, 6], start_date: day(-75), notes: 'Temporary cook while our regular cook was away.' }, proposed_by: 'household', worker_confirmed_at: iso(-78), household_confirmed_at: iso(-78), created_at: iso(-79) }),
    ver({ id: 'demo-ver-rld-1', connection_id: 'demo-cn-rahul-lakshmi-done', version: 1, terms: { ...T1, days: [], frequency: 'temporary', start_date: day(-27), pay_amount: 600, pay_unit: 'day', pay_cadence: 'daily', notes: 'Two-week cooking cover.' }, proposed_by: 'household', worker_confirmed_at: iso(-28), household_confirmed_at: iso(-28), created_at: iso(-29) }),
  ]) await d.insert('ks_agreement_versions', v);
  // Reviews exist only for completed arrangements. Ananya reviewed Swarna (who replied); the Rahul ↔ Lakshmi review is still pending on both sides.
  await d.insert('ks_reviews', { id: 'demo-rv-1', connection_id: 'demo-cn-ananya-swarna-done', author_id: 'demo-household-01', author_role: 'household', target_id: 'demo-worker-02', rating: 5, aspects: { work_quality: 5, punctuality: 5, communication: 4, reliability: 5, behaviour: 5 }, text: 'Punctual and cooks very well. Kept the kitchen spotless.', response: 'Thank you, it was good working with your family.', response_at: iso(-19), env: 'demo', created_at: iso(-20) });
  await d.insert('ks_reviews', { id: 'demo-rv-2', connection_id: 'demo-cn-ananya-swarna-done', author_id: 'demo-worker-02', author_role: 'worker', target_id: 'demo-household-01', rating: 4, aspects: { communication: 4, reliability: 4 }, text: 'Clear about the work and paid on time.', response: null, response_at: null, env: 'demo', created_at: iso(-20) });
  const msg = (id: string, c: string, r: 'worker' | 'household', text: string, at: string) => d.insert('ks_messages', { id, connection_id: c, sender_role: r, text, via: 'text', env: 'demo', created_at: at });
  await msg('demo-ms-1', 'demo-cn-ananya-lakshmi', 'household', 'Hello Lakshmi garu, we need help with evening cooking and kitchen cleaning, 4 days a week.', iso(-47));
  await msg('demo-ms-2', 'demo-cn-ananya-lakshmi', 'worker', 'I can come 3 to 5 pm. For 4 days I ask ₹7,500 a month because Saturday includes deep cleaning.', iso(-45));
  await msg('demo-ms-3', 'demo-cn-ananya-meena', 'worker', 'I am interested. I can do cleaning in the morning; cooking only simple breakfast.', iso(-2));
  await msg('demo-ms-4', 'demo-cn-ananya-meena', 'household', 'Thanks Meena. Can you come 7 to 10 am, Monday to Saturday?', iso(-1));
  await msg('demo-ms-5', 'demo-cn-rahul-farida', 'household', 'Namaste Farida ji, my father needs day-time care for two weeks after surgery.', iso(-1));

  // ---- work logs linked to arrangements + payments with consistent arithmetic ----
  const linked = (connId: string, days: number[], from: number, pay: number, duties: Duty[], hours: number): WorkRecord[] => {
    const out: WorkRecord[] = [];
    for (let ago = from; ago >= 1; ago--) {
      const dt = addDays(today, -ago);
      if (!days.includes(dt.getDay())) continue;
      out.push({ id: `demo-wr-${connId}-${ymd(dt)}`, date: ymd(dt), householdId: 'c-' + connId, duties, hours, expectedPay: pay, receivedPay: 0, paymentStatus: 'pending', notes: '', source: 'demo', confirmedAt: dt.toISOString(), demo: true });
    }
    return out;
  };
  const addArrangement = async (workerId: string, c: Connection, hhName: string, area: string, t: Terms, records: WorkRecord[], payments: Omit<Payment, 'env' | 'worker_id' | 'household_id' | 'connection_id' | 'idem_key' | 'unallocated'>[]) => {
    const [row] = await d.select<{ id: string; data: AppData; rev: number }>('ks_ledgers', { id: workerId });
    let recs = [...row.data.records, ...records];
    const saved: Payment[] = [];
    for (const p of payments) {
      let unallocated = 0;
      if (p.applied_at) { const r = allocatePayment(recs, 'c-' + c.id, p.amount); recs = r.records; unallocated = r.unallocated; }
      saved.push({ ...p, connection_id: c.id, worker_id: c.worker_id, household_id: c.household_id, unallocated, idem_key: null, env: 'demo' });
    }
    recs = recs.map((r) => ({ ...r, paymentStatus: statusFor(r.expectedPay, r.receivedPay) })).sort((a, b) => b.date.localeCompare(a.date));
    const data: AppData = {
      ...row.data, records: recs,
      households: [...row.data.households, { id: 'c-' + c.id, names: { te: hhName, hi: hhName, en: hhName }, area }],
      agreements: [{ id: 'ag-' + c.id, householdId: 'c-' + c.id, duties: t.duties, days: t.days, startTime: t.start_time, endTime: t.end_time, monthlySalary: t.pay_amount, startDate: t.start_date, notes: `₹${t.pay_amount} / month, paid monthly. ${t.notes}`, status: 'active', acknowledgement: 'employer_acknowledged', connectionId: c.id, version: c.confirmed_version, demo: true }, ...row.data.agreements],
    };
    await d.update('ks_ledgers', { id: workerId }, { data, rev: row.rev + 1, updated_at: nowIso() });
    for (const p of saved) await d.insert('ks_payments', p);
  };
  // Lakshmi ↔ Ananya: ₹7,500/month over 4 days/week ≈ ₹430 per visit. ₹5,000 paid & acknowledged; ₹1,500 recorded by household, awaiting Lakshmi's acknowledgement.
  await addArrangement('demo-worker-01', conns[0], 'Ananya Rao', 'KPHB Colony', T1b, linked('demo-cn-ananya-lakshmi', [1, 3, 5, 6], 40, 430, ['cooking', 'cleaning'], 2), [
    { id: 'demo-py-al-1', amount: 5000, paid_on: day(-12), recorded_by: 'household', acknowledged_at: iso(-11), applied_at: iso(-11), note: 'First month (part)', created_at: iso(-12) },
    { id: 'demo-py-al-2', amount: 1500, paid_on: day(-2), recorded_by: 'household', acknowledged_at: null, applied_at: null, note: 'Advance for this week', created_at: iso(-2) },
  ]);
  // Swarna ↔ Rahul: ₹4,500/month over 5 days ≈ ₹210 per visit. ₹2,000 recorded by Swarna (applied), not yet acknowledged by Rahul.
  await addArrangement('demo-worker-02', conns[1], 'Rahul Mehta', 'Madhapur', T2, linked('demo-cn-rahul-swarna', [1, 2, 3, 4, 5], 20, 210, ['cooking'], 2), [
    { id: 'demo-py-rs-1', amount: 2000, paid_on: day(-6), recorded_by: 'worker', acknowledged_at: null, applied_at: iso(-6), note: 'Cash received', created_at: iso(-6) },
  ]);

  // ---- notifications ----
  const nt = (id: string, user: string, kind: string, params: Record<string, string | number>, link: string, at: string, read = false) =>
    d.insert('ks_notifications', { id, user_id: user, kind, params, link, read_at: read ? at : null, env: 'demo', created_at: at });
  await nt('demo-nt-1', 'demo-worker-03', 'invite_received', { name: 'Rahul Mehta' }, '/connections/demo-cn-rahul-farida', iso(-1));
  await nt('demo-nt-2', 'demo-worker-01', 'payment_recorded', { name: 'Ananya Rao', amount: 1500 }, '/connections/demo-cn-ananya-lakshmi', iso(-2));
  await nt('demo-nt-3', 'demo-household-01', 'interest_received', { name: 'Meena' }, '/connections/demo-cn-ananya-meena', iso(-2), true);
  await nt('demo-nt-4', 'demo-household-01', 'message', { name: 'Meena' }, '/connections/demo-cn-ananya-meena', iso(-1));
  await nt('demo-nt-5', 'demo-household-02', 'payment_recorded', { name: 'Swarna', amount: 2000 }, '/connections/demo-cn-rahul-swarna', iso(-6));
  return { accounts: DEMO_ACCOUNTS.length, requirements: reqs.length, availability: avs.length, connections: conns.length };
}

/** Seeds once if the demo accounts are missing (first demo login on a fresh database). */
let seeding: Promise<unknown> | null = null;
export async function ensureDemo(d: Db = db()) {
  const [u] = await d.select('ks_users', { id: 'demo-worker-01' });
  if (u) return;
  // Two phones signing in at once on a fresh database: seed once per process; if another server instance won the race, use its data.
  seeding ??= seedDemo(d).catch(async (e) => {
    await new Promise((r) => setTimeout(r, 1500));
    const [again] = await d.select('ks_users', { id: 'demo-worker-01' });
    if (!again) throw e;
  }).finally(() => { seeding = null; });
  await seeding;
}

// ---------------- showcase spaces: N private copies of the sample world, one per evaluation table ----------------
/**
 * Space k (1..SPACES) is the same story as the sample world, but every id/link is rewritten `demo-…` → `w{k}-…`
 * and every row is tagged env `w{k}`. All reads filter by the signed-in user's env, so spaces never see each other.
 * ponytail: rewrite-on-the-way-in proxy reuses the tested seed instead of a second seeding code path.
 */
export const SPACES = 6;
const SHOWCASE_USERS: Record<string, string> = { ananya: 'demo-household-01', rahul: 'demo-household-02', lakshmi: 'demo-worker-01', swarna: 'demo-worker-02', farida: 'demo-worker-03', meena: 'demo-worker-04' };
export const spaceEnv = (k: number) => `w${k}`;
const rewrite = <T,>(x: T, k: number): T => (x == null ? x : JSON.parse(JSON.stringify(x).replace(/demo-/g, `w${k}-`).replace(/DEMO-/g, `W${k}-`).replace(/"env":"demo"/g, `"env":"w${k}"`)));
function spaceDb(d: Db, k: number): Db {
  return {
    kind: d.kind,
    select: (t, where, o) => d.select(t, rewrite(where, k), o),
    insert: (t, row) => d.insert(t, rewrite(row, k)),
    update: (t, where, patch) => d.update(t, rewrite(where, k), rewrite(patch, k)),
    remove: (t, where) => d.remove(t, rewrite(where, k)),
  };
}
/** `ananya3` → { k: 3, id: 'w3-household-01' }; null for anything that isn't a showcase username. */
export function resolveShowcase(username: unknown): { k: number; id: string } | null {
  const m = typeof username === 'string' ? /^([a-z]+)([1-9])$/.exec(username.trim().toLowerCase()) : null;
  if (!m || !SHOWCASE_USERS[m[1]] || Number(m[2]) > SPACES) return null;
  const k = Number(m[2]);
  return { k, id: SHOWCASE_USERS[m[1]].replace('demo-', `w${k}-`) };
}
const spaceSeeding = new Map<number, Promise<unknown>>();
/** Creates space k on first use (idempotent per process; tolerant of a parallel first sign-in on another instance). */
export async function ensureSpace(k: number, d: Db = db()) {
  const [u] = await d.select('ks_users', { id: `w${k}-worker-01` });
  if (u) return;
  if (!spaceSeeding.has(k)) spaceSeeding.set(k, seedDemo(spaceDb(d, k)).catch(async (e) => {
    await new Promise((r) => setTimeout(r, 1500));
    const [again] = await d.select('ks_users', { id: `w${k}-worker-01` });
    if (!again) throw e;
  }).finally(() => spaceSeeding.delete(k)));
  await spaceSeeding.get(k);
}
/** Resets ONLY space k back to its starting story. */
export async function resetSpace(k: number, d: Db = db()) {
  await seedDemo(spaceDb(d, k));
}
export const spaceOf = (env: string) => (/^w([1-9])$/.test(env) ? Number(env.slice(1)) : null);
