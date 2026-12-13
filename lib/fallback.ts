// Deterministic, rule-based fallbacks used when Gemini is not configured or fails.
// Principle: never invent values. Anything not clearly stated stays null and triggers a clarifying question.
import { answerText } from './ask.ts';
import { addDays, DUTIES, ymd, type AppData, type Duty, type Lang, type PayStatus } from './data.ts';

export interface Extraction {
  date: string | null;
  household: string | null; // name as spoken, or matched known household display name
  householdId: string | null;
  duties: Duty[];
  hours: number | null;
  expectedPay: number | null;
  receivedPay: number | null;
  paymentStatus: PayStatus | null;
  notes: string | null;
  uncertain: string[];
  questions: { field: string; question: string }[];
  confidence: number;
}

export type ExtractField = 'date' | 'household' | 'hours' | 'pay' | 'duties';

// ---- number words (Telugu + Hindi) so "నాలుగు గంటలు" or "चार घंटे" parse ----
const UNITS: Record<string, number> = {
  ఒకటి: 1, ఒక: 1, రెండు: 2, మూడు: 3, నాలుగు: 4, ఐదు: 5, అయిదు: 5, ఆరు: 6, ఏడు: 7, ఎనిమిది: 8, తొమ్మిది: 9, పది: 10, పదకొండు: 11, పన్నెండు: 12,
  एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9, दस: 10, ग्यारह: 11, बारह: 12, डेढ़: 1.5, ढाई: 2.5,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  half: 0.5, అర: 0.5, आधा: 0.5,
};
const MULT: Record<string, number> = {
  వంద: 100, వందల: 100, వందలు: 100, వందా: 100, వెయ్యి: 1000, వేల: 1000, వేలు: 1000,
  सौ: 100, हज़ार: 1000, हजार: 1000, hundred: 100, thousand: 1000,
};

/** Replace runs of number words with digits. ponytail: covers 1–12 × hundred/thousand, enough for hours & daily pay. */
const nonLatin = (o: Record<string, number>) => Object.keys(o).filter((k) => !/^[a-z]/.test(k)).sort((a, b) => b.length - a.length).join('|');
const JOINED = new RegExp(`(${nonLatin(UNITS)})(${nonLatin(MULT)})`, 'g'); // speech-to-text often writes "నాలుగువందలు" as one word
export function wordsToDigits(text: string) {
  text = text.replace(JOINED, '$1 $2');
  const tokens = text.split(/(\s+|[,.!?।])/);
  const out: string[] = [];
  let acc = 0, cur = 0, inNum = false;
  const flush = () => { if (inNum) { out.push(String(acc + cur)); acc = 0; cur = 0; inNum = false; } };
  for (const tok of tokens) {
    const w = tok.toLowerCase();
    if (w in UNITS) { cur += UNITS[w]; inNum = true; continue; }
    if (w in MULT && inNum) { acc += (cur || 1) * MULT[w]; cur = 0; continue; }
    if (w in MULT && !inNum) { acc = MULT[w]; inNum = true; continue; }
    if (inNum && /^\s+$/.test(tok)) continue;
    flush();
    out.push(tok);
  }
  flush();
  return out.join('').replace(/(\d)(?=[^\s\d.,])/g, '$1 ');
}

const DUTY_WORDS: [Duty, RegExp][] = [
  ['cleaning', /clean|sweep|mop|dust|శుభ్ర|క్లీన|ఊడ్చ|తుడ|సफ़ाई|सफाई|झाड़ू|पोछा/i],
  ['cooking', /cook|meal|food|kitchen|వంట|कुक|खाना|रसोई/i],
  ['washing', /wash(ed|ing)? cloth|laundry|clothes|బట్ట|ఉతి|कपड़े|कपड़ा/i],
  ['dishes', /dish|utensil|vessel|గిన్నె|అంట్ల|బాసన|बर्तन/i],
  ['childcare', /child|baby|kid|పిల్ల|బాబు|పాప|बच्च/i],
  ['eldercare', /elder|old (man|woman|lady)|grand|patient|వృద్ధ|ముసలి|తాత|అవ్వ|बुज़ुर्ग|बुजुर्ग|दादी|दादा/i],
];

