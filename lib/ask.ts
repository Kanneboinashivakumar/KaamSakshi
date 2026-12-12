// Deterministic, record-grounded answers for Ask KaamSakshi. All arithmetic happens here — never in the LLM.
// The LLM (when configured) may only *classify* the question (intent/person/period); numbers always come from these functions.
import { inMonth, inr, monthKey, pendingByHousehold, prevMonthKey, totals, weekRecords, ymd, type AppData, type Lang, type WorkRecord } from './data.ts';

export type Intent = 'pending' | 'last_payment' | 'earned' | 'received' | 'days' | 'hours' | 'last_work' | 'homes' | 'unknown';
export type Period = 'today' | 'this_week' | 'this_month' | 'last_month' | 'all';
export type AskRole = 'worker' | 'household';
export interface Parsed { intent: Intent; period: Period | null; person: string | null }
export interface AskResult { answer: string; highlight?: { label: string; value: string } | null; intent: Intent; clarify?: string[] }

export const INTENTS: Intent[] = ['pending', 'last_payment', 'earned', 'received', 'days', 'hours', 'last_work', 'homes', 'unknown'];
export const PERIODS: Period[] = ['today', 'this_week', 'this_month', 'last_month', 'all'];

/** A Date whose local getters read Indian Standard Time, so servers in UTC still bucket "today"/"this month" correctly. */
export function istNow(d = new Date()) {
  return new Date(d.getTime() + (330 + d.getTimezoneOffset()) * 60000);
}

