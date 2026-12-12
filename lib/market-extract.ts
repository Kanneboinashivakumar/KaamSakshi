// Rule-based extraction for marketplace voice flows (availability, requirement, search, terms). Used when Gemini is not
// configured/fails, and to sanitise Gemini output. Same principle as work logging: unknown ⇒ null + a clarifying question.
import { addDays, DUTIES, ymd, type Duty, type Lang } from './data.ts';
import { wordsToDigits } from './fallback.ts';
import { findLocality } from './geo.ts';
import { SERVICES, type PayUnit, type Service } from './market.ts';

const SVC: [Service, RegExp][] = [
  ['eldercare', /elder|old (?:age|person|man|woman|father|mother|parent)|patient|senior|caretaker|attendant|care (?:of|for) (?:my |our )?(?:father|mother|dad|mom|parent|grand)|వృద్ధ|పెద్దవాళ్ల|ముసలి|నాన్న|తాతయ్య|अम्मा|बुज़ुर्ग|बुजुर्ग|बीमार|बुढ़|पिताजी|माताजी|दादा|दादी/i],
  ['childcare', /child|baby|kid|nanny|babysit|పిల్ల|పాప|బాబు|बच्च|शिशु/i],
  ['gardening', /garden|plants?\b|lawn|తోట|మొక్క|बाग|पौध/i],
  ['cooking', /cook|meal|breakfast|lunch|dinner|kitchen|వంట|టిఫిన్|खाना|रसोई|भोजन/i],
  ['cleaning', /clean|sweep|mop|dust|శుభ్ర|క్లీన|ఊడ్చ|తుడ|सफ़ाई|सफाई|झाड़ू|पोछा/i],
  ['washing', /laundry|wash(?:ing)? clothes|clothes|బట్టలు|कपड़े/i],
];
export const detectServices = (t: string) => SVC.filter(([, rx]) => rx.test(t)).map(([s]) => s);

const WD: [number, RegExp][] = [
  [0, /sunday|\bsun\b|ఆదివారం|रविवार|इतवार/i], [1, /monday|\bmon\b|సోమవారం|सोमवार/i], [2, /tuesday|\btue\b|మంగళవారం|मंगलवार/i],
  [3, /wednesday|\bwed\b|బుధవారం|बुधवार/i], [4, /thursday|\bthu\b|గురువారం|గురు వారం|गुरुवार|बृहस्पतिवार/i], [5, /friday|\bfri\b|శుక్రవారం|शुक्रवार/i], [6, /saturday|\bsat\b|శనివారం|शनिवार/i],
];
const RX = {
  recurring: /every|daily|each (?:day|week)|weekdays|regular|ప్రతి|రోజూ|రోజు కూడా|వారానికి|हर|रोज़|रोज|रोजाना|नियमित/i,
  weekdays: /weekdays|monday to friday|mon(?:day)?\s*-\s*fri|సోమవారం నుండి శుక్రవారం|सोमवार से शुक्रवार/i,
  monSat: /monday to saturday|mon(?:day)?\s*-\s*sat|సోమవారం నుండి శనివారం|सोमवार से शनिवार/i,
  everyDay: /every ?day|daily|all days|ప్రతి రోజు|రోజూ|हर दिन|रोज़|रोज|रोजाना/i,
  today: /today|ఈరోజు|ఇవాళ|ఈ రోజు|आज/i,
  tomorrow: /tomorrow|రేపు|कल/i,
  dayAfter: /day after tomorrow|ఎల్లుండి|परसों/i,
  once: /once|one ?time|one day|just (?:one|a) day|only (?:on|for)|ఒక్క రోజు|ఒకసారి|एक दिन|एक बार/i,
  duration: /(\d+)\s*(days?|weeks?|months?|రోజులు|రోజుల|వారాలు|వారాల|నెలలు|दिन|हफ़्ते|हफ्ते|सप्ताह|महीने)/i,
  money: /(?:₹|rs\.?|inr)\s*(\d[\d,]*)|(\d[\d,]*)\s*(?:rupees|rs\b|₹|రూపాయ|रुपये|रुपए|रुपया)/gi,
  perMonth: /per month|a month|monthly|\/\s*month|నెలకు|నెలకి|నెలసరి|महीना|महीने का|प्रति माह|मासिक/i,
  perDay: /per day|a day|daily wage|\/\s*day|రోజుకు|రోజుకి|प्रति दिन|रोज़ का|एक दिन का|दिन के/i,
  perHour: /per hour|an hour|hourly|\/\s*hour|గంటకు|గంటకి|प्रति घंटा|घंटे का/i,
  perVisit: /per visit|each visit|one time pay|ఒక్కసారికి|हर बार/i,
  morning: /morning|ఉదయం|పొద్దున|सुबह/i,
  evening: /evening|night|సాయంత్రం|రాత్రి|शाम|रात/i,
  afternoon: /afternoon|మధ్యాహ్నం|दोपहर/i,
};

