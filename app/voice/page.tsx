'use client';
import { routeWorkerUtterance } from '@/lib/intent';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { Screen, ServiceBanner } from '@/components/ui';
import { speak, stopSpeaking, useStore } from '@/lib/store';
import { startRecording, transcribe, type Recording } from '@/lib/audio';
import { dutyLabel, fmtDate, hhName, type Key } from '@/lib/i18n';
import { addDays, DUTIES, inr, statusFor, todayYmd, uid, ymd, type Duty } from '@/lib/data';
import { extractFallback, wordsToDigits, type Extraction, type ExtractField } from '@/lib/fallback';

type Phase = 'idle' | 'recording' | 'processing' | 'clarify' | 'review' | 'saving' | 'saved' | 'error';
interface Draft { date: string; householdId: string; newHousehold: string; duties: Duty[]; hours: string; expectedPay: string; receivedPay: string; notes: string }
const EMPTY: Draft = { date: '', householdId: '', newHousehold: '', duties: [], hours: '', expectedPay: '', receivedPay: '', notes: '' };
const MAX_SEC = 30; // Gnani REST STT limit
const Q_KEY: Record<ExtractField, Key> = { date: 'qDate', household: 'qHousehold', hours: 'qHours', pay: 'qPay', duties: 'qDuties' };

function missingFields(d: Draft): ExtractField[] {
  const m: ExtractField[] = [];
  if (!d.date) m.push('date');
  if (!d.householdId && !d.newHousehold.trim()) m.push('household');
  if (!(Number(d.hours) > 0)) m.push('hours');
  if (d.expectedPay === '' || d.receivedPay === '') m.push('pay');
  if (!d.duties.length) m.push('duties');
  return m;
}