const RX = {
  hours: /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|గంటలు|గంటల|గంట|అవర్స్|అవర్లు|అవర్|घंटे|घंटा|घण्टे|आवर्स|आवर)/i,
  money: /(?:₹|rs\.?|inr)\s*(\d[\d,]*)|(\d[\d,]*)\s*(?:rupees?|rs|రూపాయలు|రూపాయల|रुपये|रुपए|रूपये)/gi,
  notPaid: /not paid|didn'?t pay|haven'?t paid|yet to pay|still due|to be paid|pending|పెండింగ్|పెండింగు|బ్యాలెన్స్|पेंडिंग|पैंडिंग|बैलेंस|baaki|baki|ravali|raavali|ravalsi|ivvaledu|ivvali|bakaya|ఇవ్వలేదు|ఇంకా ఇవ్వ|ఇవ్వాలి|రాలేదు|రావాలి|రావాల్సి|బాకీ|బకాయి|नहीं दि|नहीं मिल|देना है|देने हैं|मिलना है|dena hai|dene hain|milna hai|बाकी|बकाया/i,
  partial: /only|partial|half paid|కొంత|సగం|మాత్రమే|सिर्फ|केवल|आधा/i,
  today: /today|ఈరోజు|ఈ రోజు|ఇవాళ|आज/i,
  yesterday: /yesterday|నిన్న|कल/i,
  dayBefore: /day before yesterday|మొన్న|परसों/i,
};

