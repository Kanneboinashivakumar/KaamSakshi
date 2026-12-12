'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { Hero, IconField, MicPanel, SERVICE_ICON, Tabs, Tile, useVoice } from '@/components/kit';
import { Suspense } from 'react';
import { DAYS, HScreen, mk, Notice, PlacePicker, SERVICE_LABEL, useBusy, useMe } from '@/lib/mk';
import { ampm, daysLabel } from '@/lib/schedule';
import type { Place } from '@/lib/geo';

interface Form { service: string; duties: string[]; locality: Place | null; locText: string; frequency: string; days: number[]; start_time: string; end_time: string; start_date: string; duration_days: string; budget_min: string; budget_max: string; pay_unit: string; notes: string; source: 'voice' | 'form' }
const blank: Form = { service: '', duties: [], locality: null, locText: '', frequency: 'recurring', days: [], start_time: '', end_time: '', start_date: '', duration_days: '', budget_min: '', budget_max: '', pay_unit: 'month', notes: '', source: 'form' };
const Q: Record<string, string> = { service: 'Which kind of help do you need?', locality: 'Which area is the work in?', frequency: 'Is it regular, one-time or temporary?', start_date: 'When should it start?', time: 'What are the working hours?', days: 'Which days of the week?', budget: 'What pay range are you offering?' };
const TEMPLATES = ['cooking', 'cleaning', 'eldercare', 'childcare', 'gardening', 'other'];
const today = () => new Date().toISOString().slice(0, 10);

