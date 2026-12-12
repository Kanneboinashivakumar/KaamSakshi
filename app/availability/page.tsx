'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Hero, IconField, MicPanel, Pill, SERVICE_ICON, Tabs, useVoice } from '@/components/kit';
import { Screen } from '@/components/ui';
import { DAYS, Empty, inrf, mk, Notice, PlacePicker, SERVICE_LABEL, Signals, Skeleton, UNIT, useBusy, useLoad, useMe } from '@/lib/mk';
import { ampm, daysLabel } from '@/lib/schedule';
import { useTx } from '@/lib/tx';
import type { Place } from '@/lib/geo';

const blank = { services: [] as string[], kind: 'temporary' as 'temporary' | 'recurring', date: '', end_date: '', days: [] as number[], start_time: '', end_time: '', locality: null as Place | null, locText: '', radius_km: '5', pay_amount: '', pay_unit: 'month', source: 'form' as 'form' | 'voice' };
type F = typeof blank;
const Q: Record<string, string> = { services: 'Which work can you do?', when: 'Which date or weekdays are you free?', time: 'From what time to what time?', locality: 'Which area can you work in?' };
const today = () => new Date().toISOString().slice(0, 10);
const EXAMPLES = ['“I am free tomorrow 9 to 12 for cooking near LB Nagar.”', '“Monday to Friday, 8 to 11 in the morning, cleaning work.”', '“Only this week, cleaning work.”'];