export function extractFallback(text: string, data: Pick<AppData, 'households'>, lang: Lang, now = new Date()): Extraction {
  const t = wordsToDigits(text);
  const uncertain: string[] = [];

  let date: string | null = null;
  if (RX.dayBefore.test(t)) date = ymd(addDays(now, -2));
  else if (RX.yesterday.test(t)) { date = ymd(addDays(now, -1)); if (/कल/.test(t)) uncertain.push('date'); }
  else if (RX.today.test(t)) date = ymd(now);

  // household: known names first, then "<Name> madam/garu/ji" patterns
  let householdId: string | null = null;
  let household: string | null = null;
  for (const h of data.households) {
    if (Object.values(h.names).some((n) => n && t.toLowerCase().includes(n.toLowerCase()))) { householdId = h.id; household = h.names[lang]; break; }
  }
  if (!householdId) {
    const m = t.match(/([\p{L}\p{M}]+)\s+(?:madam|garu|gari|gaari|sir|ji|గారి|గారు|మేడమ్|మేడం|జీ|जी|मैडम)/iu) || t.match(/at\s+([A-Z][a-z]+)'?s?\s+(?:home|house)/);
    if (m && !/new|కొత్త|नए|నా/i.test(m[1])) household = m[1];
  }

  const duties = DUTY_WORDS.filter(([, rx]) => rx.test(t)).map(([d]) => d);

  const hm = t.match(RX.hours);
  const hours = hm ? Number(hm[1]) : null;

  const amounts: number[] = [];
  for (const m of t.matchAll(RX.money)) amounts.push(Number((m[1] || m[2]).replace(/,/g, '')));
  if (!amounts.length) {
    // Spoken amounts often lack "₹/rupees" ("ఎనిమిది వందలు ఇచ్చారు"): treat other numbers ≥ 50 (not the hours) as money.
    const noHours = hm ? t.replace(hm[0], ' ') : t;
    for (const m of noHours.matchAll(/\d[\d,]*/g)) { const n = Number(m[0].replace(/,/g, '')); if (n >= 50 && n <= 200000) amounts.push(n); }
  }
  if (amounts.length === 1 && /out of|of the|అడిగితే|లో నుండి|में से|मांगे|माँगे/i.test(t)) {
    const noHours = hm ? t.replace(hm[0], ' ') : t;
    for (const m of noHours.matchAll(/\d[\d,]*/g)) { const n = Number(m[0].replace(/,/g, '')); if (n >= 50 && n <= 200000 && !amounts.includes(n)) amounts.push(n); }
  }
  let expectedPay: number | null = null;
  let receivedPay: number | null = null;
  let paymentStatus: PayStatus | null = null;
  if (amounts.length) {
    if (RX.notPaid.test(t) && amounts.length === 1) { expectedPay = amounts[0]; receivedPay = 0; paymentStatus = 'pending'; }
    else if (amounts.length >= 2) {
      expectedPay = Math.max(...amounts); receivedPay = Math.min(...amounts);
      paymentStatus = receivedPay >= expectedPay ? 'paid' : receivedPay > 0 ? 'partial' : 'pending';
      uncertain.push('pay');
    } else if (RX.partial.test(t)) { receivedPay = amounts[0]; paymentStatus = 'partial'; }
    else { expectedPay = amounts[0]; receivedPay = amounts[0]; paymentStatus = 'paid'; }
  }

  const ex: Extraction = { date, household, householdId, duties, hours, expectedPay, receivedPay, paymentStatus, notes: null, uncertain, questions: [], confidence: 0 };
  ex.questions = questionsFor(ex, lang);
  const filled = [date, household, hours, expectedPay ?? receivedPay, duties.length || null].filter((v) => v != null).length;
  ex.confidence = Math.round((filled / 5) * 100) / 100;
  return ex;
}

const Q: Record<ExtractField, [string, string, string]> = {
  date: ['ఈ పని ఏ రోజు చేశారు?', 'यह काम किस दिन किया?', 'Which day was this work?'],
  household: ['ఏ ఇంట్లో పని చేశారు?', 'किस घर में काम किया?', 'Which household was this for?'],
  hours: ['ఎన్ని గంటలు పని చేశారు?', 'कितने घंटे काम किया?', 'How many hours did you work?'],
  pay: ['ఎంత జీతం ఒప్పుకున్నారు, ఎంత ఇచ్చారు?', 'कितनी रकम तय थी और कितनी मिली?', 'What was the agreed pay and how much did you receive?'],
  duties: ['ఏ పనులు చేశారు?', 'कौन से काम किए?', 'What work did you do?'],
};

/** Missing or uncertain critical fields → one question each. Shared with the Gemini path for consistency. */
export function questionsFor(ex: Extraction, lang: Lang) {
  const i = lang === 'te' ? 0 : lang === 'hi' ? 1 : 2;
  const missing: ExtractField[] = [];
  if (!ex.date || ex.uncertain.includes('date')) missing.push('date');
  if (!ex.household && !ex.householdId) missing.push('household');
  if (ex.hours == null || ex.uncertain.includes('hours')) missing.push('hours');
  if ((ex.expectedPay == null && ex.receivedPay == null) || ex.expectedPay == null || ex.uncertain.includes('pay')) missing.push('pay');
  if (!ex.duties.length) missing.push('duties');
  return missing.map((f) => ({ field: f, question: Q[f][i] }));
}

/** Coerce untrusted JSON (e.g. LLM output) into a valid Extraction. Invalid values become null. */
export function sanitizeExtraction(raw: unknown, data: Pick<AppData, 'households'>, lang: Lang): Extraction {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null);
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : null);
  const date = typeof o.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) && !Number.isNaN(Date.parse(o.date)) ? o.date : null;
  const household = str(o.household);
  let householdId: string | null = null;
  if (household) {
    const h = data.households.find((h) => Object.values(h.names).some((n) => n && household.toLowerCase().includes(n.toLowerCase())));
    householdId = h?.id ?? null;
  }
  const duties = Array.isArray(o.duties) ? [...new Set(o.duties.filter((d): d is Duty => (DUTIES as readonly string[]).includes(d as string)))] : [];
  const status = ['paid', 'partial', 'pending'].includes(o.paymentStatus as string) ? (o.paymentStatus as PayStatus) : null;
  const uncertain = Array.isArray(o.uncertainFields) ? o.uncertainFields.filter((x): x is string => typeof x === 'string') : [];
  const ex: Extraction = {
    date, household, householdId, duties,
    hours: num(o.hours, 24),
    expectedPay: num(o.expectedPay, 200000),
    receivedPay: num(o.receivedPay, 200000),
    paymentStatus: status,
    notes: str(o.notes),
    uncertain,
    questions: [],
    confidence: num(o.confidence, 1) ?? 0.7,
  };
  // Prefer the LLM's phrasing of questions but guarantee coverage of every missing field.
  const llmQs = Array.isArray(o.questions) ? o.questions.filter((q): q is { field: string; question: string } => !!q && typeof q === 'object' && typeof (q as { question?: unknown }).question === 'string' && typeof (q as { field?: unknown }).field === 'string') : [];
  // Reject LLM questions containing characters from another Indic script (e.g. stray Tamil in Telugu) — they break TTS.
  const ok = (q: string) => !(lang === 'te' ? /[ऀ-௿ഀ-෿]/ : lang === 'hi' ? /[ঀ-෿]/ : /[ऀ-෿]/).test(q);
  ex.questions = questionsFor(ex, lang).map((q) => llmQs.find((l) => l.field === q.field && ok(l.question)) ?? q);
  return ex;
}

// ---------------- Record-grounded Q&A (delegates to lib/ask.ts) ----------------
export interface Answer { answer: string; highlight?: { label: string; value: string } | null }

export function answerFallback(question: string, data: AppData, lang: Lang, now = new Date()): Answer {
  const r = answerText(question, data, lang, 'worker', now); // single deterministic engine shared with the server route
  return { answer: r.answer, highlight: r.highlight };
}
