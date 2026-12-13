import { geminiJson, status } from '@/lib/server';
import { guardPublic, handle } from '@/lib/http';
import { answerFallback, extractFallback, sanitizeExtraction, type Answer } from '@/lib/fallback';
import { DUTIES, inMonth, monthKey, monthlyTrend, pendingByHousehold, prevMonthKey, totals, weekRecords, ymd, type AppData, type Lang } from '@/lib/data';

const LANG_NAME: Record<Lang, string> = { te: 'Telugu', hi: 'Hindi', en: 'English' };

const EXTRACT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    date: { type: 'STRING', nullable: true, description: 'YYYY-MM-DD or null if not stated' },
    household: { type: 'STRING', nullable: true, description: 'Employer/household person name as spoken, or null' },
    duties: { type: 'ARRAY', items: { type: 'STRING', enum: [...DUTIES] } },
    hours: { type: 'NUMBER', nullable: true },
    expectedPay: { type: 'NUMBER', nullable: true, description: 'Agreed/earned amount in INR for this work' },
    receivedPay: { type: 'NUMBER', nullable: true, description: 'Amount actually received in INR' },
    paymentStatus: { type: 'STRING', enum: ['paid', 'partial', 'pending'], nullable: true },
    notes: { type: 'STRING', nullable: true },
    uncertainFields: { type: 'ARRAY', items: { type: 'STRING', enum: ['date', 'household', 'hours', 'pay', 'duties'] } },
    questions: { type: 'ARRAY', items: { type: 'OBJECT', properties: { field: { type: 'STRING', enum: ['date', 'household', 'hours', 'pay', 'duties'] }, question: { type: 'STRING' } }, required: ['field', 'question'] } },
    confidence: { type: 'NUMBER' },
  },
  required: ['date', 'household', 'duties', 'hours', 'expectedPay', 'receivedPay', 'paymentStatus', 'notes', 'uncertainFields', 'questions', 'confidence'],
};

const ANSWER_SCHEMA = {
  type: 'OBJECT',
  properties: {
    answer: { type: 'STRING' },
    highlight: { type: 'OBJECT', nullable: true, properties: { label: { type: 'STRING' }, value: { type: 'STRING' } } },
  },
  required: ['answer'],
};

function extractPrompt(lang: Lang, data: Pick<AppData, 'households'>, now: Date) {
  return `You convert a domestic/care worker's spoken description of their work (Telugu, Hindi, English or code-mixed) into a structured record.
Today is ${ymd(now)} (${now.toLocaleDateString('en-IN', { weekday: 'long' })}). Known households: ${data.households.map((h) => `${h.names.en} / ${h.names.te} / ${h.names.hi}`).join('; ') || 'none'}.
STRICT RULES:
- NEVER invent or assume values. If the date, household, hours, duties or any amount is not clearly stated, return null (or empty duties) for it.
- Relative dates: "today/ఈరోజు/ఇవాళ/आज" = today; "yesterday/నిన్న" = today-1; "మొన్న/परसों" = today-2. Hindi "कल" is ambiguous: use yesterday if past tense and add "date" to uncertainFields.
- household: the employer person name only (e.g. "Ramya" from "Ramya madam house"/"రమ్య గారి ఇల్లు"). Prefer the English spelling of a known household when it matches.
- Amounts: "gave/paid/ఇచ్చారు/दिए" → receivedPay. If the worker says one amount was paid in full, set expectedPay = receivedPay = that amount, status paid. "not paid/ఇవ్వలేదు/नहीं दिए/బాకీ" → receivedPay 0, status pending, expectedPay = mentioned amount. If both agreed and received are mentioned, fill both. Convert number words to digits.
- duties: map to the enum (cleaning, cooking, washing=clothes laundry, dishes, childcare, eldercare, other).
- Put any genuinely uncertain field into uncertainFields. For every missing or uncertain critical field write one short, kind clarifying question in ${LANG_NAME[lang]}.
- notes: only extra details the worker actually said (e.g. "guests came"), else null.
- confidence: 0..1 overall.`;
}