export default function Availability() {
  const me = useMe('worker');
  const tx = useTx();
  const list = useLoad(() => mk<{ availability: any[] }>('availability'), []);
  const prof = useLoad(() => mk<{ profile: any }>('me'), []);
  const [tab, setTab] = useState<'create' | 'mine'>('create');
  const [f, setF] = useState<F>(blank);
  const [review, setReview] = useState(false);
  const [heard, setHeard] = useState('');
  const [done, setDone] = useState(false);
  const { busy, error, run } = useBusy();
  const set = <K extends keyof F>(k: K, v: F[K]) => setF((o) => ({ ...o, [k]: v }));
  const fromText = (text: string) => run(async () => {
    const { draft: d } = await mk<{ draft: any }>('extract/availability', 'POST', { text });
    setHeard(text);
    setF((o) => ({ ...o, services: d.services?.length ? d.services : o.services, kind: d.kind ?? o.kind, date: d.date ?? o.date, end_date: d.end_date ?? o.end_date, days: d.days?.length ? d.days : o.days, start_time: d.start_time ?? o.start_time, end_time: d.end_time ?? o.end_time, locText: d.locality_text ?? o.locText, pay_amount: d.pay_amount ? String(d.pay_amount) : o.pay_amount, pay_unit: d.pay_unit ?? o.pay_unit, source: 'voice' }));
    setReview(true);
  });
  const voice = useVoice((text) => void fromText(text));
  // Sentence handed over from the main mic ("I'm free tomorrow 9 to 12…"): fill the form and show the review.
  const handed = useRef(false);
  useEffect(() => {
    const say = new URLSearchParams(window.location.search).get('say');
    if (me && say && !handed.current) { handed.current = true; window.history.replaceState(null, '', '/availability'); void fromText(say); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);
  if (!me) return null;

  const miss: string[] = [];
  if (!f.services.length) miss.push('services');
  if ((f.kind === 'temporary' && !f.date) || (f.kind === 'recurring' && !f.days.length)) miss.push('when');
  if (!f.start_time || !f.end_time || f.start_time >= f.end_time) miss.push('time');
  if (!f.locality) miss.push('locality');
  const save = () => run(async () => { await mk('availability', 'POST', { ...f, end_date: f.end_date || f.date, pay_amount: f.pay_amount ? Number(f.pay_amount) : null, radius_km: Number(f.radius_km) }); setDone(true); setReview(false); setF(blank); list.reload(); });
  const setStatus = (id: string, status: string) => run(async () => { await mk('availability/' + id, 'PATCH', { status }); list.reload(); });
  const consent = (k: string, v: boolean) => run(async () => { await mk('me', 'PATCH', { profile: { consent: { [k]: v } } }); prof.reload(); });
  const p = prof.data?.profile;
  const mine = list.data?.availability ?? [];

  const fields = (
    <div className="k-fields two">
      <IconField icon={SERVICE_ICON[f.services[0]] ?? 'briefcase'} label={tx('Type of work')} required wide group><span className="k-seg">{Object.keys(SERVICE_LABEL).map((k) => <button type="button" key={k} aria-pressed={f.services.includes(k)} onClick={() => set('services', f.services.includes(k) ? f.services.filter((z) => z !== k) : [...f.services, k])}>{tx(SERVICE_LABEL[k])}</button>)}</span></IconField>
      <IconField icon="calendar" label={tx('Availability type')} required wide group><span className="k-seg"><button type="button" aria-pressed={f.kind === 'temporary'} onClick={() => set('kind', 'temporary')}>{tx('One-time (temporary)')}</button><button type="button" aria-pressed={f.kind === 'recurring'} onClick={() => set('kind', 'recurring')}>{tx('Repeats weekly')}</button></span></IconField>
      {f.kind === 'temporary' ? (
        <IconField icon="calendar" label={tx('Date')} required><span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="date" aria-label="From" min={today()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value, end_date: f.end_date && f.end_date >= e.target.value ? f.end_date : e.target.value })} /> – <input type="date" aria-label="Until" min={f.date || today()} value={f.end_date || f.date} onChange={(e) => set('end_date', e.target.value)} /></span></IconField>
      ) : (
        <IconField icon="calendar" label="Days" required group><span className="k-seg">{DAYS.map((d, i) => <button type="button" key={d} aria-pressed={f.days.includes(i)} onClick={() => set('days', f.days.includes(i) ? f.days.filter((z) => z !== i) : [...f.days, i].sort())}>{d}</button>)}</span></IconField>
      )}
      <IconField icon="clock" label={tx('Time')} required><span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="time" aria-label="From" value={f.start_time} onChange={(e) => set('start_time', e.target.value)} /> – <input type="time" aria-label="To" value={f.end_time} onChange={(e) => set('end_time', e.target.value)} /></span></IconField>
      <div className="k-field"><span className="k-field-ic"><Icon name="pin" size={20} /></span><div className="k-field-body"><PlacePicker value={f.locality} onChange={(pl) => set('locality', pl)} initialText={f.locText} label={tx('Area') + ' *'} /><label className="k-small muted">Within <select value={f.radius_km} onChange={(e) => set('radius_km', e.target.value)} style={{ width: 'auto', minHeight: 32 }}>{[2, 3, 5, 10, 15].map((k) => <option key={k} value={k}>{k} km</option>)}</select></label></div></div>
      <IconField icon="rupee" label={tx('Expected pay (optional)')}><span style={{ display: 'flex', gap: 6 }}><input inputMode="numeric" aria-label="Amount" placeholder="₹" value={f.pay_amount} onChange={(e) => set('pay_amount', e.target.value.replace(/\D/g, ''))} /><select aria-label="Per" value={f.pay_unit} onChange={(e) => set('pay_unit', e.target.value)} style={{ maxWidth: 110 }}><option value="month">{tx('/month')}</option><option value="day">{tx('/day')}</option><option value="hour">{tx('/hour')}</option><option value="visit">{tx('/visit')}</option></select></span></IconField>
    </div>
  );

  return (
    <Screen back="/home">
      <Hero title={tx('My availability')} sub={tx('Tell households when you are free.')} icon="calendar" />
      <Tabs label="Availability" value={tab} onChange={(v) => { setTab(v); setDone(false); }} items={[{ id: 'create', label: tx('Create availability'), icon: 'plus' }, { id: 'mine', label: tx('My availabilities'), icon: 'listbullet', count: mine.filter((a) => ['published', 'paused'].includes(a.status)).length }]} />
      {error && <Notice kind="error">{error}</Notice>}

      {tab === 'create' && done && (
        <div className="k-success">
          <span className="k-seal"><Icon name="check" size={46} stroke={3} /></span>
          <h1>Availability published</h1>
          <p className="muted">Households nearby can now see when you are free. You can pause or withdraw it anytime.</p>
          <button className="btn btn-primary block" onClick={() => setTab('mine')}>{tx('My availabilities')}</button>
          <button className="btn btn-outline block" onClick={() => setDone(false)}>Add another</button>
        </div>
      )}

      {tab === 'create' && !done && !review && (
        <>
          <MicPanel voice={voice} prompt={tx('Speak your availability')} example={`e.g. ${EXAMPLES[0]}`} />
          <div className="k-section tint">
            <strong className="row" style={{ gap: 6 }}><Icon name="sparkle" size={18} /> {tx('You can say:')}</strong>
            {EXAMPLES.map((e) => <p key={e} className="row k-small mt-sm" style={{ gap: 8 }}><Icon name="mic" size={16} /> {e}</p>)}
          </div>
          <div className="k-or">{tx('or')}</div>
          <h2 className="row" style={{ gap: 8, fontSize: '1.1em' }}><Icon name="pen" /> {tx('Fill in details')}</h2>
          <div className="mt-sm">{fields}</div>
          <button className="btn btn-primary block mt" disabled={miss.length > 0} onClick={() => setReview(true)}><Icon name="check" size={18} /> {tx('Review your availability')}</button>
          {miss.length > 0 && <p className="muted k-small mt-sm" role="status">Still needed: {Q[miss[0]]}</p>}
        </>
      )}

      {tab === 'create' && !done && review && (
        <form onSubmit={(e) => { e.preventDefault(); if (!miss.length) void save(); }}>
          <h2>{tx('Review your availability')}</h2>
          <p className="muted">Check the details and change anything that’s wrong.</p>
          {heard && <div className="k-bubble me mt-sm"><Icon name="mic" size={14} /> “{heard}”</div>}
          {miss.length > 0 && <div className="k-note warn mt"><Icon name="info" size={18} /><strong>{Q[miss[0]]}</strong></div>}
          <div className="mt">{fields}</div>
          {f.kind === 'temporary' && f.date && <div className="k-note mt"><Icon name="info" size={18} /><span>This availability ends automatically after {new Date((f.end_date || f.date) + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.</span></div>}
          <div className="k-cta-row"><button type="button" className="btn btn-outline" onClick={() => setReview(false)}>{tx('Back')}</button><button className="btn btn-primary" disabled={busy || miss.length > 0}><Icon name="megaphone" size={18} /> {tx('Publish availability')}</button></div>
        </form>
      )}

      {tab === 'mine' && (
        <>
          {list.loading ? <Skeleton n={2} /> : list.error ? <Empty title={list.error} action={<button className="btn btn-soft" onClick={list.reload}>{tx('Retry')}</button>} /> : !mine.length ? <Empty title="No availability yet" sub="Add one so households can find you." action={<button className="btn btn-primary" onClick={() => setTab('create')}>{tx('Create availability')}</button>} /> : mine.map((a) => (
            <article key={a.id} className="k-section">
              <div className="row between"><strong className="row" style={{ gap: 8 }}><Icon name={SERVICE_ICON[a.services[0]] ?? 'grid'} size={22} /> {a.services.map((s: string) => tx(SERVICE_LABEL[s])).join(', ')}</strong><Pill tone={a.status === 'published' ? 'green' : a.status === 'paused' ? 'amber' : 'grey'}>{a.status}</Pill></div>
              <div className="k-person-meta mt-sm">
                <span><Icon name="calendar" size={14} /> {a.kind === 'recurring' ? daysLabel(a.days) : `${a.date}${a.end_date && a.end_date !== a.date ? ' → ' + a.end_date : ''}`}</span>
                <span><Icon name="clock" size={14} /> {ampm(a.start_time)} – {ampm(a.end_time)}</span>
                <span><Icon name="pin" size={14} /> {a.locality?.name}{a.radius_km ? ` (${a.radius_km} km)` : ''}</span>
                {a.pay_amount && <span><Icon name="rupee" size={14} /> {inrf(a.pay_amount)} {UNIT[a.pay_unit ?? 'month']}</span>}
              </div>
              {a.kind === 'temporary' && a.status === 'published' && <p className="muted k-small mt-sm">Ends automatically after the last date.</p>}
              <div className="chips mt">
                {a.status === 'published' && <button className="btn btn-soft btn-sm" disabled={busy} onClick={() => setStatus(a.id, 'paused')}><Icon name="pause" size={14} /> Pause</button>}
                {a.status === 'paused' && <button className="btn btn-soft btn-sm" disabled={busy} onClick={() => setStatus(a.id, 'published')}><Icon name="play" size={14} /> Resume</button>}
                {['published', 'paused'].includes(a.status) && <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => setStatus(a.id, 'withdrawn')}>{a.kind === 'recurring' ? 'End' : 'Withdraw'}</button>}
              </div>
            </article>
          ))}
          <h2 className="mt" style={{ fontSize: '1.1em' }}>What households can see</h2>
          {p ? (
            <div className="k-section" style={{ marginTop: 8 }}>
              <p className="muted k-small">Only your first name, area, skills and what you allow below. Your phone number and address are never shown.</p>
              {([['discoverable', 'Show me in worker search'], ['show_experience', 'Show my experience'], ['show_languages', 'Show languages I speak'], ['show_pay', 'Show my expected pay']] as const).map(([k, l]) => (
                <label key={k} className="row between" style={{ minHeight: 48, borderTop: '1px solid var(--line)' }}><span>{l}</span><input type="checkbox" checked={!!p.consent?.[k]} disabled={busy} onChange={(e) => consent(k, e.target.checked)} style={{ width: 24, height: 24 }} /></label>
              ))}
              <div className="mt-sm"><Signals v={p.verification} /></div>
            </div>
          ) : <Skeleton n={1} />}
        </>
      )}
    </Screen>
  );
}
