// Run: npm test  (Node 22+, no test framework needed)
import assert from 'node:assert/strict';
import { seedData, totals, statusFor, pendingByHousehold } from '../lib/data.ts';
import { extractFallback, sanitizeExtraction, answerFallback, wordsToDigits } from '../lib/fallback.ts';

const now = new Date(2026, 10, 29);
const data = seedData(now);

// number words
assert.equal(wordsToDigits('నాలుగు గంటలు'), '4 గంటలు');
assert.match(wordsToDigits('ఎనిమిది వందల రూపాయలు'), /800 రూపాయలు/);
assert.match(wordsToDigits('पांच सौ रुपये'), /500 रुपये/);

// full English sentence
let ex = extractFallback('Today I worked 4 hours at Ramya madam house, cleaning and cooking, she paid ₹800', data, 'en', now);
assert.equal(ex.date, '2026-11-29');
assert.equal(ex.householdId, 'h-ramya');
assert.equal(ex.hours, 4);
assert.equal(ex.receivedPay, 800);
assert.equal(ex.paymentStatus, 'paid');
assert.deepEqual(ex.duties.sort(), ['cleaning', 'cooking']);
assert.equal(ex.questions.length, 0);

// Telugu, unpaid, yesterday
ex = extractFallback('నిన్న ప్రియ గారి ఇంట్లో 2 గంటలు వంట చేశాను, ₹300 ఇంకా ఇవ్వలేదు.', data, 'te', now);
assert.equal(ex.date, '2026-11-28');
assert.equal(ex.householdId, 'h-priya');
assert.equal(ex.expectedPay, 300);
assert.equal(ex.receivedPay, 0);
assert.equal(ex.paymentStatus, 'pending');

// Missing info never invented → questions
ex = extractFallback('ఈరోజు కొత్త ఇంట్లో వంట చేశాను.', data, 'te', now);
assert.equal(ex.hours, null);
assert.equal(ex.expectedPay, null);
assert.equal(ex.household, null);
assert.deepEqual(ex.questions.map((q) => q.field), ['household', 'hours', 'pay']);

// Sanitizer drops garbage from LLM output
ex = sanitizeExtraction({ date: 'yesterday', hours: -3, expectedPay: '800', duties: ['cooking', 'flying'], household: 'Shekhar' }, data, 'en');
assert.equal(ex.date, null);
assert.equal(ex.hours, null);
assert.equal(ex.expectedPay, null);
assert.deepEqual(ex.duties, ['cooking']);
assert.equal(ex.householdId, 'h-shekhar');

// Money math
assert.equal(statusFor(800, 800), 'paid');
assert.equal(statusFor(800, 300), 'partial');
assert.equal(statusFor(800, 0), 'pending');
const t = totals([{ expectedPay: 500, receivedPay: 200, hours: 2, date: '2026-11-01', householdId: 'a' }, { expectedPay: 300, receivedPay: 300, hours: 3, date: '2026-11-01', householdId: 'b' }] as never);
assert.deepEqual([t.earned, t.received, t.pending, t.days, t.hours, t.households], [800, 500, 300, 1, 5, 2]);
assert.ok(pendingByHousehold(data.records).some((p) => p.householdId === 'h-priya'));

// Grounded answers
assert.match(answerFallback('Which payments are pending?', data, 'en', now).answer, /Priya/);
assert.match(answerFallback('What is my bank balance?', data, 'en', now).answer, /isn’t recorded/);

// "still to come" amounts are pending, never recorded as received
for (const t of ['నిన్న రమ్య గారి ఇంట్లో 4 గంటలు పని చేశాను ఐదు వందలు రావాలి', 'Ramya garu intlo 4 gantalu pani chesanu, 500 ravali', 'Sharma ji ke ghar 3 ghante kaam kiya, 400 dena hai']) {
  const x = extractFallback(t, seedData(new Date()), 'te', new Date());
  assert.equal(x.receivedPay, 0, t); assert.equal(x.paymentStatus, 'pending', t);
}
// speech-to-text quirks found by the voice benchmark
{
  const d = seedData(new Date());
  const a = extractFallback('శేఖర్ గారి ఇంట్లో రెండు గంటలు బట్టలు ఉతికాను నాలుగువందలు అడిగితే రెండువందలు ఇచ్చారు.', d, 'te', new Date());
  assert.deepEqual([a.expectedPay, a.receivedPay, a.paymentStatus], [400, 200, 'partial'], 'joined Telugu number words');
  assert.equal(extractFallback('ప్రియా మేడం హౌస్ లో నాలుగు అవర్స్ క్లీనింగ్ payment ఆరు వందలు పెండింగ్.', d, 'te', new Date()).receivedPay, 0, '"పెండింగ్" = not yet paid');
  assert.equal(extractFallback('ఈరోజు ప్రియా మేడం హౌస్ లో నాలుగు అవర్స్ క్లీనింగ్ చేశాను payment ఆరు వందలు pending.', d, 'te', new Date()).hours, 4, '"అవర్స్" = hours');
  const b = extractFallback("I worked 2 hours at Shekhar's house washing clothes, he paid 200 out of 400 rupees.", d, 'en', new Date());
  assert.deepEqual([b.expectedPay, b.receivedPay, b.paymentStatus], [400, 200, 'partial'], '"200 out of 400" is a part payment');
}
console.log('fallback tests passed');

// Mixed-script LLM questions are replaced by clean defaults
const mixed = sanitizeExtraction({ duties: ['cooking'], questions: [{ field: 'pay', question: 'ఎంత డబ్బులు பேசుకున్నారు?' }] }, data, 'te');
assert.equal(mixed.questions.find((q) => q.field === 'pay')?.question, 'ఎంత జీతం ఒప్పుకున్నారు, ఎంత ఇచ్చారు?');
console.log('script filter ok');

// Spoken amounts without "rupees"
ex = extractFallback('ఎనిమిది వందలు మాట్లాడుకున్నాం, ఐదు వందలు ఇచ్చారు', data, 'te', now);
assert.equal(ex.expectedPay, 800);
assert.equal(ex.receivedPay, 500);
assert.equal(ex.paymentStatus, 'partial');
ex = extractFallback('ఈరోజు రమ్య గారి ఇంట్లో నాలుగు గంటలు పని చేశాను, ఎనిమిది వందలు ఇచ్చారు', data, 'te', now);
assert.equal(ex.hours, 4);
assert.equal(ex.receivedPay, 800);
console.log('spoken amounts ok');