function Post() {
  const me = useMe('household');
  const sp = useSearchParams();
  const [f, setF] = useState<Form>(blank);
  const [mode, setMode] = useState<'speak' | 'type'>('speak');
  const [step, setStep] = useState<'create' | 'review' | 'done'>('create');
  const [heard, setHeard] = useState('');
  const [published, setPublished] = useState(false);
  const idem = useRef(typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now()));
  const { busy, error, run } = useBusy();
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((o) => ({ ...o, [k]: v }));

  const fromText = (text: string) => run(async () => {
    const { draft: d } = await mk<{ draft: any }>('extract/requirement', 'POST', { text });
    setHeard(text);
    setF((o) => ({ ...o, service: d.service ?? o.service, duties: d.duties?.length ? d.duties : o.duties, locText: d.locality_text ?? o.locText, frequency: d.frequency ?? o.frequency, days: d.days?.length ? d.days : o.days, start_time: d.start_time ?? o.start_time, end_time: d.end_time ?? o.end_time, start_date: d.start_date ?? o.start_date, duration_days: d.duration_days ? String(d.duration_days) : o.duration_days, budget_min: d.budget_min ? String(d.budget_min) : o.budget_min, budget_max: d.budget_max ? String(d.budget_max) : o.budget_max, pay_unit: d.pay_unit ?? o.pay_unit, notes: d.notes ?? o.notes, source: 'voice' }));
    setStep('review');
  });
  const voice = useVoice(fromText);
  const auto = useRef(false);
  useEffect(() => { const t = sp.get('text'); if (me && t && !auto.current) { auto.current = true; void fromText(t); } }, [me, sp]); // from the voice assistant
  const [typed, setTyped] = useState('');

  const missing = (): string[] => {
    const m: string[] = [];
    if (!f.service) m.push('service'); if (!f.locality) m.push('locality'); if (!f.frequency) m.push('frequency'); if (!f.start_date) m.push('start_date');
    if (!f.start_time || !f.end_time || f.start_time >= f.end_time) m.push('time');
    if (f.frequency === 'recurring' && !f.days.length) m.push('days');
    if (!f.budget_min && !f.budget_max) m.push('budget');
    return m;
  };
  const body = (publish: boolean) => ({ ...f, duration_days: f.duration_days ? Number(f.duration_days) : null, budget_min: f.budget_min ? Number(f.budget_min) : null, budget_max: f.budget_max ? Number(f.budget_max) : null, duties: f.duties.length ? f.duties : f.service ? [f.service] : [], publish, idem_key: idem.current });
  const save = (publish: boolean) => run(async () => { await mk('requirements', 'POST', body(publish)); setPublished(publish); setStep('done'); });
  if (!me) return null;
  const miss = missing();

  const fields = (
    <div className="k-fields two">
      <IconField icon={SERVICE_ICON[f.service] ?? 'grid'} label="Service needed" required><select value={f.service} onChange={(e) => set('service', e.target.value)}><option value="">Choose…</option>{Object.entries(SERVICE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></IconField>
      <IconField icon="briefcase" label="Work type" required group><span className="k-seg">{[['recurring', 'Regular'], ['one_time', 'One-time'], ['temporary', 'Temporary']].map(([k, l]) => <button type="button" key={k} aria-pressed={f.frequency === k} onClick={() => set('frequency', k)}>{l}</button>)}</span></IconField>
      {f.frequency === 'recurring' && <IconField icon="calendar" label="Days" required wide group><span className="k-seg">{DAYS.map((d, i) => <button type="button" key={d} aria-pressed={f.days.includes(i)} onClick={() => set('days', f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i].sort())}>{d}</button>)}</span></IconField>}
      {f.frequency === 'temporary' && <IconField icon="calendar" label="For how many days?"><input inputMode="numeric" value={f.duration_days} onChange={(e) => set('duration_days', e.target.value.replace(/\D/g, ''))} placeholder="e.g. 14" /></IconField>}
      <IconField icon="clock" label="Preferred timing" required><span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="time" aria-label="Start time" value={f.start_time} onChange={(e) => set('start_time', e.target.value)} /> – <input type="time" aria-label="End time" value={f.end_time} onChange={(e) => set('end_time', e.target.value)} /></span></IconField>
      <IconField icon="calendar" label="Start date" required><input type="date" min={today()} value={f.start_date} onChange={(e) => set('start_date', e.target.value)} /></IconField>
      <div className="k-field wide"><span className="k-field-ic"><Icon name="pin" size={20} /></span><div className="k-field-body"><PlacePicker value={f.locality} onChange={(p) => set('locality', p)} initialText={f.locText} label="Location *" /></div></div>
      <IconField icon="rupee" label="Expected pay" required wide>
        <span style={{ display: 'flex', gap: 6 }}>
          <input inputMode="numeric" aria-label="From ₹" placeholder="From ₹" value={f.budget_min} onChange={(e) => set('budget_min', e.target.value.replace(/\D/g, ''))} />
          <input inputMode="numeric" aria-label="Up to ₹" placeholder="Up to ₹" value={f.budget_max} onChange={(e) => set('budget_max', e.target.value.replace(/\D/g, ''))} />
          <select aria-label="Per" value={f.pay_unit} onChange={(e) => set('pay_unit', e.target.value)} style={{ maxWidth: 110 }}><option value="month">/month</option><option value="day">/day</option><option value="hour">/hour</option><option value="visit">/visit</option></select>
        </span>
      </IconField>
      <IconField icon="file" label="Additional notes (optional)" wide><textarea value={f.notes} maxLength={200} onChange={(e) => set('notes', e.target.value)} placeholder="e.g. South Indian cooking preferred, family of 4." /><small className="muted" style={{ textAlign: 'right' }}>{f.notes.length} / 200</small></IconField>
    </div>
  );

  return (
    <HScreen me={me} back="/h">
      {step === 'create' && (
        <>
          <Hero title="Post a Requirement" sub="Tell us what help you need. Speak or type — you review everything before it is published." icon="clipboard" />
          <Tabs label="How to create" value={mode} onChange={setMode} items={[{ id: 'speak', label: 'Speak & create', icon: 'mic' }, { id: 'type', label: 'Type details', icon: 'pen' }]} />
          {error && <Notice kind="error">{error}</Notice>}
          {mode === 'speak' ? (
            <>
              <MicPanel voice={voice} prompt="Tap to speak" example="“I need a cook for lunch and dinner, Monday to Friday 12 to 2, near Kondapur, 5000 to 7000 per month, from next Monday.”" />
              <div className="k-or">or type it</div>
              <form onSubmit={(e) => { e.preventDefault(); if (typed.trim()) void fromText(typed.trim()); }} className="k-composer" style={{ marginTop: 0 }}>
                <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Describe the help you need…" aria-label="Describe the help you need" />
                <button className="btn btn-primary btn-sm" disabled={busy || !typed.trim()}>{busy ? '…' : 'Continue'}</button>
              </form>
            </>
          ) : (
            <>
              <h2 className="mt" style={{ fontSize: '1.05em' }}>Choose a quick template</h2>
              <div className="k-tiles six mt-sm">{TEMPLATES.map((s) => <Tile key={s} icon={SERVICE_ICON[s]} label={SERVICE_LABEL[s]} active={f.service === s} onClick={() => setF((o) => ({ ...o, service: s, duties: [s] }))} />)}</div>
              <h2 className="mt" style={{ fontSize: '1.05em' }}>Requirement details</h2>
              <div className="mt-sm">{fields}</div>
              <button className="btn btn-primary block mt" onClick={() => setStep('review')}>Review <Icon name="arrow" /></button>
            </>
          )}
          <div className="k-section tint">
            <strong className="row" style={{ gap: 8 }}><Icon name="sparkle" /> What KaamSakshi does</strong>
            <ul className="muted k-small" style={{ margin: '8px 0 0', paddingLeft: 18 }}><li>Turns your words into a clear, editable post</li><li>Shows it to workers who browse requirements nearby</li><li>Notifies you when a worker shows interest — you decide who to talk to</li></ul>
          </div>
        </>
      )}

      {step === 'review' && (
        <form onSubmit={(e) => { e.preventDefault(); if (!miss.length) void save(true); }}>
          <Hero title="Review & Publish" sub="Please check and correct the details. Nothing is published until you tap Publish." icon="checkcircle" />
          {heard && (
            <div className="k-section" style={{ marginTop: 0 }}>
              <div className="row between"><strong className="row" style={{ gap: 6 }}><Icon name="mic" size={18} /> Your voice input</strong><button type="button" className="btn btn-outline btn-sm" onClick={() => setStep('create')}><Icon name="pen" size={14} /> Edit voice</button></div>
              <p className="mt-sm" style={{ fontStyle: 'italic' }}>“{heard}”</p>
            </div>
          )}
          {f.service && (
            <div className="k-section tint">
              <div className="row" style={{ gap: 12 }}><span className="ic lg"><Icon name={SERVICE_ICON[f.service]} size={28} /></span><div><h2>{SERVICE_LABEL[f.service]}</h2><p className="muted k-small">{[f.frequency === 'recurring' ? daysLabel(f.days) : f.frequency.replace('_', ' '), f.start_time && `${ampm(f.start_time)} – ${ampm(f.end_time)}`, f.locality?.name ?? f.locText].filter(Boolean).join(' · ')}</p></div></div>
            </div>
          )}
          {miss.length > 0 && <div className="k-note warn mt" role="status"><Icon name="info" size={18} /><span><strong>{Q[miss[0]]}</strong>{miss.length > 1 && ` (${miss.length - 1} more detail${miss.length > 2 ? 's' : ''} needed)`}</span></div>}
          {error && <Notice kind="error">{error}</Notice>}
          <div className="mt">{fields}</div>
          <div className="k-section tint">
            <strong className="row" style={{ gap: 8 }}><Icon name="info" /> What happens next?</strong>
            <div className="k-stats mt-sm"><div className="k-stat"><Icon name="users" /><span>Your requirement is published</span></div><div className="k-stat"><Icon name="bell" /><span>Workers nearby can show interest</span></div><div className="k-stat"><Icon name="chat" /><span>You review interest and invite</span></div></div>
            <p className="muted k-small mt-sm">Only your area is shown — never your address. Publishing doesn’t guarantee a match.</p>
          </div>
          <div className="k-cta-row">
            <button type="button" className="btn btn-outline" disabled={busy || !f.service} onClick={() => save(false)}><Icon name="bookmark" size={18} /> Save draft</button>
            <button className="btn btn-primary" disabled={busy || miss.length > 0}><Icon name="send" size={18} /> {busy ? 'Publishing…' : 'Publish'}</button>
          </div>
        </form>
      )}

      {step === 'done' && (
        <div className="k-success">
          <span className="k-seal"><Icon name="check" size={48} stroke={3} /></span>
          <h1>{published ? 'Requirement published!' : 'Draft saved'}</h1>
          <p className="muted">{published ? 'Workers browsing nearby can now see it and show interest. You’ll get a notification.' : 'You can publish it later from My Requirements.'}</p>
          <Link className="btn btn-primary block" href="/h/requirements">Go to My Requirements</Link>
          <Link className="btn btn-outline block" href="/h/discover">Browse workers now</Link>
        </div>
      )}
    </HScreen>
  );
}

export default function Page() { return <Suspense><Post /></Suspense>; }
