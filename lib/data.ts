// Shared, framework-free data model. Used by the client store, server routes and tests.

export type Lang = 'te' | 'hi' | 'en';
export type PayStatus = 'paid' | 'partial' | 'pending';
export const DUTIES = ['cleaning', 'cooking', 'washing', 'dishes', 'childcare', 'eldercare', 'gardening', 'other'] as const;
export type Duty = (typeof DUTIES)[number];

export interface Household {
  id: string;
  names: Record<Lang, string>; // person name used as "<name> gaari illu"
  area?: string;
}

export interface WorkRecord {
  id: string;
  date: string; // YYYY-MM-DD
  householdId: string;
  duties: Duty[];
  hours: number;
  expectedPay: number;
  receivedPay: number;
  paymentStatus: PayStatus;
  notes: string;
  source: 'voice' | 'text' | 'demo' | 'manual';
  confidence?: number; // 0..1 from extraction
  transcript?: string;
  confirmedAt: string; // ISO timestamp of the worker's explicit confirmation
  householdAckAt?: string; // set when the linked household acknowledged this record (marketplace arrangements)
  demo?: boolean;
}

export interface Agreement {
  id: string;
  householdId: string;
  duties: Duty[];
  days: number[]; // 0=Sun..6=Sat
  startTime: string; // HH:MM
  endTime: string;
  monthlySalary: number;
  startDate: string;
  endDate?: string;
  notes: string;
  status: 'active' | 'ended';
  // Worker-recorded unless the worker marks that the employer acknowledged it. Never "signed/verified".
  acknowledgement: 'worker_recorded' | 'employer_acknowledged';
  connectionId?: string; // set when both parties confirmed this version in KaamSakshi
  version?: number;
  demo?: boolean;
}

export interface Reminder {
  id: string;
  householdId: string;
  amount: number;
  dueDate: string;
  repeat: 'once' | 'weekly' | 'monthly';
  time: string;
  note: string;
  done: boolean;
  history?: { at: string; action: 'shared' | 'copied' }[]; // when the worker herself shared a follow-up
  demo?: boolean;
}

export interface Profile {
  name: Record<Lang, string>;
  phone: string;
  area: string;
  workingSince: number; // year
  skills: Duty[];
  languages: Lang[];
}

export interface Settings {
  lang: Lang;
  onboarded: boolean;
  voiceReplies: boolean;
  notifications: boolean;
  textSize: 'normal' | 'large';
  highContrast: boolean;
}

export interface AppData {
  version: 1;
  households: Household[];
  records: WorkRecord[];
  agreements: Agreement[];
  reminders: Reminder[];
  profile: Profile;
  settings: Settings;
  demoSeeded: boolean;
}

// ---------- dates ----------
export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const monthKey = (s: string) => s.slice(0, 7);
export const todayYmd = () => ymd(new Date());

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// ---------- seed ----------
const HH: Household[] = [
  { id: 'h-ramya', names: { te: 'రమ్య', hi: 'रम्या', en: 'Ramya' }, area: 'Kukatpally' },
  { id: 'h-shekhar', names: { te: 'శేఖర్', hi: 'शेखर', en: 'Shekhar' }, area: 'KPHB Colony' },
  { id: 'h-priya', names: { te: 'ప్రియ', hi: 'प्रिया', en: 'Priya' }, area: 'Miyapur' },
  { id: 'h-anil', names: { te: 'అనిల్', hi: 'अनिल', en: 'Anil' }, area: 'Moosapet' },
];

// days-ago ranges are inclusive [from, to]; weekdays 0=Sun
const PLAN = [
  { h: 'h-ramya', days: [1, 2, 3, 4, 5], hours: 4, pay: 240, duties: ['cleaning', 'cooking'] as Duty[], from: 160, to: 0 },
  { h: 'h-shekhar', days: [1, 3, 5, 6], hours: 3, pay: 280, duties: ['cleaning', 'washing'] as Duty[], from: 125, to: 0 },
  { h: 'h-priya', days: [2, 4], hours: 2, pay: 300, duties: ['cooking'] as Duty[], from: 70, to: 0 },
  { h: 'h-anil', days: [2, 4, 6], hours: 2, pay: 200, duties: ['dishes', 'cleaning'] as Duty[], from: 160, to: 85 },
];