/** "9 AM to 1 PM", "9 to 1", "ఉదయం 9 నుండి 1 వరకు", "सुबह 9 से 1 बजे तक" → ["09:00","13:00"]. */
export function parseTimeRange(raw: string): [string, string] | null {
  const t = wordsToDigits(raw).toLowerCase();
  const m = t.match(/(\d{1,2})(?:\s*[:.]\s*(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:గంటల?|बजे)?\s*(?:to|-|–|till|until|upto|up to|నుండి|నుంచి|से)\s*(\d{1,2})(?:\s*[:.]\s*(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/);
  if (!m) return null;
  let h1 = Number(m[1]), h2 = Number(m[4]);
  const m1 = m[2] ?? '00', m2 = m[5] ?? '00';
  const ap1 = m[3]?.[0], ap2 = m[6]?.[0];
  if (h1 > 23 || h2 > 23) return null;
  const pmCtx = RX.evening.test(t) || RX.afternoon.test(t);
  if (ap1 === 'p' && h1 < 12) h1 += 12;
  if (ap1 === 'a' && h1 === 12) h1 = 0;
  if (!ap1 && pmCtx && !RX.morning.test(t) && h1 < 12) h1 += 12;
  if (!ap1 && !pmCtx && h1 >= 1 && h1 <= 5) h1 += 12; // "2 to 5" with no context = afternoon
  if (ap2 === 'p' && h2 < 12) h2 += 12;
  if (ap2 === 'a' && h2 === 12) h2 = 0;
  if (!ap2 && h2 <= h1 && h2 + 12 <= 23) h2 += 12; // "9 to 1" → 13:00
  if (h2 <= h1 && !(h2 === h1 && m2 > m1)) return null;
  const f = (h: number, mm: string) => `${String(h).padStart(2, '0')}:${mm}`;
  return [f(h1, m1), f(h2, m2)];
}

export function parseDays(t: string): number[] {
  if (RX.monSat.test(t)) return [1, 2, 3, 4, 5, 6];
  if (RX.weekdays.test(t)) return [1, 2, 3, 4, 5];
  if (RX.everyDay.test(t)) return [0, 1, 2, 3, 4, 5, 6];
  return WD.filter(([, rx]) => rx.test(t)).map(([d]) => d);
}

/** Next date for relative/weekday words. Hindi "कल" is read as tomorrow because these flows talk about the future. */
export function parseDate(t: string, now: Date): string | null {
  if (RX.dayAfter.test(t)) return ymd(addDays(now, 2));
  if (RX.tomorrow.test(t)) return ymd(addDays(now, 1));
  if (RX.today.test(t)) return ymd(now);
  const iso = t.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const wd = WD.find(([, rx]) => rx.test(t));
  if (wd && !RX.recurring.test(t)) { const diff = (wd[0] - now.getDay() + 7) % 7 || 7; return ymd(addDays(now, diff)); }
  return null;
}

export function parseMoney(raw: string): { amounts: number[]; unit: PayUnit | null } {
  const t = wordsToDigits(raw);
  const amounts = [...t.matchAll(RX.money)].map((m) => Number((m[1] || m[2]).replace(/,/g, ''))).filter((n) => n > 0 && n <= 500000);
  if (!amounts.length) { const r = t.match(/(\d[\d,]{2,})\s*(?:-|to|నుండి|से)\s*(\d[\d,]{2,})/); if (r) amounts.push(Number(r[1].replace(/,/g, '')), Number(r[2].replace(/,/g, ''))); }
  if (!amounts.length) { const m = t.match(/(?<![\d:.])(\d[\d,]{2,5})\s*(?:per|a|\/)\s*(?:month|day|hour|visit|week)/i); if (m) amounts.push(Number(m[1].replace(/,/g, ''))); } // "7000 per month" without a currency word
  const unit: PayUnit | null = RX.perHour.test(t) ? 'hour' : RX.perDay.test(t) ? 'day' : RX.perMonth.test(t) ? 'month' : RX.perVisit.test(t) ? 'visit' : null;
  return { amounts, unit };
}

const localityText = (t: string) => {
  const k = findLocality(t);
  if (k) return k.name;
  const m = t.match(/\b(?:near|in|at|around)\s+([A-Z][\w]*(?:\s+[A-Z][\w]*){0,2})/);
  return m ? m[1] : null;
};

// ---------------- availability ----------------
export interface AvailabilityDraft { services: Service[]; kind: 'temporary' | 'recurring' | null; date: string | null; end_date: string | null; days: number[]; start_time: string | null; end_time: string | null; locality_text: string | null; pay_amount: number | null; pay_unit: PayUnit | null }
export function extractAvailability(text: string, now = new Date()): AvailabilityDraft & { missing: string[] } {
  const t = wordsToDigits(text);
  const tr = parseTimeRange(t);
  const recurring = RX.recurring.test(t) || parseDays(t).length > 1;
  const date = recurring ? null : parseDate(t, now);
  const dur = t.match(RX.duration);
  const end = date && dur && /day|రోజ|दिन/i.test(dur[2]) ? ymd(addDays(new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)), Number(dur[1]) - 1)) : date;
  const money = parseMoney(t);
  const d: AvailabilityDraft = {
    services: detectServices(t), kind: recurring ? 'recurring' : date ? 'temporary' : null, date, end_date: end,
    days: recurring ? parseDays(t) : [], start_time: tr?.[0] ?? null, end_time: tr?.[1] ?? null,
    locality_text: localityText(text), pay_amount: money.amounts[0] ?? null, pay_unit: money.amounts.length ? money.unit : null,
  };
  return { ...d, missing: availabilityMissing(d) };
}
export function availabilityMissing(d: AvailabilityDraft) {
  const m: string[] = [];
  if (!d.services.length) m.push('services');
  if (!d.kind || (d.kind === 'temporary' && !d.date) || (d.kind === 'recurring' && !d.days.length)) m.push('when');
  if (!d.start_time || !d.end_time) m.push('time');
  if (!d.locality_text) m.push('locality');
  return m;
}

// ---------------- requirement ----------------
export interface RequirementDraft { service: Service | null; duties: Duty[]; locality_text: string | null; frequency: 'one_time' | 'temporary' | 'recurring' | null; days: number[]; start_time: string | null; end_time: string | null; start_date: string | null; duration_days: number | null; budget_min: number | null; budget_max: number | null; pay_unit: PayUnit | null; notes: string | null }
export function extractRequirement(text: string, now = new Date()): RequirementDraft & { missing: string[] } {
  const t = wordsToDigits(text);
  const sv = detectServices(t);
  const tr = parseTimeRange(t);
  const dur = t.match(RX.duration);
  const durDays = dur ? Number(dur[1]) * (/week|వార|हफ़्ते|हफ्ते|सप्ताह/i.test(dur[2]) ? 7 : /month|నెల|महीने/i.test(dur[2]) ? 30 : 1) : null;
  const recurring = RX.recurring.test(t) || parseDays(t).length > 1;
  const frequency = durDays ? 'temporary' : recurring ? 'recurring' : RX.once.test(t) || parseDate(t, now) ? 'one_time' : null;
  const money = parseMoney(t);
  const amts = money.amounts;
  const d: RequirementDraft = {
    service: sv[0] ?? null, duties: sv.filter((s) => (DUTIES as readonly string[]).includes(s)) as Duty[],
    locality_text: localityText(text), frequency, days: frequency === 'recurring' ? parseDays(t) : [],
    start_time: tr?.[0] ?? null, end_time: tr?.[1] ?? null,
    start_date: parseDate(t, now) ?? (/from next week|next week|వచ్చే వారం|अगले हफ़्ते|अगले हफ्ते/i.test(t) ? ymd(addDays(now, 7 - ((now.getDay() + 6) % 7))) : null),
    duration_days: durDays,
    budget_min: amts.length > 1 ? Math.min(...amts) : amts[0] ?? null, budget_max: amts.length > 1 ? Math.max(...amts) : amts[0] ?? null,
    pay_unit: amts.length ? money.unit : null, notes: null,
  };
  return { ...d, missing: requirementMissing(d) };
}
export function requirementMissing(d: RequirementDraft) {
  const m: string[] = [];
  if (!d.service) m.push('service');
  if (!d.locality_text) m.push('locality');
  if (!d.frequency || (d.frequency === 'recurring' && !d.days.length)) m.push('frequency');
  if (!d.start_time || !d.end_time) m.push('time');
  if (!d.start_date) m.push('start_date');
  if (d.budget_max == null) m.push('budget');
  return m;
}

// ---------------- search ----------------
export interface SearchDraft { service: Service | null; locality_text: string | null; time: 'morning' | 'afternoon' | 'evening' | null; day: number | null; lang: Lang | null; max_pay: number | null }
export function extractSearch(text: string): SearchDraft {
  const t = wordsToDigits(text);
  const money = parseMoney(t);
  return {
    service: detectServices(t)[0] ?? null, locality_text: localityText(text),
    time: RX.morning.test(t) ? 'morning' : RX.afternoon.test(t) ? 'afternoon' : RX.evening.test(t) ? 'evening' : null,
    day: parseDays(t).length === 1 ? parseDays(t)[0] : null,
    lang: /telugu|తెలుగు|तेलुगु/i.test(t) ? 'te' : /hindi|హిందీ|हिंदी|हिन्दी/i.test(t) ? 'hi' : /english|ఇంగ్లీష్|अंग्रेज़ी|अंग्रेजी/i.test(t) ? 'en' : null,
    max_pay: money.amounts.length ? Math.max(...money.amounts) : null,
  };
}

// ---------------- negotiation terms (proposal prefill only — never accepted automatically) ----------------
export interface TermsDraft { duties: Duty[]; days: number[]; start_time: string | null; end_time: string | null; start_date: string | null; pay_amount: number | null; pay_unit: PayUnit | null; trial_days: number | null }
export function extractTerms(text: string, now = new Date()): TermsDraft {
  const t = wordsToDigits(text);
  const tr = parseTimeRange(t);
  const money = parseMoney(t);
  const trial = t.match(/(\d+)\s*(?:-|\s)?days?\s*trial|trial (?:of |for )?(\d+)\s*days?|(\d+)\s*రోజుల? ట్రయల్|(\d+)\s*दिन (?:का )?ट्रायल/i);
  return {
    duties: detectServices(t).filter((s) => (DUTIES as readonly string[]).includes(s)) as Duty[], days: parseDays(t), start_time: tr?.[0] ?? null, end_time: tr?.[1] ?? null,
    start_date: parseDate(t, now), pay_amount: money.amounts.length ? Math.max(...money.amounts) : null, pay_unit: money.amounts.length ? money.unit : null,
    trial_days: trial ? Number(trial[1] || trial[2] || trial[3] || trial[4]) : null,
  };
}

// ---------------- sanitising untrusted (LLM) output ----------------
const svc = (v: unknown) => ((SERVICES as readonly string[]).includes(v as string) ? (v as Service) : null);
const tm = (v: unknown) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
const dt = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
const n = (v: unknown, max = 500000) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max ? Math.round(v) : null);
const dys = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= 6))].sort() : []);
const unit = (v: unknown) => (['month', 'day', 'hour', 'visit'].includes(v as string) ? (v as PayUnit) : null);
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : null);
const dutiesOf = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is Duty => (DUTIES as readonly string[]).includes(x as string)))] : []);