function askContext(data: AppData, now: Date) {
  const ym = monthKey(ymd(now));
  const name = (id: string) => data.households.find((h) => h.id === id)?.names.en ?? id;
  const summary = {
    today: ymd(now),
    thisMonth: totals(inMonth(data.records, ym)),
    lastMonth: totals(inMonth(data.records, prevMonthKey(ym))),
    thisWeek: totals(weekRecords(data.records, now)),
    allTime: totals(data.records),
    monthlyTrend: monthlyTrend(data.records, 6, now),
    pendingByHousehold: pendingByHousehold(data.records).map((p) => ({ household: name(p.householdId), amount: p.amount, since: p.since })),
    agreements: data.agreements.map((a) => ({ household: name(a.householdId), monthlySalary: a.monthlySalary, status: a.status, days: a.days, time: `${a.startTime}-${a.endTime}` })),
  };
  const rows = data.records
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 300)
    .map((r) => [r.date, name(r.householdId), r.duties.join('+'), r.hours, r.expectedPay, r.receivedPay, r.paymentStatus, r.notes].join('|'));
  return `SUMMARY (precomputed, authoritative): ${JSON.stringify(summary)}\nRECORDS (date|household|duties|hours|expectedPay|receivedPay|status|notes):\n${rows.join('\n')}`;
}

export async function POST(req: Request) {
  try { guardPublic(req, 'ai', 90, 1_000_000); } catch (e) { return handle(async () => { throw e; }); }
  const body = (await req.json().catch(() => null)) as { mode?: string; lang?: Lang; text?: string; data?: AppData } | null;
  const lang: Lang = body?.lang && ['te', 'hi', 'en'].includes(body.lang) ? body.lang : 'te';
  const text = typeof body?.text === 'string' ? body.text.slice(0, 2000) : '';
  const data = body?.data;
  if (!text || !data || !Array.isArray(data.households)) return Response.json({ error: 'Invalid request' }, { status: 400 });
  const now = new Date();
  const useLlm = status().llm;

  if (body.mode === 'extract') {
    if (useLlm) {
      try {
        const { data: raw, model } = await geminiJson<unknown>(extractPrompt(lang, data, now), `Transcript: """${text}"""`, EXTRACT_SCHEMA);
        return Response.json({ extraction: sanitizeExtraction(raw, data, lang), provider: 'gemini', model });
      } catch (e) {
        console.error('extract fallback:', (e as Error)?.name);
      }
    }
    return Response.json({ extraction: extractFallback(text, data, lang, now), provider: 'rules' });
  }

  if (body.mode === 'ask') {
    if (!Array.isArray(data.records)) return Response.json({ error: 'Invalid request' }, { status: 400 });
    if (useLlm) {
      try {
        const system = `You are KaamSakshi, a kind assistant for a domestic worker. Answer ONLY from the worker's saved records below. Never guess or use outside knowledge about their work. If the answer is not in the records, say clearly that it is not recorded. Reply in ${LANG_NAME[lang]}, 1–3 short simple sentences, amounts like ₹1,200. For pending money, give the total and then each household with its amount, e.g. "You should receive ₹1,490 in total: ₹1,360 from Priya, ₹130 from Shekhar." Use pendingByHousehold from the SUMMARY; never add numbers yourself. highlight: the single key figure (label in ${LANG_NAME[lang]}) or null.\n\n${askContext(data, now)}`;
        const { data: ans, model } = await geminiJson<Answer>(system, text, ANSWER_SCHEMA);
        if (typeof ans?.answer === 'string' && ans.answer.trim()) return Response.json({ ...ans, provider: 'gemini', model });
      } catch (e) {
        console.error('ask fallback:', (e as Error)?.name);
      }
    }
    return Response.json({ ...answerFallback(text, data, lang, now), provider: 'rules' });
  }

  return Response.json({ error: 'Unknown mode' }, { status: 400 });
}