const RX = {
  lastPayment: /last payment|latest payment|last paid|when (?:was|did).*(?:paid|pay)|చివరి చెల్లింపు|చివరిసారి.*(?:ఇచ్చారు|చెల్లి|డబ్బు)|ఎప్పుడు.*(?:ఇచ్చారు|చెల్లించ)|आखिरी भुगतान|पिछला भुगतान|లాస్ట్ పేమెంట్|लास्ट पेमेंट|कब.*(?:दिया|दिए|मिला|मिले|भुगतान)/i,
  pending: /pending|ravali|raavali|ravalsi|ivvaledu|ivvaali|bakaya|baakee|nahi? diy[ae]|nahin diy[ae]|due|baa?ki|owe|unpaid|not paid|n[o’']t (?:yet )?paid|outstanding|(?<!bank )balance|dues?\b|బాకీ|బకాయి|పెండింగ్|పెండింగు|(?<!బ్యాంక్ )బ్యాలెన్స్|(?<!బ్యాంక్ )బాలన్స్|డ్యూ|రావాలి|రావాల్సి|ఇవ్వలేదు|ఇవ్వాలి|చెల్లించలేదు|पेंडिंग|पैंडिंग|(?<!बैंक )बैलेंस|ड्यू|बाकी|बकाया|नहीं दिया|नहीं दिए|देना है|देने हैं/i,
  received: /received|vachindi|vacchindi|andindi|got paid|how much .*paid me|రిసీవ్|అందింది|అందిన|వచ్చిన డబ్బు|मिले|मिला|रिसीव/i,
  lastWork: /last work|latest work|recent work|last job|లాస్ట్ వర్క్|చివరి పని|ఆఖరి పని|ఇటీవల|आखिरी काम|पिछला काम|लास्ट वर्क/i,
  homes: /which (?:homes|houses|households|workers)|how many (?:homes|houses|households|workers)|ఏ ఇళ్ల|ఎన్ని ఇళ్ల|ఇళ్లలో|కార్మికులు|किन घरों|कितने घर|कौन से घर|कामगार/i,
  days: /how many days|enni rojulu|kitne din|days did|number of days|work ?days|వర్క్ డేస్|ఎన్ని రోజులు|రోజులు|कितने दिन|दिन काम|वर्क डेज़/i,
  hours: /hours|gantalu|ghante|గంటలు|గంటల|అవర్స్|घंटे|आवर्स/i,
  earned: /earn|sampadin|sampaadin|sampaad|aadaayam|kamaya|kamaayi|kamai|jeetham|jeetam|tankhwa|income|salary|money|made|spent|pay(?:ment)?s? (?:total|this)|total pay|సంపాద|ఆదాయ|జీతం|ఖర్చు|ఎర్న్|ఇన్‌కమ్|ఇన్కమ్|సాలరీ|శాలరీ|సేలరీ|అర్నింగ్|कमा|आमदनी|कमाई|खर्च|तनख्वाह|इनकम|सैलरी|अर्निंग|अर्न/i,
};
const PX: [Period, RegExp][] = [
  ['last_month', /last month|previous month|లాస్ట్ మంత్|గత నెల|పోయిన నెల|पिछले महीने|पिछला महीना|लास्ट मंथ/i],
  ['this_week', /week|వారం|వీక్|वीक|हफ़्ते|हफ्ते|सप्ताह/i],
  ['today', /today|టుడే|टुडे|ఈరోజు|ఇవాళ|आज/i],
  ['all', /so far|all time|in total|total|ఇప్పటివరకు|మొత్తం|अब तक|कुल/i],
  ['this_month', /month|నెల|మంత్|मंथ|महीने|महीना/i],
];

/** Rule-based classifier (used when Gemini is unavailable or as a cross-check). */
export function parseQuestion(q: string, data: Pick<AppData, 'households'>): Parsed {
  const intent: Intent = RX.lastPayment.test(q) ? 'last_payment' : RX.pending.test(q) ? 'pending' : RX.lastWork.test(q) ? 'last_work'
    : RX.homes.test(q) ? 'homes' : RX.days.test(q) ? 'days' : RX.hours.test(q) ? 'hours' : RX.received.test(q) ? 'received' : RX.earned.test(q) ? 'earned' : 'unknown';
  const period = PX.find(([, rx]) => rx.test(q))?.[0] ?? null;
  return { intent, period, person: findPersonMention(q, data) };
}

// A question about saved records (vs. a spoken work log). Needs a question cue and no "I worked/did…" statement cue.
const QCUE = /\?|\b(which|what|how much|how many|any|show|tell|give|fetch|list|when|who|is there|are there|do i have|entha|enta|enni|evaru|eppudu|cheppu|cheppandi|chupinchu|unda|unnaya|kitna|kitne|kitni|kaun|kab|batao|bataiye|bataao|dikhao|kya)\b|ఎంత|ఎన్ని|ఏమైనా|ఎవరు|ఎప్పుడు|ఏవి|ఏది|చెప్పు|చూపించు|ఉందా|ఉన్నాయా|ఇవ్వాలా|कितना|कितने|कौन|कब|बताओ|बताइए|दिखाओ|दिखाइए|है क्या|हैं क्या|क्या कोई/i;
const LOGCUE = /\b(i worked|i did|i cleaned|i cooked|i washed|worked at|went to|today i|yesterday i|chesanu|chesaanu|chesa|vellanu|vellaanu|kaam kiya|kiya tha|gayi thi|gaya tha)\b|చేశాను|చేసాను|చేశా|వెళ్ళాను|వెళ్లాను|పనిచేశాను|काम किया|किया था|गई थी|गया था|की थी/i;
export function isRecordQuestion(q: string, data: Pick<AppData, 'households'>): boolean {
  return parseQuestion(q, data).intent !== 'unknown' && QCUE.test(q) && !LOGCUE.test(q);
}

const STOP = new Set(['I', 'My', 'What', 'How', 'When', 'Which', 'Who', 'Show', 'Tell', 'Is', 'Did', 'Was', 'The', 'KaamSakshi', 'This', 'Last', 'Today', 'Please', 'Do', 'Does', 'Have', 'Has']);
/** A known name mentioned in the question, else an unknown capitalised name in "X's …"/"from X"/"for X" form (English). */
export function findPersonMention(q: string, data: Pick<AppData, 'households'>): string | null {
  const lower = q.toLowerCase();
  for (const h of data.households) for (const n of Object.values(h.names)) if (n && n.length > 1 && lower.includes(n.toLowerCase())) return n;
  const m = q.match(/\b([A-Z][a-z]{2,})(?:['’]s)\b/) || q.match(/\b(?:from|for|by|at|of|to)\s+([A-Z][a-z]{2,})\b/);
  return m && !STOP.has(m[1]) ? m[1] : null;
}

/** Resolve a spoken person to household ids. Several matches ⇒ ambiguous; none ⇒ not recorded. */
export function resolvePerson(person: string, data: Pick<AppData, 'households'>): string[] {
  const p = person.toLowerCase().replace(/\s+(aunty|auntie|amma|madam|garu|gaaru|ji|sir|akka|didi|గారు|అక్క|అమ్మ|జీ|जी|दीदी|आंटी)$/i, '').trim();
  return data.households.filter((h) => Object.values(h.names).some((n) => n && (n.toLowerCase() === p || n.toLowerCase().split(/\s+/)[0] === p.split(/\s+/)[0]))).map((h) => h.id);
}

function inPeriod(records: WorkRecord[], period: Period, now: Date): WorkRecord[] {
  const ym = monthKey(ymd(now));
  switch (period) {
    case 'today': return records.filter((r) => r.date === ymd(now));
    case 'this_week': return weekRecords(records, now);
    case 'this_month': return inMonth(records, ym);
    case 'last_month': return inMonth(records, prevMonthKey(ym));
    default: return records;
  }
}

// [te, hi, en] × role. {p} pending, {n} count, {top} name, {z} amount…
type T3 = [string, string, string];
const W: Record<string, T3> = {
  pendingTotal: ['మీకు మొత్తం {p} బాకీ రావాలి:\n{wl}', 'आपको कुल {p} मिलने बाकी हैं:\n{wl}', 'You should receive {p} in total:\n{wl}'],
  noPending: ['మీ రికార్డుల ప్రకారం ప్రస్తుతం బాకీ చెల్లింపులు ఏవీ లేవు.', 'आपके रिकॉर्ड के अनुसार अभी कोई भुगतान बाकी नहीं है.', 'You currently have no pending payments recorded.'],
  pendingPerson: ['{top} నుండి మీకు {z} బాకీ రావాలి ({c} రికార్డులు, {since} నుండి).', '{top} से आपका {z} बाकी है ({c} रिकॉर्ड, {since} से).', '{top} owes you {z} ({c} records, since {since}).'],
  noPendingPerson: ['{top} నుండి ఏ బాకీ నమోదు కాలేదు.', '{top} से कोई बकाया दर्ज नहीं है.', 'No pending amount is recorded from {top}.'],
  earned: ['{per} మీరు {e} సంపాదించారు. {r} అందింది, {pp} రావాల్సి ఉంది. {d} రోజులు, {h} గంటలు పని చేశారు.', '{per} आपने {e} कमाए. {r} मिले, {pp} बाकी हैं. {d} दिन, {h} घंटे काम किया.', '{per} you earned {e}. {r} received, {pp} pending. You worked {d} days, {h} hours.'],
  received: ['{per} మీకు {r} అందింది ({e} సంపాదనలో).', '{per} आपको {r} मिले ({e} की कमाई में से).', '{per} you received {r} (out of {e} earned).'],
  days: ['{per} మీరు {d} రోజులు పని చేశారు ({h} గంటలు).', '{per} आपने {d} दिन काम किया ({h} घंटे).', '{per} you worked {d} days ({h} hours).'],
  hours: ['{per} మీరు {h} గంటలు, {d} రోజులు పని చేశారు. సంపాదన {e}.', '{per} आपने {h} घंटे, {d} दिन काम किया. कमाई {e}.', '{per} you worked {h} hours over {d} days, earning {e}.'],
  lastPayment: ['మీ చివరి నమోదైన చెల్లింపు: {top} నుండి {z}, {date} నాటి పనికి.', 'आपका आखिरी दर्ज भुगतान: {top} से {z}, {date} के काम के लिए.', 'Your last recorded payment was {z} from {top}, for work on {date}.'],
  noPayment: ['మీ రికార్డుల్లో ఏ చెల్లింపూ నమోదు కాలేదు.', 'आपके रिकॉर्ड में कोई भुगतान दर्ज नहीं है.', 'No payment is recorded in your records yet.'],
  lastWork: ['మీ చివరి పని: {date}, {top}, {h} గంటలు, {e}.', 'आपका आखिरी काम: {date}, {top}, {h} घंटे, {e}.', 'Your last work: {date}, {top}, {h} hours, {e}.'],
  homes: ['మీరు మొత్తం {n} ఇళ్లలో పని చేశారు: {list}.', 'आपने कुल {n} घरों में काम किया: {list}.', 'You have worked at {n} homes: {list}.'],
};
const H: Record<string, T3> = {
  pendingTotal: ['మీరు మొత్తం {p} చెల్లించాల్సి ఉంది, {n} మంది కార్మికులకు. అత్యధికం {top}కి {z}. ({list})', 'आपको कुल {p} चुकाने बाकी हैं, {n} कामगारों को. सबसे ज़्यादा {z} {top} को. ({list})', 'You have {p} pending to pay across {n} workers. The largest is {z} for {top}. ({list})'],
  noPending: ['మీ రికార్డుల ప్రకారం చెల్లించాల్సిన బాకీ ఏదీ లేదు.', 'आपके रिकॉर्ड के अनुसार कोई भुगतान बाकी नहीं है.', 'You currently have no pending payments recorded.'],
  pendingPerson: ['{top}కి {z} చెల్లించాల్సి ఉంది ({c} పని రికార్డులు, {since} నుండి).', '{top} को {z} चुकाने बाकी हैं ({c} रिकॉर्ड, {since} से).', 'You have {z} pending for {top} ({c} work records, since {since}).'],
  noPendingPerson: ['{top}కి ఏ బాకీ నమోదు కాలేదు.', '{top} का कोई बकाया दर्ज नहीं है.', 'No pending amount is recorded for {top}.'],
  earned: ['{per} నమోదైన పని విలువ {e}. {r} చెల్లించారు, {pp} బాకీ. {d} రోజులు, {h} గంటలు.', '{per} दर्ज काम का मूल्य {e}. {r} चुकाए, {pp} बाकी. {d} दिन, {h} घंटे.', '{per} recorded work is worth {e}. {r} paid, {pp} pending. {d} days, {h} hours.'],
  received: ['{per} మీరు {r} చెల్లించారు ({e} లో).', '{per} आपने {r} चुकाए ({e} में से).', '{per} you paid {r} (of {e} recorded).'],
  days: ['{per} {d} రోజులు పని నమోదైంది ({h} గంటలు).', '{per} {d} दिन का काम दर्ज हुआ ({h} घंटे).', '{per} work was recorded on {d} days ({h} hours).'],
  hours: ['{per} {h} గంటలు, {d} రోజులు పని నమోదైంది. విలువ {e}.', '{per} {h} घंटे, {d} दिन का काम दर्ज. मूल्य {e}.', '{per} {h} hours of work were recorded over {d} days, worth {e}.'],
  lastPayment: ['చివరి నమోదైన చెల్లింపు: {top}కి {z}, {date} నాటి పనికి.', 'आखिरी दर्ज भुगतान: {top} को {z}, {date} के काम के लिए.', 'Your last recorded payment was {z} to {top}, for work on {date}.'],
  noPayment: ['ఇంకా ఏ చెల్లింపూ నమోదు కాలేదు.', 'अभी तक कोई भुगतान दर्ज नहीं है.', 'No payment is recorded yet.'],
  lastWork: ['చివరి పని: {date}, {top}, {h} గంటలు, {e}.', 'आखिरी काम: {date}, {top}, {h} घंटे, {e}.', 'Last recorded work: {date}, {top}, {h} hours, {e}.'],
  homes: ['మీ వద్ద {n} మంది కార్మికులు పని చేశారు: {list}.', 'आपके यहाँ {n} कामगारों ने काम किया: {list}.', '{n} workers have recorded work with you: {list}.'],
};
const COMMON: Record<string, T3> = {
  unknown: ['ఈ విషయం మీ రికార్డుల్లో నమోదు కాలేదు. సంపాదన, బాకీ చెల్లింపులు, గంటలు లేదా ఇళ్ల గురించి అడగండి.', 'यह जानकारी आपके रिकॉर्ड में दर्ज नहीं है. कमाई, बाकी भुगतान, घंटे या घरों के बारे में पूछें.', 'That isn’t recorded in your saved records. Try asking about earnings, pending payments, hours or homes.'],
  unknownPerson: ['"{top}" పేరుతో రికార్డులు లేవు. మీ రికార్డుల్లో ఉన్నవారు: {list}. ఎవరి గురించి అడుగుతున్నారు?', '"{top}" नाम से कोई रिकॉर्ड नहीं है. आपके रिकॉर्ड में: {list}. आप किसके बारे में पूछ रहे हैं?', 'I couldn’t find records for “{top}”. People in your records: {list}. Who do you mean?'],
  ambiguous: ['"{top}" పేరుతో ఒకటి కంటే ఎక్కువ మంది ఉన్నారు: {list}. ఎవరి గురించి?', '"{top}" नाम से एक से ज़्यादा लोग हैं: {list}. किसके बारे में?', 'More than one person matches “{top}”: {list}. Which one do you mean?'],
  empty: ['మీ రికార్డుల్లో ఇంకా పని ఏదీ నమోదు కాలేదు. మైక్ నొక్కి మీ మొదటి పనిని నమోదు చేయండి.', 'आपके रिकॉर्ड में अभी कोई काम दर्ज नहीं है. माइक दबाकर पहला काम दर्ज करें.', 'There are no work records saved yet, so there is nothing to total. Log your first work to get answers.'],
};
const PER: Record<Period, T3> = {
  today: ['ఈరోజు', 'आज', 'Today'], this_week: ['ఈ వారం', 'इस हफ़्ते', 'This week'], this_month: ['ఈ నెల', 'इस महीने', 'This month'],
  last_month: ['గత నెల', 'पिछले महीने', 'Last month'], all: ['ఇప్పటివరకు', 'अब तक', 'So far'],
};
const LBL: Record<string, T3> = {
  pending: ['బాకీ', 'बाकी', 'Pending'], earned: ['సంపాదన', 'कमाई', 'Earned'], received: ['అందింది', 'मिले', 'Received'],
  days: ['రోజులు', 'दिन', 'Days'], hours: ['గంటలు', 'घंटे', 'Hours'], payment: ['చివరి చెల్లింపు', 'आखिरी भुगतान', 'Last payment'], value: ['విలువ', 'मूल्य', 'Value'], paid: ['చెల్లించారు', 'चुकाए', 'Paid'],
};
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
const fmt = (lang: Lang, d: string) => new Intl.DateTimeFormat(lang === 'te' ? 'te-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' }).format(new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)));

export function answerQuestion(parsed: Parsed, data: AppData, lang: Lang, role: AskRole = 'worker', now = new Date()): AskResult {
  const i = lang === 'te' ? 0 : lang === 'hi' ? 1 : 2;
  const L = role === 'household' ? H : W;
  const name = (id: string) => { const h = data.households.find((x) => x.id === id); return h ? h.names[lang] || h.names.en : id; };
  const lbl = (k: string) => LBL[k][i];
  const { intent } = parsed;
  const out = (k: string, v: Record<string, string | number>, highlight?: AskResult['highlight']): AskResult => ({ answer: fill((L[k] ?? COMMON[k])[i], v), highlight: highlight ?? null, intent });

  if (intent === 'unknown') return { answer: COMMON.unknown[i], intent };
  if (!data.records.length) return { answer: COMMON.empty[i], intent };

  // Person scoping (only for intents where a person narrows the answer)
  let scope = data.records;
  let personLabel: string | null = null;
  if (parsed.person && intent !== 'homes') {
    const ids = resolvePerson(parsed.person, data);
    const known = [...new Set(data.records.map((r) => r.householdId))].map(name);
    if (!ids.length) return { answer: fill(COMMON.unknownPerson[i], { top: parsed.person, list: known.slice(0, 6).join(', ') }), intent, clarify: known.slice(0, 6) };
    if (ids.length > 1) { const opts = ids.map((id) => `${name(id)}${data.households.find((h) => h.id === id)?.area ? ` (${data.households.find((h) => h.id === id)?.area})` : ''}`); return { answer: fill(COMMON.ambiguous[i], { top: parsed.person, list: opts.join(' / ') }), intent, clarify: opts }; }
    scope = data.records.filter((r) => r.householdId === ids[0]);
    personLabel = name(ids[0]);
  }

  if (intent === 'pending') {
    const p = pendingByHousehold(scope);
    if (personLabel) {
      if (!p.length) return out('noPendingPerson', { top: personLabel });
      return out('pendingPerson', { top: personLabel, z: inr(p[0].amount), c: p[0].count, since: fmt(lang, p[0].since) }, { label: lbl('pending'), value: inr(p[0].amount) });
    }
    if (!p.length) return out('noPending', {});
    const sum = p.reduce((a, b) => a + b.amount, 0);
    // Worker: one line per household with amount, unpaid work count and dates; fully-paid recent households show ₹0.
    const range = (a: string, b: string) => (a === b ? fmt(lang, a) : `${fmt(lang, a)} – ${fmt(lang, b)}`);
    const lines = p.map((x) => {
      const pp = x.partial ? [` (${x.partial} పాక్షికంగా చెల్లించారు)`, ` (${x.partial} आंशिक भुगतान)`, ` (${x.partial} partly paid)`][i] : '';
      return [`• ${name(x.householdId)}: ${inr(x.amount)} — ${x.count} పని రోజులకు ఇంకా రావాలి, ${range(x.since, x.until)}${pp}`,
        `• ${name(x.householdId)}: ${inr(x.amount)} — ${x.count} काम के दिन का बाकी, ${range(x.since, x.until)}${pp}`,
        `• ${name(x.householdId)}: ${inr(x.amount)} — ${x.count} unpaid work record${x.count === 1 ? '' : 's'}, ${range(x.since, x.until)}${pp}`][i];
    });
    const recentCut = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 60));
    const paidIds = [...new Set(scope.filter((r) => r.date >= recentCut).map((r) => r.householdId))].filter((id) => !p.some((x) => x.householdId === id)).slice(0, 4);
    for (const id of paidIds) lines.push([`• ${name(id)}: ₹0 (అన్నీ చెల్లించారు)`, `• ${name(id)}: ₹0 (सब मिल गया)`, `• ${name(id)}: ₹0 (all paid)`][i]);
    const wl = lines.join('\n');
    return out('pendingTotal', { p: inr(sum), n: p.length, top: name(p[0].householdId), z: inr(p[0].amount), wl, list: p.map((x) => `${name(x.householdId)} ${inr(x.amount)}`).join(', ') }, { label: lbl('pending'), value: inr(sum) });
  }
  if (intent === 'last_payment') {
    const r = [...scope].filter((x) => x.receivedPay > 0).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!r) return out('noPayment', {});
    return out('lastPayment', { top: name(r.householdId), z: inr(r.receivedPay), date: fmt(lang, r.date) }, { label: lbl('payment'), value: inr(r.receivedPay) });
  }
  if (intent === 'last_work') {
    const r = [...scope].sort((a, b) => b.date.localeCompare(a.date))[0];
    return out('lastWork', { date: fmt(lang, r.date), top: name(r.householdId), h: r.hours, e: inr(r.expectedPay) });
  }
  if (intent === 'homes') {
    const ids = [...new Set(scope.map((r) => r.householdId))];
    return out('homes', { n: ids.length, list: ids.map(name).join(', ') });
  }
  const period: Period = parsed.period ?? 'this_month';
  const t = totals(inPeriod(scope, period, now));
  const per = PER[period][i] + (personLabel ? ` (${personLabel})` : '');
  const v = { per, e: inr(t.earned), r: inr(t.received), pp: inr(t.pending), d: t.days, h: t.hours };
  if (intent === 'days') return out('days', v, { label: lbl('days'), value: String(t.days) });
  if (intent === 'hours') return out('hours', v, { label: lbl('hours'), value: String(t.hours) });
  if (intent === 'received') return out('received', v, { label: lbl(role === 'household' ? 'paid' : 'received'), value: inr(t.received) });
  return out('earned', v, { label: lbl(role === 'household' ? 'value' : 'earned'), value: inr(t.earned) });
}

/** Convenience: classify with rules, then answer deterministically. */
export const answerText = (q: string, data: AppData, lang: Lang, role: AskRole = 'worker', now = new Date()) => answerQuestion(parseQuestion(q, data), data, lang, role, now);