export function sanitizeAvailability(o: Record<string, unknown>): AvailabilityDraft & { missing: string[] } {
  const d: AvailabilityDraft = {
    services: Array.isArray(o.services) ? [...new Set(o.services.map(svc).filter((x): x is Service => !!x))] : [],
    kind: o.kind === 'recurring' || o.kind === 'temporary' ? o.kind : null, date: dt(o.date), end_date: dt(o.end_date) ?? dt(o.date), days: dys(o.days),
    start_time: tm(o.start_time), end_time: tm(o.end_time), locality_text: str(o.locality), pay_amount: n(o.pay_amount), pay_unit: unit(o.pay_unit),
  };
  if (d.start_time && d.end_time && d.start_time >= d.end_time) { d.start_time = null; d.end_time = null; }
  return { ...d, missing: availabilityMissing(d) };
}
export function sanitizeRequirement(o: Record<string, unknown>): RequirementDraft & { missing: string[] } {
  const d: RequirementDraft = {
    service: svc(o.service), duties: dutiesOf(o.duties), locality_text: str(o.locality),
    frequency: ['one_time', 'temporary', 'recurring'].includes(o.frequency as string) ? (o.frequency as RequirementDraft['frequency']) : null,
    days: dys(o.days), start_time: tm(o.start_time), end_time: tm(o.end_time), start_date: dt(o.start_date), duration_days: n(o.duration_days, 365),
    budget_min: n(o.budget_min), budget_max: n(o.budget_max) ?? n(o.budget_min), pay_unit: unit(o.pay_unit), notes: typeof o.notes === 'string' ? o.notes.slice(0, 300) : null,
  };
  if (d.start_time && d.end_time && d.start_time >= d.end_time) { d.start_time = null; d.end_time = null; }
  if (d.budget_min != null && d.budget_max != null && d.budget_min > d.budget_max) [d.budget_min, d.budget_max] = [d.budget_max, d.budget_min];
  return { ...d, missing: requirementMissing(d) };
}
export function sanitizeSearch(o: Record<string, unknown>): SearchDraft {
  return { service: svc(o.service), locality_text: str(o.locality), time: ['morning', 'afternoon', 'evening'].includes(o.time as string) ? (o.time as SearchDraft['time']) : null, day: Number.isInteger(o.day) && (o.day as number) >= 0 && (o.day as number) <= 6 ? (o.day as number) : null, lang: ['te', 'hi', 'en'].includes(o.lang as string) ? (o.lang as Lang) : null, max_pay: n(o.max_pay) };
}
export function sanitizeTerms(o: Record<string, unknown>): TermsDraft {
  const st = tm(o.start_time), et = tm(o.end_time);
  return { duties: dutiesOf(o.duties), days: dys(o.days), start_time: st && et && st < et ? st : null, end_time: st && et && st < et ? et : null, start_date: dt(o.start_date), pay_amount: n(o.pay_amount), pay_unit: unit(o.pay_unit), trial_days: n(o.trial_days, 60) };
}