export function seedData(now = new Date()): AppData {
  let s = 7; // deterministic PRNG so demo data is stable for a given day
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const records: WorkRecord[] = [];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let ago = 160; ago >= 0; ago--) {
    const d = addDays(today, -ago);
    for (const p of PLAN) {
      if (ago > p.from || ago < p.to || !p.days.includes(d.getDay())) continue;
      if (rnd() < 0.07) continue; // occasional leave day
      if (ago === 0 && p.h !== 'h-ramya') continue; // today: one entry so far
      const extra = rnd() < 0.08 ? 1 : 0;
      const expected = p.pay + extra * 80;
      let received = expected;
      let status: PayStatus = 'paid';
      if (p.h === 'h-priya' && ago <= 14) { received = 0; status = 'pending'; }
      else if (p.h === 'h-shekhar' && ago <= 8 && ago >= 2 && d.getDay() === 3) { received = 150; status = 'partial'; }
      const note = extra ? 'Extra help in kitchen for guests' : rnd() < 0.04 ? 'Left early, child unwell' : '';
      records.push({
        id: `seed-${ymd(d)}-${p.h}`,
        date: ymd(d),
        householdId: p.h,
        duties: p.duties,
        hours: p.hours + extra,
        expectedPay: expected,
        receivedPay: received,
        paymentStatus: status,
        notes: note,
        source: 'demo',
        confirmedAt: d.toISOString(),
        demo: true,
      });
    }
  }
  const startOf = (ago: number) => ymd(addDays(today, -ago));
  return {
    version: 1,
    households: HH.map((h) => ({ ...h })),
    records: records.reverse(),
    agreements: [
      { id: 'a-ramya', householdId: 'h-ramya', duties: ['cleaning', 'cooking'], days: [1, 2, 3, 4, 5], startTime: '07:00', endTime: '11:00', monthlySalary: 5200, startDate: startOf(160), notes: 'Sweeping, mopping, breakfast and lunch preparation.', status: 'active', acknowledgement: 'employer_acknowledged', demo: true },
      { id: 'a-shekhar', householdId: 'h-shekhar', duties: ['cleaning', 'washing'], days: [1, 3, 5, 6], startTime: '11:30', endTime: '14:30', monthlySalary: 4600, startDate: startOf(125), notes: 'House cleaning and washing clothes.', status: 'active', acknowledgement: 'worker_recorded', demo: true },
      { id: 'a-priya', householdId: 'h-priya', duties: ['cooking'], days: [2, 4], startTime: '17:00', endTime: '19:00', monthlySalary: 2600, startDate: startOf(70), notes: 'Evening cooking, 2 days a week.', status: 'active', acknowledgement: 'worker_recorded', demo: true },
      { id: 'a-anil', householdId: 'h-anil', duties: ['dishes', 'cleaning'], days: [2, 4, 6], startTime: '15:00', endTime: '17:00', monthlySalary: 2800, startDate: startOf(160), endDate: startOf(85), notes: 'Family moved out of the area.', status: 'ended', acknowledgement: 'worker_recorded', demo: true },
    ],
    reminders: [
      { id: 'r-priya', householdId: 'h-priya', amount: 0, dueDate: startOf(-3), repeat: 'once', time: '09:00', note: 'Ask about pending cooking payment.', done: false, demo: true },
    ],
    profile: {
      name: { te: 'లక్ష్మి', hi: 'लक्ष्मी', en: 'Lakshmi' },
      phone: '+91 98765 43210',
      area: 'Kukatpally, Hyderabad',
      workingSince: now.getFullYear() - 8,
      skills: ['cleaning', 'cooking', 'washing', 'dishes', 'eldercare'],
      languages: ['te', 'hi'],
    },
    settings: { lang: 'te', onboarded: false, voiceReplies: true, notifications: true, textSize: 'normal', highContrast: false },
    demoSeeded: true,
  };
}

export function emptyData(settings: Settings, profile: Profile): AppData {
  return { version: 1, households: [], records: [], agreements: [], reminders: [], profile, settings, demoSeeded: false };
}

// ---------- selectors ----------
export interface Totals { earned: number; received: number; pending: number; days: number; hours: number; count: number; households: number }

export function totals(records: WorkRecord[]): Totals {
  const days = new Set<string>();
  const hh = new Set<string>();
  let earned = 0, received = 0, hours = 0;
  for (const r of records) {
    earned += r.expectedPay;
    received += Math.min(r.receivedPay, r.expectedPay || r.receivedPay);
    hours += r.hours;
    days.add(r.date);
    hh.add(r.householdId);
  }
  return { earned, received, pending: Math.max(0, earned - received), days: days.size, hours, count: records.length, households: hh.size };
}

export const inMonth = (records: WorkRecord[], ym: string) => records.filter((r) => monthKey(r.date) === ym);
export const prevMonthKey = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

/** Last n months (oldest first) with earned totals. */
export function monthlyTrend(records: WorkRecord[], n = 6, now = new Date()) {
  const out: { ym: string; earned: number; received: number }[] = [];
  let ym = monthKey(ymd(now));
  for (let i = 0; i < n; i++) {
    const t = totals(inMonth(records, ym));
    out.unshift({ ym, earned: t.earned, received: t.received });
    ym = prevMonthKey(ym);
  }
  return out;
}

export function weekRecords(records: WorkRecord[], now = new Date()) {
  const start = ymd(addDays(now, -((now.getDay() + 6) % 7))); // Monday
  return records.filter((r) => r.date >= start && r.date <= ymd(now));
}

/** Outstanding balance per household across all records. */
export function pendingByHousehold(records: WorkRecord[]) {
  // Outstanding = agreed pay − received, for pending AND partly-paid records. `since`/`until` = unpaid work dates.
  const map = new Map<string, { householdId: string; amount: number; since: string; until: string; count: number; partial: number }>();
  for (const r of records) {
    const due = r.expectedPay - r.receivedPay;
    if (due <= 0 || r.paymentStatus === 'paid') continue;
    const cur = map.get(r.householdId) ?? { householdId: r.householdId, amount: 0, since: r.date, until: r.date, count: 0, partial: 0 };
    cur.amount += due;
    cur.count++;
    if (r.receivedPay > 0) cur.partial++;
    if (r.date < cur.since) cur.since = r.date;
    if (r.date > cur.until) cur.until = r.date;
    map.set(r.householdId, cur);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}

export function statusFor(expected: number, received: number): PayStatus {
  if (received >= expected && expected > 0) return 'paid';
  if (received > 0) return 'partial';
  return 'pending';
}

export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