export default function VoicePage() {
  const store = useStore();
  const { t, lang, data, services } = store;
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('idle');
  const [step, setStep] = useState(0);
  const [secs, setSecs] = useState(0);
  const [levels, setLevels] = useState<number[]>(Array(11).fill(0));
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [transcript, setTranscript] = useState('');
  const [isDemoTranscript, setIsDemoTranscript] = useState(false);
  const [editTranscript, setEditTranscript] = useState(false);
  const [provider, setProvider] = useState('');
  const [ex, setEx] = useState<Extraction | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [askFields, setAskFields] = useState<ExtractField[]>([]);
  const [editing, setEditing] = useState<Set<string>>(new Set());
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [savedId, setSavedId] = useState('');
  const [answering, setAnswering] = useState<ExtractField | null>(null); // field currently being answered by voice
  const [ansBusy, setAnsBusy] = useState<ExtractField | null>(null);
  const [heard, setHeard] = useState<Partial<Record<ExtractField, string>>>({});
  const [ansErr, setAnsErr] = useState<Partial<Record<ExtractField, string>>>({});
  const ansRec = useRef<Recording | null>(null);
  const rec = useRef<Recording | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const source = useRef<'voice' | 'text'>('voice');

  // Started from the Home mic button → begin recording right away (that tap is the user action).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('start') === '1') {
      window.history.replaceState(null, '', '/voice');
      start();
    }
    return () => { rec.current?.cancel(); ansRec.current?.cancel(); if (timer.current) clearInterval(timer.current); stopSpeaking(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start() {
    stopSpeaking();
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError(t('micError')); setTyping(true); setPhase('idle'); return; }
    try {
      rec.current = await startRecording(setLevels);
      source.current = 'voice';
      setSecs(0);
      setPhase('recording');
      const t0 = Date.now();
      timer.current = setInterval(() => {
        const s = Math.floor((Date.now() - t0) / 1000);
        setSecs(s);
        if (s >= MAX_SEC) stop();
      }, 250);
    } catch {
      setError(t('micError'));
      setTyping(true);
      setPhase('idle');
    }
  }

  function cancel() {
    rec.current?.cancel();
    rec.current = null;
    if (timer.current) clearInterval(timer.current);
    setPhase('idle');
  }

  async function stop() {
    if (timer.current) clearInterval(timer.current);
    const r = rec.current;
    rec.current = null;
    if (!r) return;
    setPhase('processing');
    setStep(0);
    try {
      const wav = await r.stop();
      const res = await transcribe(wav, lang);
      if (res.demo) {
        // Gnani not configured: be explicit that this transcript is a sample, not the worker's audio.
        setIsDemoTranscript(true);
        await understand(t('exampleText'));
      } else if (res.transcript?.trim()) {
        setIsDemoTranscript(false);
        await understand(res.transcript.trim());
      } else throw new Error(res.error || 'empty');
    } catch {
      setError(t('sttError'));
      setPhase('error');
    }
  }

  async function understand(text: string) {
    // One mic for everything: questions → Ask; (signed-in) availability / find work / invitations → their screens; else a work log.
    const route = routeWorkerUtterance(text, data).to;
    if (route === 'ask') { router.push('/ask?q=' + encodeURIComponent(text)); return; }
    if (store.account && route === 'availability') { router.push('/availability?say=' + encodeURIComponent(text)); return; }
    if (store.account && route === 'find_work') { router.push('/opportunities?say=' + encodeURIComponent(text)); return; }
    if (store.account && route === 'invitations') { router.push('/deals'); return; }
    setTranscript(text);
    setPhase('processing');
    setStep(1);
    let extraction: Extraction | null = null;
    try {
      const res = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'extract', lang, text, data: { households: data.households } }) });
      const json = await res.json();
      extraction = json.extraction;
      setProvider(json.provider === 'gemini' ? `Gemini (${json.model})` : 'rules');
    } catch {
      const { extractFallback } = await import('@/lib/fallback');
      extraction = extractFallback(text, data, lang);
      setProvider('rules (offline)');
    }
    setStep(2);
    await new Promise((r) => setTimeout(r, 350));
    const e = extraction!;
    setEx(e);
    const d: Draft = {
      date: e.date ?? '',
      householdId: e.householdId ?? '',
      newHousehold: e.householdId ? '' : e.household ?? '',
      duties: e.duties,
      hours: e.hours != null ? String(e.hours) : '',
      expectedPay: e.expectedPay != null ? String(e.expectedPay) : '',
      receivedPay: e.receivedPay != null ? String(e.receivedPay) : '',
      notes: e.notes ?? '',
    };
    setDraft(d);
    setConfirmed(false);
    setEditing(new Set());
    const fields = [...new Set([...e.questions.map((q) => q.field as ExtractField), ...missingFields(d)])];
    setAskFields(fields);
    setPhase(fields.length ? 'clarify' : 'review');
    if (fields.length && data.settings.voiceReplies) {
      const q = e.questions.find((x) => x.field === fields[0])?.question ?? t(Q_KEY[fields[0]]);
      speak(q, lang);
    }
  }

  // ---------- answer a clarifying question by voice → fills that field automatically ----------
  async function answerByVoice(f: ExtractField) {
    stopSpeaking();
    if (answering === f && ansRec.current) {
      const r = ansRec.current;
      ansRec.current = null;
      setAnswering(null);
      setAnsBusy(f);
      try {
        const res = await transcribe(await r.stop(), lang);
        const text = res.transcript?.trim();
        if (!text) throw new Error(res.demo ? t('demoMode') : t('sttError'));
        await applyAnswer(f, text);
      } catch (e) {
        setAnsErr((x) => ({ ...x, [f]: e instanceof Error && e.message ? e.message : t('sttError') }));
      } finally {
        setAnsBusy(null);
      }
      return;
    }
    ansRec.current?.cancel();
    setAnsErr((x) => ({ ...x, [f]: '' }));
    try {
      ansRec.current = await startRecording(setLevels);
      setAnswering(f);
    } catch {
      setAnsErr((x) => ({ ...x, [f]: t('micError') }));
    }
  }

  async function applyAnswer(f: ExtractField, text: string) {
    setHeard((h) => ({ ...h, [f]: text }));
    const question = ex?.questions.find((q) => q.field === f)?.question ?? t(Q_KEY[f]);
    let e: Extraction | null = null;
    try {
      // Give the model the original statement + the Q/A so short answers ("నాలుగు", "800 ఇచ్చారు") are understood in context.
      const res = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'extract', lang, text: `${transcript}\nQ: ${question}\nA: ${text}`, data: { households: data.households } }) });
      e = (await res.json()).extraction ?? null;
    } catch { /* fall through to local rules */ }
    const fb = extractFallback(text, data, lang);
    const nums = (wordsToDigits(text).match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
    setDraft((d) => {
      const n = { ...d };
      if (f === 'date') n.date = e?.date ?? fb.date ?? d.date;
      if (f === 'household') {
        const id = e?.householdId ?? fb.householdId;
        const name = e?.household ?? fb.household ?? text.replace(/[.!?।,]/g, '').trim();
        if (id) { n.householdId = id; n.newHousehold = ''; } else { n.householdId = ''; n.newHousehold = name; }
      }
      if (f === 'hours') { const h = e?.hours ?? fb.hours ?? nums[0]; if (h) n.hours = String(h); }
      if (f === 'pay') {
        const exp = e?.expectedPay ?? fb.expectedPay ?? (nums.length ? Math.max(...nums) : null);
        const rec = e?.receivedPay ?? fb.receivedPay ?? (nums.length ? Math.min(...nums) : null);
        if (exp != null) n.expectedPay = String(exp);
        if (rec != null) n.receivedPay = String(rec);
      }
      if (f === 'duties') { const ds = e?.duties.length ? e.duties : fb.duties; if (ds.length) n.duties = [...new Set([...d.duties, ...ds])]; }
      return n;
    });
  }

  function save() {
    setPhase('saving');
    const householdId = draft.householdId || store.upsertHousehold(draft.newHousehold);
    const expected = Number(draft.expectedPay) || 0;
    const received = Number(draft.receivedPay) || 0;
    const id = 'r-' + uid();
    store.saveRecord({
      id,
      date: draft.date,
      householdId,
      duties: draft.duties,
      hours: Number(draft.hours),
      expectedPay: expected,
      receivedPay: received,
      paymentStatus: statusFor(expected, received),
      notes: draft.notes.trim(),
      source: source.current,
      confidence: ex?.confidence,
      transcript,
      confirmedAt: new Date().toISOString(),
    });
    setSavedId(id);
    setTimeout(() => {
      setPhase('saved');
      if (data.settings.voiceReplies) speak(t('savedTitle'), lang);
    }, 450);
  }

  function reset() {
    setPhase('idle'); setTranscript(''); setTyped(''); setEx(null); setDraft(EMPTY); setIsDemoTranscript(false); setEditTranscript(false); setError('');
  }

  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const hh = data.households.find((h) => h.id === draft.householdId);
  const hhLabel = hh ? hhName(lang, hh) : draft.newHousehold ? hhName(lang, { id: '', names: { te: draft.newHousehold, hi: draft.newHousehold, en: draft.newHousehold } }) : '';
  const missing = missingFields(draft);
  const uncertain = new Set(ex?.uncertain ?? []);

  // ---------- field editors (shared by clarify + review) ----------
  const editor = (f: ExtractField) => {
    switch (f) {
      case 'date':
        return (
          <div>
            <div className="chips">
              <button className={`chip${draft.date === todayYmd() ? ' on' : ''}`} onClick={() => set({ date: todayYmd() })}>{t('today')}</button>
              <button className={`chip${draft.date === ymd(addDays(new Date(), -1)) ? ' on' : ''}`} onClick={() => set({ date: ymd(addDays(new Date(), -1)) })}>{t('yesterday')}</button>
            </div>
            <input type="date" className="input mt-sm" value={draft.date} max={todayYmd()} onChange={(e) => set({ date: e.target.value })} aria-label={t('date')} />
          </div>
        );
      case 'household':
        return (
          <div>
            <select className="input" value={draft.householdId} onChange={(e) => set({ householdId: e.target.value, newHousehold: '' })} aria-label={t('selectHousehold')}>
              <option value="">{t('selectHousehold')}</option>
              {data.households.map((h) => <option key={h.id} value={h.id}>{hhName(lang, h)}</option>)}
            </select>
            {!draft.householdId && <input className="input mt-sm" placeholder={t('newHousehold')} value={draft.newHousehold} onChange={(e) => set({ newHousehold: e.target.value })} aria-label={t('newHousehold')} />}
          </div>
        );
      case 'hours':
        return (
          <div>
            <div className="chips">{[1, 2, 3, 4, 5, 6, 8].map((h) => <button key={h} className={`chip${draft.hours === String(h) ? ' on' : ''}`} onClick={() => set({ hours: String(h) })}>{h}</button>)}</div>
            <input type="number" inputMode="decimal" min="0.5" max="24" step="0.5" className="input mt-sm" value={draft.hours} onChange={(e) => set({ hours: e.target.value })} aria-label={t('hours')} />
          </div>
        );
      case 'pay':
        return (
          <div className="field-row">
            <label className="field"><span>{t('expectedPay')} (₹)</span><input type="number" inputMode="numeric" min="0" value={draft.expectedPay} onChange={(e) => set({ expectedPay: e.target.value })} /></label>
            <label className="field"><span>{t('receivedPay')} (₹)</span><input type="number" inputMode="numeric" min="0" value={draft.receivedPay} onChange={(e) => set({ receivedPay: e.target.value })} /></label>
          </div>
        );
      case 'duties':
        return (
          <div className="chips">
            {DUTIES.map((d) => {
              const on = draft.duties.includes(d);
              return <button key={d} aria-pressed={on} className="chip" onClick={() => set({ duties: on ? draft.duties.filter((x) => x !== d) : [...draft.duties, d] })}>{on && <Icon name="check" size={14} />}{dutyLabel(lang, d)}</button>;
            })}
          </div>
        );
    }
  };

  const transcriptCard = (
    <div className="card transcript-card">
      <div className="row between">
        <span className="muted-strong"><Icon name="chat" size={16} /> {t('youSaid')}</span>
        <button className="btn btn-ghost btn-sm" onClick={() => setEditTranscript(!editTranscript)}><Icon name="pen" size={16} />{t('editTranscript')}</button>
      </div>
      {isDemoTranscript && <p className="pill pill-warm mt-sm" style={{ whiteSpace: 'normal' }}>{t('demoTranscript')}</p>}
      {editTranscript ? (
        <>
          <textarea className="input mt-sm" value={transcript} onChange={(e) => setTranscript(e.target.value)} aria-label={t('youSaid')} />
          <button className="btn btn-soft btn-sm mt-sm" onClick={() => { setEditTranscript(false); setIsDemoTranscript(false); source.current = 'text'; understand(transcript); }}><Icon name="refresh" size={16} />{t('reprocess')}</button>
        </>
      ) : (
        <p className="quote">“{transcript}”</p>
      )}
      {provider && <small className="muted">{t('aiBy')}: {provider}</small>}
    </div>
  );

  return (
    <Screen back="/home" nav={phase !== 'recording'}>
      {phase === 'idle' && (
        <section className="v-center">
          <ServiceBanner />
          <h1 className="v-title">{t('speakTitle')}</h1>
          <p className="muted">{t('speakSub')}</p>
          <button className="big-mic" onClick={start} aria-label={t('tapToSpeak')}>
            <Icon name="mic" size={56} stroke={2} />
            <b>{t('tapToSpeak')}</b>
          </button>
          {error && <p className="disclaimer" role="alert"><Icon name="info" size={18} />{error}</p>}
          <div className="card tint examples">
            <p className="green"><Icon name="sparkle" size={16} /> <b>{t('examples')}</b></p>
            {(['exampleText', 'ex1', 'ex2', 'ex3'] as Key[]).map((k) => (
              <button key={k} className="ex-line" onClick={() => { source.current = 'text'; setIsDemoTranscript(false); understand(t(k)); }}>
                “{t(k)}” <Icon name="arrow" size={16} />
              </button>
            ))}
            <small className="muted">{t('useExample')}</small>
          </div>
          {typing ? (
            <div className="card mt">
              <textarea className="input" placeholder={t('typeHere')} value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={t('typeHere')} autoFocus />
              <button className="btn btn-primary block mt-sm" disabled={!typed.trim()} onClick={() => { source.current = 'text'; understand(typed.trim()); }}>{t('submit')} <Icon name="arrow" /></button>
            </div>
          ) : (
            <button className="btn btn-soft block mt" onClick={() => setTyping(true)}><Icon name="keyboard" />{t('typeInstead')}</button>
          )}
        </section>
      )}

      {phase === 'recording' && (
        <section className="v-center recording" aria-live="polite">
          <h1 className="v-title">{t('listening')}</h1>
          <p className="muted">{t('speakSub')}</p>
          <div className="rec-zone">
            <span className="wave-bars live" aria-hidden="true">{levels.slice(0, 5).map((v, i) => <i key={i} style={{ height: 8 + v * 56 }} />)}</span>
            <div className="rec-circle">
              <span className="ring" /><span className="ring r2" />
              <Icon name="mic" size={48} />
              <b className="num">00:{String(secs).padStart(2, '0')}</b>
            </div>
            <span className="wave-bars live" aria-hidden="true">{levels.slice(5, 10).map((v, i) => <i key={i} style={{ height: 8 + v * 56 }} />)}</span>
          </div>
          <div className="card tint examples">
            <p className="green"><Icon name="sparkle" size={16} /> <b>{t('examples')}</b></p>
            <p className="small">• “{t('ex1')}”</p>
            <p className="small">• “{t('ex2')}”</p>
          </div>
          <div className="rec-actions">
            <button className="icon-btn cancel" onClick={cancel} aria-label={t('cancel')}><Icon name="x" /></button>
            <button className="stop-btn" onClick={stop} aria-label={t('stopRec')}><Icon name="stop" size={30} /></button>
            <span style={{ width: 52 }} />
          </div>
          <p className="muted">{t('stopRec')} · {MAX_SEC - secs}s</p>
        </section>
      )}

      {phase === 'processing' && (
        <section className="v-center" aria-live="polite" aria-busy="true">
          <div className="proc-icon"><Icon name="sparkle" size={40} /></div>
          <h1 className="v-title">{t('understanding')}</h1>
          <ul className="steps">
            {(['stepTranscribe', 'stepExtract', 'stepPrepare'] as Key[]).map((k, i) => (
              <li key={k} className={i < step ? 'done' : i === step ? 'now' : ''}>
                {i < step ? <span className="tick"><Icon name="check" size={16} stroke={3} /></span> : i === step ? <span className="spinner" /> : <span className="tick off" />}
                {t(k)}
              </li>
            ))}
          </ul>
          {transcript && <p className="quote mt">“{transcript}”</p>}
          <div className="skeleton" style={{ height: 70, marginTop: 20 }} />
        </section>
      )}

      {phase === 'error' && (
        <section className="v-center">
          <div className="proc-icon warm"><Icon name="info" size={40} /></div>
          <h1 className="v-title">{t('sttError')}</h1>
          <div className="stack-btns mt">
            <button className="btn btn-primary block" onClick={start}><Icon name="mic" />{t('tryAgain')}</button>
            <button className="btn btn-soft block" onClick={() => { setTyping(true); setPhase('idle'); }}><Icon name="keyboard" />{t('typeInstead')}</button>
          </div>
        </section>
      )}

      {phase === 'clarify' && (
        <section>
          <h1 className="v-title left">{t('clarifyTitle')}</h1>
          <p className="muted">{t('clarifySub')}</p>
          <div className="mt">{transcriptCard}</div>
          {askFields.map((f) => (
            <div key={f} className="card q-card">
              <p className="q"><span className="ic"><Icon name="help" size={20} /></span>{ex?.questions.find((q) => q.field === f)?.question ?? t(Q_KEY[f])}
                <button className="icon-btn" onClick={() => speak(ex?.questions.find((q) => q.field === f)?.question ?? t(Q_KEY[f]), lang)} aria-label={t('listen')}><Icon name="volume" size={18} /></button>
              </p>
              <button className={`btn block answer-btn${answering === f ? ' live' : ''}`} onClick={() => answerByVoice(f)} disabled={ansBusy === f || (!!answering && answering !== f)} aria-pressed={answering === f}>
                {ansBusy === f ? <><span className="spinner" /> {t('understanding')}</> : answering === f ? <><Icon name="stop" size={18} /> {t('stopRec')} <span className="wave-bars live" aria-hidden="true" style={{ height: 24 }}>{levels.slice(0, 6).map((v, i) => <i key={i} style={{ height: 4 + v * 20, background: '#fff' }} />)}</span></> : <><Icon name="mic" size={20} /> {t('answerByVoice')}</>}
              </button>
              {heard[f] && <p className="heard"><Icon name="chat" size={14} /> “{heard[f]}”</p>}
              {ansErr[f] && <p className="terra small-err" role="alert">{ansErr[f]}</p>}
              <p className="or-type">{t('orType')}</p>
              {editor(f)}
            </div>
          ))}
          <button className="btn btn-primary block mt" disabled={missing.length > 0} onClick={() => { setEx((e) => (e ? { ...e, uncertain: e.uncertain.filter((u) => !askFields.includes(u as ExtractField)) } : e)); setPhase('review'); }}>{t('continue')} <Icon name="arrow" /></button>
          {missing.length > 0 && <p className="muted center mt-sm">{t('required')}: {missing.map((m) => t(Q_KEY[m])).join(' · ')}</p>}
        </section>
      )}

      {phase === 'review' && (
        <section>
          <h1 className="v-title">{t('reviewTitle')}</h1>
          <p className="muted center">{t('reviewSub')}</p>
          <div className="card review mt">
            {([
              ['date', 'calendar', t('date'), draft.date ? fmtDate(lang, draft.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : ''],
              ['household', 'home', t('household'), hhLabel],
              ['duties', 'list', t('duties'), draft.duties.map((d) => dutyLabel(lang, d)).join(', ')],
              ['hours', 'clock', t('hours'), draft.hours ? `${draft.hours} ${t('hoursU')}` : ''],
              ['pay', 'rupee', `${t('expectedPay')} / ${t('receivedPay')}`, draft.expectedPay !== '' ? `${inr(Number(draft.expectedPay))} / ${inr(Number(draft.receivedPay || 0))}` : ''],
            ] as [ExtractField, IconName, string, string][]).map(([f, icon, label, value]) => (
              <div key={f} className={`r-row${uncertain.has(f) ? ' unsure' : ''}`}>
                <span className="ic"><Icon name={icon} size={20} /></span>
                <div className="grow">
                  <b>{label}</b>
                  {editing.has(f) ? <div className="mt-sm">{editor(f)}</div> : <p>{value || <span className="terra">{t('required')}</span>}</p>}
                  {uncertain.has(f) && !editing.has(f) && <span className="pill pill-partial mt-sm">{t('uncertain')}</span>}
                </div>
                <button className="icon-btn" onClick={() => setEditing((s) => { const n = new Set(s); if (n.has(f)) n.delete(f); else n.add(f); return n; })} aria-label={`${t('edit')} ${label}`} aria-pressed={editing.has(f)}>
                  <Icon name={editing.has(f) ? 'check' : 'pen'} size={20} />
                </button>
              </div>
            ))}
            <div className="r-row">
              <span className="ic"><Icon name="file" size={20} /></span>
              <div className="grow">
                <b>{t('notes')}</b>
                <input className="input mt-sm" value={draft.notes} onChange={(e) => set({ notes: e.target.value })} aria-label={t('notes')} />
              </div>
            </div>
            {draft.expectedPay !== '' && <p className="center mt-sm"><span className={`pill pill-${statusFor(Number(draft.expectedPay), Number(draft.receivedPay || 0))}`}>{t(statusFor(Number(draft.expectedPay), Number(draft.receivedPay || 0)))}</span></p>}
          </div>
          <div className="mt">{transcriptCard}</div>
          <label className="check mt">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            <span>{t('confirmAmounts')}: {draft.hours || '?'} {t('hoursU')}, {draft.expectedPay !== '' ? inr(Number(draft.expectedPay)) : '?'} / {draft.receivedPay !== '' ? inr(Number(draft.receivedPay)) : '?'}</span>
          </label>
          <div className="stack-btns mt">
            <button className="btn btn-primary block" disabled={!confirmed || missing.length > 0} onClick={save}><Icon name="check" />{t('saveYes')}</button>
            <button className="btn btn-soft block" onClick={() => setEditing(new Set(['date', 'household', 'duties', 'hours', 'pay']))}><Icon name="pen" />{t('makeChanges')}</button>
          </div>
        </section>
      )}

      {phase === 'saving' && (
        <section className="v-center" aria-live="polite"><span className="spinner" style={{ width: 48, height: 48 }} /><p className="mt">{t('saving')}</p></section>
      )}

      {phase === 'saved' && (
        <section className="v-center" aria-live="polite">
          <div className="success-badge"><Icon name="check" size={56} stroke={3} /></div>
          <h1 className="v-title green">{t('savedTitle')}</h1>
          <p className="muted">{t('savedSub')}</p>
          <div className="card mt" style={{ textAlign: 'left', width: '100%' }}>
            <div className="kv-row"><span className="ic"><Icon name="calendar" size={20} /></span><span className="kv-label">{t('date')}</span><span className="kv-value">{fmtDate(lang, draft.date)}</span></div>
            <div className="kv-row"><span className="ic"><Icon name="home" size={20} /></span><span className="kv-label">{t('household')}</span><span className="kv-value">{hhLabel}</span></div>
            <div className="kv-row"><span className="ic"><Icon name="list" size={20} /></span><span className="kv-label">{t('duties')}</span><span className="kv-value">{draft.duties.map((d) => dutyLabel(lang, d)).join(', ')}</span></div>
            <div className="kv-row"><span className="ic"><Icon name="clock" size={20} /></span><span className="kv-label">{t('hours')}</span><span className="kv-value">{draft.hours} {t('hoursU')}</span></div>
            <div className="kv-row"><span className="ic"><Icon name="rupee" size={20} /></span><span className="kv-label">{t('receivedPay')}</span><span className="kv-value">{inr(Number(draft.receivedPay))} / {inr(Number(draft.expectedPay))}</span></div>
          </div>
          <div className="stack-btns mt" style={{ width: '100%' }}>
            <button className="btn btn-primary block" onClick={reset}><Icon name="plus" />{t('logAnother')}</button>
            <Link className="btn btn-soft block" href={savedId ? `/history/${savedId}` : '/history'}><Icon name="bars" />{t('viewHistory')}</Link>
          </div>
        </section>
      )}

      <style>{`
        .v-center { display: flex; flex-direction: column; align-items: center; text-align: center; }
        .v-title { margin: 8px 0 6px; font-size: 1.8em; color: var(--ink); text-align: center; }
        .v-title.left { text-align: left; }
        .center { text-align: center; }
        .muted-strong { font-weight: 600; color: var(--ink-2); display: inline-flex; align-items: center; gap: 6px; }
        .big-mic { margin: 28px 0; width: 210px; height: 210px; border-radius: 50%; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
          background: radial-gradient(circle at 40% 30%, #2f8a55, var(--forest) 55%, var(--forest-700)); box-shadow: 0 0 0 14px rgba(169,201,154,.4), 0 0 0 30px rgba(211,226,196,.3), var(--shadow-lg); transition: transform .15s; }
        .big-mic:active { transform: scale(.97); }
        .examples { text-align: left; width: 100%; margin-top: 8px; }
        .examples p { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; }
        .examples .small { font-size: .9em; color: var(--ink-2); display: block; }
        .ex-line { display: flex; width: 100%; justify-content: space-between; align-items: center; gap: 8px; text-align: left; padding: 10px 0; border-bottom: 1px dashed var(--sage-200); font-size: .92em; color: var(--ink-2); min-height: 44px; }
        .ex-line svg { flex: none; color: var(--forest); }
        .rec-zone { display: flex; align-items: center; gap: 16px; margin: 30px 0; }
        .rec-circle { position: relative; width: 190px; height: 190px; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: #fff; background: radial-gradient(circle at 40% 30%, #2f8a55, var(--forest) 60%); box-shadow: var(--shadow-lg); }
        .rec-circle .ring { position: absolute; inset: 0; border-radius: 50%; border: 10px solid var(--sage-300); animation: ring 1.6s ease-out infinite; }
        .rec-circle .ring.r2 { animation-delay: .8s; }
        .rec-actions { display: flex; align-items: center; justify-content: space-between; width: 100%; max-width: 300px; margin-top: 22px; }
        .rec-actions .cancel { width: 52px; height: 52px; background: var(--ivory); border: 1px solid var(--line); }
        .stop-btn { width: 84px; height: 84px; border-radius: 50%; background: #c0412b; color: #fff; display: grid; place-items: center; box-shadow: 0 8px 22px rgba(192,65,43,.35); }
        .proc-icon { width: 96px; height: 96px; border-radius: 50%; display: grid; place-items: center; margin: 30px 0 8px; background: var(--sage-100); color: var(--forest); }
        .proc-icon.warm { background: var(--terracotta-50); color: var(--terracotta-700); }
        .steps { list-style: none; padding: 0; margin: 20px 0 0; width: 100%; display: grid; gap: 10px; text-align: left; }
        .steps li { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 14px; background: var(--ivory); border: 1px solid var(--line); color: var(--muted); }
        .steps li.done, .steps li.now { color: var(--ink); font-weight: 600; }
        .tick { width: 24px; height: 24px; border-radius: 50%; background: var(--forest-500); color: #fff; display: grid; place-items: center; flex: none; }
        .tick.off { background: var(--sage-100); }
        .quote { font-size: 1.02em; color: var(--ink-2); font-style: italic; margin-top: 8px; }
        .transcript-card small { display: block; margin-top: 8px; font-size: .78em; }
        .q-card { margin-top: 12px; }
        .q { display: flex; align-items: center; gap: 10px; font-weight: 700; margin-bottom: 12px; }
        .q .icon-btn { margin-left: auto; }
        .answer-btn { background: var(--forest); color: #fff; margin-bottom: 8px; }
        .answer-btn.live { background: #c0412b; }
        .heard { font-style: italic; color: var(--ink-2); margin: 4px 0 8px; display: flex; gap: 6px; align-items: center; }
        .small-err { font-size: .88em; margin-bottom: 6px; }
        .or-type { text-align: center; color: var(--muted); font-size: .82em; margin: 4px 0 8px; }
        .review { padding: 6px 14px; }
        .r-row { display: flex; gap: 12px; align-items: flex-start; padding: 14px 0; border-bottom: 1px solid var(--line); }
        .r-row:last-of-type { border-bottom: 0; }
        .r-row .ic { width: 42px; height: 42px; }
        .r-row b { display: block; }
        .r-row p { color: var(--ink-2); }
        .r-row.unsure { background: linear-gradient(90deg, #fff7e6, transparent); margin: 0 -14px; padding: 14px; }
        .success-badge { width: 120px; height: 120px; margin: 24px 0 10px; border-radius: 42% 58% 50% 50% / 50% 45% 55% 50%; display: grid; place-items: center; color: #fff; background: radial-gradient(circle at 40% 30%, #7fbf6a, var(--forest-500)); box-shadow: 0 0 0 10px var(--sage-100); animation: pop .5s cubic-bezier(.2,.9,.3,1.3) both; }
      `}</style>
    </Screen>
  );
}
