'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Avatar, Hero, IconField, MicPanel, Pill, Section, Stars, Stepper, Tabs, useVoice } from '@/components/kit';
import { Sheet } from '@/components/ui';
import { DAYS, Empty, inrf, mk, Notice, RoleScreen, SERVICE_LABEL, Skeleton, UNIT, useBusy, useLoad, useMe } from '@/lib/mk';
import { checkAction, diffTerms, type Terms } from '@/lib/market';
import { directionsUrl } from '@/lib/geo';
import { speak, stopSpeaking, useStore } from '@/lib/store';
import { ampm, daysLabel } from '@/lib/schedule';

const blank = { duties: [] as string[], days: [] as number[], start_time: '', end_time: '', frequency: 'recurring', start_date: '', pay_amount: '', pay_unit: 'month', trial_days: '', notes: '' };
type TermsForm = typeof blank;
const cadence = (u: string) => (u === 'month' ? 'monthly' : u === 'day' ? 'daily' : u === 'visit' ? 'per_visit' : 'weekly');
const FIELD: Record<string, string> = { duties: 'duties', days: 'days', start_time: 'start time', end_time: 'end time', frequency: 'frequency', start_date: 'start date', pay_amount: 'pay', pay_unit: 'pay unit', pay_cadence: 'payment cadence', trial_days: 'trial', notes: 'notes' };
const ASPECT: [string, string][] = [['work_quality', 'Work quality'], ['punctuality', 'Punctuality'], ['communication', 'Communication'], ['reliability', 'Reliability'], ['behaviour', 'Behaviour']];

function stepOf(c: any, latest: any) {
  if (['invited', 'interested'].includes(c.status)) return 0;
  if (['confirmed', 'active', 'completed'].includes(c.status) && c.confirmed_version) return 4;
  if (c.status === 'agreement_pending') return 3;
  return latest ? 2 : 1;
}
function TermsSummary({ t, location }: { t: Terms; location?: string | null }) {
  return (
    <dl className="k-kv">
      <dt><Icon name="briefcase" size={18} /> Service</dt><dd>{t.duties.map((d) => SERVICE_LABEL[d] ?? d).join(', ')}</dd>
      <dt><Icon name="calendar" size={18} /> Frequency</dt><dd>{t.frequency === 'recurring' ? `${daysLabel(t.days)} (${t.days.length} days/week)` : t.frequency.replace('_', ' ')}</dd>
      <dt><Icon name="clock" size={18} /> Timings</dt><dd>{ampm(t.start_time)} – {ampm(t.end_time)}</dd>
      <dt><Icon name="rupee" size={18} /> Pay</dt><dd><strong>{inrf(t.pay_amount)} {UNIT[t.pay_unit]}</strong> · paid {t.pay_cadence.replace('_', ' ')}</dd>
      <dt><Icon name="calendar" size={18} /> Start date</dt><dd>{new Date(t.start_date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</dd>
      {t.trial_days ? <><dt><Icon name="hourglass" size={18} /> Trial</dt><dd>{t.trial_days} days</dd></> : null}
      {location && <><dt><Icon name="pin" size={18} /> Location</dt><dd>{location}</dd></>}
      {t.notes && <><dt><Icon name="file" size={18} /> Notes</dt><dd>{t.notes}</dd></>}
    </dl>
  );
}

export default function Deal() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const d = useLoad(() => mk<any>('connections/' + id), [id]);
  const reviews = useLoad(() => mk<any>('reviews'), [id]);
  const { busy, error, run, setError } = useBusy();
  const [doing, setDoing] = useState('');
  const { lang } = useStore();
  const [speaking, setSpeaking] = useState<string | null>(null);
  // 🔊 Read a message aloud in THIS phone's language: translate (cached per message & language), show it, then speak it.
  const [heard, setHeard] = useState<Record<string, string>>({});
  const say = async (id: string, text: string) => {
    if (speaking === id) { stopSpeaking(); setSpeaking(null); return; }
    setSpeaking(id);
    const key = id + ':' + lang;
    let out = heard[key];
    if (!out) {
      out = await mk<{ text: string }>('translate', 'POST', { text, lang }).then((r) => r.text).catch(() => text);
      setHeard((h) => ({ ...h, [key]: out! }));
    }
    await speak(out, lang);
    setTimeout(() => setSpeaking((s) => (s === id ? null : s)), Math.min(20000, 2000 + out.length * 80));
  };
  const [tab, setTab] = useState<'chat' | 'terms' | 'agreement' | 'payments' | 'review'>('chat');
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState<TermsForm | null>(null);
  const [agree1, setAgree1] = useState(false);
  const [agree2, setAgree2] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [pay, setPay] = useState({ amount: '', paid_on: new Date().toISOString().slice(0, 10) });
  const [rv, setRv] = useState({ rating: 0, text: '', aspects: {} as Record<string, number> });
  const [report, setReport] = useState(false);
  const [reason, setReason] = useState('');
  const [block, setBlock] = useState(false);
  const chatVoice = useVoice((t) => setMsg(t));
  const termsVoice = useVoice((t) => void fromVoice(t));
  // When the OTHER person gives the final confirmation while this screen is open, celebrate here too.
  const prevStatus = useRef<string | null>(null);
  const liveStatus = d.data?.connection?.status as string | undefined;
  useEffect(() => {
    if (!liveStatus) return;
    if (prevStatus.current && ['accepted', 'negotiating', 'agreement_pending'].includes(prevStatus.current) && ['confirmed', 'active'].includes(liveStatus)) setCelebrate(true);
    prevStatus.current = liveStatus;
  }, [liveStatus]);
  useEffect(() => { const h = window.location.hash.slice(1); if (['chat', 'terms', 'agreement', 'payments', 'review'].includes(h)) setTab(h as typeof tab); }, []);

  if (!me) return null;
  const x = d.data;
  const c = x?.connection;
  const latest = x?.versions.at(-1);
  const prev = x?.versions.at(-2);
  const confirmedV = x?.versions.find((v: any) => v.version === c?.confirmed_version);
  const changed = latest && prev ? diffTerms(prev.terms, latest.terms) : [];
  const iConfirmed = latest && (me.role === 'worker' ? latest.worker_confirmed_at : latest.household_confirmed_at);
  const theyConfirmed = latest && (me.role === 'worker' ? latest.household_confirmed_at : latest.worker_confirmed_at);
  const live = c && ['confirmed', 'active'].includes(c.status);
  const other = x ? (me.role === 'worker' ? x.household : x.worker) : null;
  const can = (a: Parameters<typeof checkAction>[2]) => !!c && !checkAction(c, me.role, a, { version: c.current_version, v: latest });
  // Only end-of-arrangement actions require this screen to be fully up to date (rev). Confirm/propose/message are still
  // validated on the server (exact latest version, allowed state, once per person), so a message from the other phone
  // a second earlier no longer makes them fail.
  const STRICT = ['complete', 'cancel'];
  const act = (action: string, extra: Record<string, unknown> = {}) => { setDoing(action); return run(async () => {
    const r = await mk<{ connection: any }>(`connections/${id}/action`, 'POST', { action, ...(STRICT.includes(action) ? { rev: c.rev } : {}), ...extra });
    // Show the server's answer immediately, then refetch the full picture.
    d.setData((cur: any) => cur && {
      ...cur, connection: r.connection,
      versions: action === 'confirm' ? cur.versions.map((v: any) => (v.version === extra.version ? { ...v, [me.role === 'worker' ? 'worker_confirmed_at' : 'household_confirmed_at']: new Date().toISOString() } : v)) : cur.versions,
      messages: action === 'message' ? [...cur.messages, { id: 'tmp-' + Date.now(), sender_role: me.role, text: extra.text, via: extra.via, created_at: new Date().toISOString() }] : cur.messages,
    });
    if (action === 'confirm' && ['confirmed', 'active'].includes(r.connection.status)) setCelebrate(true);
    d.reload();
  }).finally(() => setDoing('')); };
  const sf = <K extends keyof TermsForm>(k: K, v: TermsForm[K]) => setForm((o) => ({ ...(o ?? blank), [k]: v }));
  const baseForm = (): TermsForm => latest ? { ...blank, ...latest.terms, pay_amount: String(latest.terms.pay_amount), trial_days: latest.terms.trial_days ? String(latest.terms.trial_days) : '' }
    : { ...blank, duties: x?.requirement ? [x.requirement.service] : [], days: x?.requirement?.days ?? [], start_time: x?.requirement?.start_time ?? '', end_time: x?.requirement?.end_time ?? '', start_date: x?.requirement?.start_date ?? '', frequency: x?.requirement?.frequency ?? 'recurring', pay_amount: x?.requirement?.budget_max ? String(x.requirement.budget_max) : '', pay_unit: x?.requirement?.pay_unit ?? 'month' };
  async function fromVoice(text: string) {
    await run(async () => {
      const { draft: t } = await mk<{ draft: any }>('extract/terms', 'POST', { text });
      setForm((o) => ({ ...(o ?? baseForm()), ...(t.duties?.length ? { duties: t.duties } : {}), ...(t.days?.length ? { days: t.days } : {}), ...(t.start_time ? { start_time: t.start_time } : {}), ...(t.end_time ? { end_time: t.end_time } : {}), ...(t.start_date ? { start_date: t.start_date } : {}), ...(t.pay_amount ? { pay_amount: String(t.pay_amount) } : {}), ...(t.pay_unit ? { pay_unit: t.pay_unit } : {}), ...(t.trial_days ? { trial_days: String(t.trial_days) } : {}) }));
    });
  }
  const propose = () => run(async () => {
    setDoing('propose');
    await mk(`connections/${id}/action`, 'POST', { action: 'propose', terms: { ...form, pay_amount: Number(form!.pay_amount), trial_days: form!.trial_days ? Number(form!.trial_days) : null, pay_cadence: cadence(form!.pay_unit) } });
    setForm(null); setAgree1(false); setAgree2(false); setTab('agreement'); d.reload();
  }).finally(() => setDoing(''));
  const myReview = reviews.data?.written?.find((r: any) => r.connection_id === id);
  const aboutMe = reviews.data?.received?.find((r: any) => r.connection_id === id);
  const back = me.role === 'household' ? '/h/bookings' : '/deals';

  if (celebrate && x) return (
    <RoleScreen role={me.role} me={me} back={back}>
      <div className="k-success">
        <span className="k-seal"><Icon name="handshake" size={46} /></span>
        <h1>Arrangement confirmed!</h1>
        <p className="muted">You and {other?.name} have both confirmed version {c.confirmed_version}.</p>
        {confirmedV && <div className="k-section" style={{ width: '100%', textAlign: 'left' }}><h2 className="mb">Final agreement</h2><TermsSummary t={confirmedV.terms} /></div>}
        <div className="k-note" style={{ textAlign: 'left' }}><Icon name="calendar" size={20} /><span>The arrangement becomes active on the start date. Visits, payments and records are managed from {me.role === 'household' ? 'Bookings' : 'your arrangements'}.</span></div>
        <button className="btn btn-primary block" onClick={() => setCelebrate(false)}>View arrangement</button>
        <Link className="btn btn-outline block" href={back}>{me.role === 'household' ? 'Go to my bookings' : 'Go to my arrangements'}</Link>
      </div>
    </RoleScreen>
  );

  return (
    <RoleScreen role={me.role} me={me} back={back}>
      {d.loading ? <Skeleton /> : d.error ? <Empty title={d.error} action={<button className="btn btn-soft" onClick={d.reload}>Retry</button>} /> : (
        <>
          <Hero title={live ? 'Arrangement details' : c.status === 'agreement_pending' ? 'Confirm Arrangement' : c.status === 'completed' ? 'Completed arrangement' : 'Invitation & Negotiation'} sub={live ? 'Confirmed and active terms, payments and records.' : 'Discuss the work, agree on terms and confirm — both of you, separately.'} icon={live ? 'calendar' : 'handshake'} />
          <div className="k-section" style={{ marginTop: 0, padding: '10px 4px 2px' }}><Stepper steps={['Invite', 'Discuss', 'Agree', 'Confirm']} current={stepOf(c, latest)} /></div>
          {(() => {
            // "What happens next" — one clear action for this person at each stage of the negotiation.
            const go = (t: typeof tab, openForm = false) => { setTab(t); history.replaceState(null, '', '#' + t); if (openForm) setForm(baseForm()); setTimeout(() => document.getElementById(t)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
            let text = '', btn: [string, () => void] | null = null;
            if (['accepted', 'negotiating'].includes(c.status) && !latest) { text = `Discussed the work? Next, propose the exact terms — days, time, pay and start date. ${other?.name} will then review and confirm.`; btn = ['Propose terms', () => go('terms', true)]; }
            else if (latest && c.confirmed_version !== latest.version && !iConfirmed) { text = latest.proposed_by === me.role ? `You proposed version ${latest.version}. If it’s right, confirm it — ${other?.name} must confirm too.` : `${other?.name} proposed terms (version ${latest.version}). Review them, then confirm or send a counter offer.`; btn = ['Review & confirm', () => go('agreement')]; }
            else if (latest && c.confirmed_version !== latest.version && iConfirmed) text = `You confirmed version ${latest.version}. Waiting for ${other?.name} to confirm — this screen updates by itself.`;
            else if (['invited', 'interested'].includes(c.status)) text = c.initiated_by === me.role ? `Waiting for ${other?.name} to accept your ${c.initiated_by === 'household' ? 'invitation' : 'interest'}.` : '';
            if (!text) return null;
            return (
              <div className="k-note mt" role="status" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <Icon name="arrow" size={18} />
                <span style={{ flex: '1 1 220px' }}><strong>Next step: </strong>{text}</span>
                {btn && <button className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }} onClick={btn[1]}>{btn[0]}</button>}
              </div>
            );
          })()}

          <section className="k-person mt">
            <Avatar name={other?.name ?? '—'} size={62} tone={me.role === 'worker' ? 'warm' : 'sage'} />
            <div className="k-person-main">
              <span className="k-person-name">{other?.name}{other?.phone_verified && <Icon name="checkcircle" size={18} />}</span>
              <span className="k-person-meta"><span><Icon name="pin" size={14} /> {other?.area ?? 'Area not shared'}</span></span>
              {x.requirement && <span className="k-person-meta"><Pill>For: {SERVICE_LABEL[x.requirement.service]}</Pill><span><Icon name="rupee" size={14} /> {inrf(x.requirement.budget_min)}{x.requirement.budget_max && x.requirement.budget_max !== x.requirement.budget_min ? ` – ${inrf(x.requirement.budget_max)}` : ''} {UNIT[x.requirement.pay_unit ?? 'month']}</span></span>}
              <span className="muted k-small">Phone numbers are never shared through KaamSakshi.</span>
            </div>
            <div className="k-person-side"><Pill tone={live ? 'green' : ['declined', 'withdrawn', 'expired', 'cancelled'].includes(c.status) ? 'grey' : 'amber'}>{c.status.replace('_', ' ')}</Pill></div>
          </section>

          {error && <div className="live-toast" role="alert" style={{ top: 'auto', bottom: 'calc(var(--nav-h) + var(--safe-b) + 16px)', borderColor: '#f2c9bb' }}><span className="ic warm"><Icon name="info" size={20} /></span><span className="grow">{error}</span><button className="btn btn-soft btn-sm" onClick={() => { setError(''); d.reload(); }}>Refresh</button></div>}

          {(c.status === 'invited' || c.status === 'interested') && (
            <div className="k-section tint">
              {c.initiated_by === me.role ? (
                <><p>Waiting for {other?.name} to respond. Invitations expire after 7 days.</p><button className="btn btn-outline btn-sm mt-sm" disabled={busy} onClick={() => act('withdraw')}>Withdraw</button></>
              ) : (
                <><p><strong>{other?.name}</strong> {c.initiated_by === 'household' ? 'invited you to discuss work' : 'is interested in your requirement'}. Accepting only opens the discussion — declining has no penalty.</p>
                  <div className="btn-row mt"><button className="btn btn-primary" disabled={busy} onClick={() => act('accept')}><Icon name="check" size={18} /> Accept to discuss</button><button className="btn btn-outline" disabled={busy} onClick={() => act('decline')}>Decline</button></div></>
              )}
            </div>
          )}

          <div className="mt">
            <Tabs label="Arrangement sections" value={tab} onChange={(v) => { setTab(v); history.replaceState(null, '', '#' + v); }} items={[
              { id: 'chat', label: 'Chat', icon: 'chat' }, { id: 'terms', label: 'Terms', icon: 'file' }, { id: 'agreement', label: 'Agreement', icon: 'checkcircle' },
              ...(live || c.status === 'completed' ? [{ id: 'payments' as const, label: 'Payments', icon: 'rupee' as const }] : []),
              ...(c.status === 'completed' ? [{ id: 'review' as const, label: 'Review', icon: 'star' as const }] : []),
            ]} />
          </div>

          {tab === 'chat' && (
            <section aria-label="Messages" id="chat">
              {x.requirement && <div className="k-note"><Icon name="briefcase" size={18} /><span><strong>{SERVICE_LABEL[x.requirement.service]} requirement</strong> · {x.requirement.locality?.name}. {x.requirement.notes}</span></div>}
              <div className="k-msgs mt">
                {!x.messages.length && <p className="muted" style={{ textAlign: 'center' }}>No messages yet.</p>}
                {x.messages.map((m: any) => (
                  <div key={m.id} className="row" style={{ alignItems: 'flex-end', gap: 8, flexDirection: m.sender_role === me.role ? 'row-reverse' : 'row' }}>
                    {m.sender_role !== me.role && <Avatar name={other?.name ?? ''} size={34} />}
                    <div className={`k-bubble ${m.sender_role === me.role ? 'me' : 'them'}`}>{m.text}{m.via === 'voice' && <span className="muted k-small"> (spoken)</span>}{heard[m.id + ':' + lang] && heard[m.id + ':' + lang] !== m.text && <span className="k-heard" lang={lang}>🔊 {heard[m.id + ':' + lang]}</span>}<small><button type="button" className="k-say" aria-label={speaking === m.id ? 'Stop reading' : 'Read this message aloud'} aria-pressed={speaking === m.id} onClick={() => say(m.id, m.text)}><Icon name={speaking === m.id ? 'stop' : 'volume'} size={14} /></button>{new Date(m.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{m.sender_role === me.role && (String(m.id).startsWith('tmp-') ? ' · sending…' : ' ✓')}</small></div>
                  </div>
                ))}
                {latest && (
                  <div className="k-section tint" style={{ marginTop: 4 }}>
                    <div className="row between"><strong className="row" style={{ gap: 6 }}><Icon name="file" size={18} /> Proposed terms (v{latest.version})</strong><button className="k-link" onClick={() => setTab('agreement')}>View & respond <Icon name="arrow" size={14} /></button></div>
                    <p className="k-small mt-sm">{latest.terms.duties.map((d: string) => SERVICE_LABEL[d] ?? d).join(', ')} · {latest.terms.frequency === 'recurring' ? daysLabel(latest.terms.days) : latest.terms.frequency} · {ampm(latest.terms.start_time)}–{ampm(latest.terms.end_time)} · <strong>{inrf(latest.terms.pay_amount)} {UNIT[latest.terms.pay_unit]}</strong></p>
                  </div>
                )}
              </div>
              {can('message') ? (
                <>
                  {chatVoice.state !== 'idle' && <div className="mt"><MicPanel compact voice={chatVoice} prompt="Speak your message" /></div>}
                  <form className="k-composer" onSubmit={(e) => { e.preventDefault(); const t = msg.trim(); if (!t) return; setMsg(''); void act('message', { text: t, via: chatVoice.live ? 'voice' : 'text' }); }}>
                    <input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Type a message…" aria-label="Message" maxLength={1000} />
                    <button type="button" className="icon-btn" style={{ background: 'var(--sage-100)', color: 'var(--forest)' }} onClick={chatVoice.toggle} aria-label="Speak a message"><Icon name="mic" /></button>
                    <button className="btn btn-primary btn-sm" disabled={busy || !msg.trim()} aria-label="Send"><Icon name="send" size={18} /></button>
                  </form>
                  <p className="muted k-small mt-sm">Spoken messages are turned into text — check it before sending.</p>
                </>
              ) : <p className="muted k-small mt">{['invited', 'interested'].includes(c.status) ? 'Chat opens once the invitation is accepted.' : 'This conversation is closed.'}</p>}
            </section>
          )}

          {tab === 'terms' && (
            <section id="terms">
              {x.requirement && (
                <Section title="Requirement" icon="clipboard">
                  <dl className="k-kv">
                    <dt>Service</dt><dd>{x.requirement.duties.map((u: string) => SERVICE_LABEL[u] ?? u).join(', ')}</dd>
                    <dt>Schedule</dt><dd>{x.requirement.frequency === 'recurring' ? daysLabel(x.requirement.days) : x.requirement.frequency.replace('_', ' ')}{x.requirement.start_time && ` · ${ampm(x.requirement.start_time)} – ${ampm(x.requirement.end_time)}`}</dd>
                    <dt>Budget</dt><dd>{inrf(x.requirement.budget_min)}{x.requirement.budget_max && x.requirement.budget_max !== x.requirement.budget_min ? ` – ${inrf(x.requirement.budget_max)}` : ''} {UNIT[x.requirement.pay_unit ?? 'month']}</dd>
                    {x.requirement.notes && <><dt>Notes</dt><dd>{x.requirement.notes}</dd></>}
                  </dl>
                </Section>
              )}
              {latest && <Section title={`Current proposal — version ${latest.version}`} icon="file"><TermsSummary t={latest.terms} />{changed.length > 0 && <div className="k-note warn mt"><Icon name="info" size={18} /><span>Changed from version {prev.version}: <strong>{changed.map((k) => FIELD[k] ?? k).join(', ')}</strong>.</span></div>}<p className="muted k-small mt-sm">Proposed by {latest.proposed_by === me.role ? 'you' : other?.name}.</p></Section>}
              {can('propose') && (!form ? (
                <button className="btn btn-primary block mt" onClick={() => setForm(baseForm())}><Icon name="pen" size={18} /> {latest ? (live ? 'Propose a change' : 'Send counter offer') : 'Propose terms'}</button>
              ) : (
                <form className="k-section" onSubmit={(e) => { e.preventDefault(); void propose(); }}>
                  <h2>{latest ? 'Your counter offer' : 'Propose terms'}</h2>
                  <div className="mt-sm"><MicPanel compact voice={termsVoice} prompt="Say the terms" example="“Monday to Friday 12 to 3, ₹9000 per month from 15th”" /></div>
                  <p className="muted k-small mt-sm">AI only fills this form. It never accepts or confirms anything for you.</p>
                  <div className="k-fields mt">
                    <IconField icon="briefcase" label="Duties" required group><span className="k-seg">{Object.entries(SERVICE_LABEL).map(([k, l]) => <button type="button" key={k} aria-pressed={form.duties.includes(k)} onClick={() => sf('duties', form.duties.includes(k) ? form.duties.filter((z) => z !== k) : [...form.duties, k])}>{l}</button>)}</span></IconField>
                    <IconField icon="repeat" label="How often" required group><span className="k-seg">{[['recurring', 'Regular'], ['temporary', 'Temporary'], ['one_time', 'One-time']].map(([k, l]) => <button type="button" key={k} aria-pressed={form.frequency === k} onClick={() => sf('frequency', k)}>{l}</button>)}</span></IconField>
                    <IconField icon="calendar" label="Work days" group><span className="k-seg">{DAYS.map((dn, i) => <button type="button" key={dn} aria-pressed={form.days.includes(i)} onClick={() => sf('days', form.days.includes(i) ? form.days.filter((z) => z !== i) : [...form.days, i].sort())}>{dn}</button>)}</span></IconField>
                    <IconField icon="clock" label="Timing" required><span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="time" aria-label="Start" value={form.start_time} onChange={(e) => sf('start_time', e.target.value)} /> to <input type="time" aria-label="End" value={form.end_time} onChange={(e) => sf('end_time', e.target.value)} /></span></IconField>
                    <IconField icon="calendar" label="Start date" required><input type="date" value={form.start_date} onChange={(e) => sf('start_date', e.target.value)} /></IconField>
                    <IconField icon="rupee" label="Compensation" required><span style={{ display: 'flex', gap: 6 }}><input inputMode="numeric" aria-label="Amount ₹" placeholder="₹" value={form.pay_amount} onChange={(e) => sf('pay_amount', e.target.value.replace(/\D/g, ''))} /><select aria-label="Per" value={form.pay_unit} onChange={(e) => sf('pay_unit', e.target.value)} style={{ maxWidth: 120 }}><option value="month">/month</option><option value="day">/day</option><option value="hour">/hour</option><option value="visit">/visit</option></select></span></IconField>
                    <IconField icon="hourglass" label="Trial days (optional)"><input inputMode="numeric" value={form.trial_days} onChange={(e) => sf('trial_days', e.target.value.replace(/\D/g, ''))} /></IconField>
                    <IconField icon="file" label="Notes / key terms"><textarea value={form.notes} maxLength={500} onChange={(e) => sf('notes', e.target.value)} placeholder="e.g. 1 day leave per week, inform a day in advance for changes" /></IconField>
                  </div>
                  <div className="k-cta-row"><button type="button" className="btn btn-outline" onClick={() => setForm(null)}>Cancel</button><button className="btn btn-primary" disabled={busy}><Icon name="send" size={18} /> {doing === 'propose' ? 'Sending…' : 'Send proposal'}</button></div>
                  <p className="muted k-small mt-sm">Any change creates a new version that both of you must confirm again. Earlier versions are kept.</p>
                </form>
              ))}
              {x.versions.length > 0 && (
                <Section title="Negotiation history" icon="clock">
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>{[...x.versions].reverse().map((v: any) => (
                    <li key={v.version} style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
                      <strong>v{v.version}</strong> · {v.proposed_by === me.role ? 'You' : other?.name} proposed {inrf(v.terms.pay_amount)} {UNIT[v.terms.pay_unit]} · {v.terms.frequency === 'recurring' ? daysLabel(v.terms.days) : v.terms.frequency}
                      <br /><small className="muted">{new Date(v.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{v.version === c.confirmed_version && ' · confirmed by both'}</small>
                    </li>
                  ))}</ul>
                </Section>
              )}
            </section>
          )}

          {tab === 'agreement' && (
            <section id="agreement">
              {!latest ? <Empty title="No terms proposed yet" sub="Either of you can propose terms from the Terms tab." action={can('propose') ? <button className="btn btn-primary" onClick={() => { setTab('terms'); setForm(baseForm()); }}>Propose terms</button> : undefined} /> : (
                <>
                  <div className="k-section" style={{ marginTop: 0 }}>
                    <div className="row between"><h2>Arrangement summary</h2><Pill tone={c.confirmed_version === latest.version ? 'green' : 'amber'}>v{latest.version} · {c.confirmed_version === latest.version ? 'Confirmed by both' : 'Not yet confirmed by both'}</Pill></div>
                    <div className="row mt-sm" style={{ gap: 10 }}>
                      <span className="k-person" style={{ flex: 1, padding: 8, boxShadow: 'none' }}><Avatar name={me.name} size={36} /><span className="k-small"><strong>You</strong><br />{iConfirmed ? '✓ Confirmed' : 'Not confirmed'}</span></span>
                      <Icon name="repeat" size={20} />
                      <span className="k-person" style={{ flex: 1, padding: 8, boxShadow: 'none', marginTop: 0 }}><Avatar name={other?.name ?? ''} size={36} tone="warm" /><span className="k-small"><strong>{other?.name}</strong><br />{theyConfirmed ? '✓ Confirmed' : 'Not confirmed'}</span></span>
                    </div>
                    <div className="mt"><TermsSummary t={latest.terms} location={live && x.household.work_location ? x.household.work_location.label : x.requirement?.locality?.name ?? null} /></div>
                    {changed.length > 0 && <div className="k-note warn mt"><Icon name="info" size={18} /><span>Changed from v{prev.version}: <strong>{changed.map((k) => FIELD[k] ?? k).join(', ')}</strong>. Both of you must confirm again.</span></div>}
                    {live && confirmedV && c.confirmed_version !== latest.version && <div className="k-note mt"><Icon name="info" size={18} /><span>Version {c.confirmed_version} stays in force until both confirm version {latest.version}.</span></div>}
                  </div>
                  <div className="k-section">
                    <h2 className="row" style={{ gap: 8 }}><Icon name="file" /> Work arrangement record</h2>
                    <p className="muted k-small mt-sm">A record of terms the two of you agreed in KaamSakshi — clear and fair for both sides. It is not a legal contract or employment verification.</p>
                    {can('confirm') && !iConfirmed ? (
                      <>
                        <label className="row mt" style={{ gap: 10 }}><input type="checkbox" checked={agree1} onChange={(e) => setAgree1(e.target.checked)} style={{ width: 22, height: 22 }} /> I agree to the terms above (version {latest.version}).</label>
                        <label className="row mt-sm" style={{ gap: 10 }}><input type="checkbox" checked={agree2} onChange={(e) => setAgree2(e.target.checked)} style={{ width: 22, height: 22 }} /> I confirm the details are correct.</label>
                        <div className="k-cta-row"><button className="btn btn-outline" onClick={() => { setTab('terms'); setForm(baseForm()); }}><Icon name="pen" size={18} /> Make changes</button><button className="btn btn-primary" disabled={busy || !agree1 || !agree2} onClick={() => act('confirm', { version: latest.version })}><Icon name="checkcircle" size={18} /> {doing === 'confirm' ? 'Confirming…' : 'Confirm'}</button></div>
                        <p className="muted k-small mt-sm">{theyConfirmed ? `${other?.name} already confirmed. Your confirmation completes the arrangement.` : `After you confirm, ${other?.name} must also confirm this exact version.`}</p>
                      </>
                    ) : iConfirmed && c.confirmed_version !== latest.version ? <div className="k-note mt"><Icon name="hourglass" size={18} /><span>You confirmed version {latest.version}. Waiting for {other?.name} to confirm.</span></div>
                      : c.confirmed_version === latest.version ? <div className="k-note mt"><Icon name="checkcircle" size={18} /><span>Both of you confirmed this version.</span></div> : null}
                  </div>
                  {live && x.household.work_location && (
                    <Section title="Work location" icon="pin">
                      <p>{x.household.work_location.label}</p>
                      <p className="muted k-small">Shared because you both confirmed the arrangement.</p>
                      <a className="btn btn-soft btn-sm mt-sm" href={directionsUrl(x.household.work_location)} target="_blank" rel="noopener noreferrer"><Icon name="locate" size={16} /> Open directions</a>
                    </Section>
                  )}
                </>
              )}
            </section>
          )}

          {tab === 'payments' && (
            <section id="payments">
              <div className="k-stats">
                <div className="k-stat tint"><b>{inrf(x.balance.earned)}</b><span>Work value</span></div>
                <div className="k-stat"><b>{inrf(x.balance.received)}</b><span>Received</span></div>
                <div className="k-stat"><b>{inrf(x.balance.pending)}</b><span>Pending</span></div>
              </div>
              <p className="muted k-small mt-sm">Records only — KaamSakshi does not move money. A payment counts in the worker’s ledger once she records or acknowledges it.</p>
              <Section title="Payment records" icon="rupee">
                {!x.payments.length ? <p className="muted">No payments recorded yet.</p> : x.payments.map((p: any) => (
                  <div key={p.id} className="row" style={{ padding: '8px 0', borderTop: '1px solid var(--line)', gap: 10 }}>
                    <Icon name={p.acknowledged_at ? 'checkcircle' : 'hourglass'} size={20} />
                    <span style={{ flex: 1 }}><strong>{inrf(p.amount)}</strong> on {p.paid_on}<br /><small className="muted">Recorded by {p.recorded_by === me.role ? 'you' : other?.name}</small></span>
                    {p.acknowledged_at ? <Pill>Acknowledged</Pill> : p.recorded_by === me.role ? <Pill tone="amber">Awaiting acknowledgement</Pill> : <button className="btn btn-soft btn-sm" disabled={busy} onClick={() => run(async () => { await mk(`connections/${id}/payments/${p.id}/ack`, 'POST', {}); d.reload(); })}>Acknowledge</button>}
                  </div>
                ))}
                {live && (
                  <form className="field-row mt" onSubmit={(e) => { e.preventDefault(); void run(async () => { await mk(`connections/${id}/payments`, 'POST', { amount: Number(pay.amount), paid_on: pay.paid_on, idem_key: crypto.randomUUID() }); setPay({ ...pay, amount: '' }); d.reload(); }); }}>
                    <label className="field"><span>Amount ₹</span><input inputMode="numeric" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value.replace(/\D/g, '') })} /></label>
                    <label className="field"><span>Date</span><input type="date" value={pay.paid_on} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setPay({ ...pay, paid_on: e.target.value })} /></label>
                    <button className="btn btn-primary" disabled={busy || !pay.amount} style={{ gridColumn: '1 / -1' }}>{me.role === 'worker' ? 'Record payment received' : 'Record payment made'}</button>
                  </form>
                )}
              </Section>
              {x.work.length > 0 && (
                <Section title="Work records" icon="file">
                  {x.work.slice(0, 20).map((r: any) => (
                    <div key={r.id} className="row" style={{ padding: '6px 0', borderTop: '1px solid var(--line)', gap: 8 }}>
                      <span style={{ flex: 1 }}>{r.date} · {r.hours}h · {inrf(r.expectedPay)}</span>
                      <Pill tone={r.paymentStatus === 'paid' ? 'green' : r.paymentStatus === 'partial' ? 'amber' : 'red'}>{r.paymentStatus}</Pill>
                      {me.role === 'household' && (r.householdAckAt ? <small className="muted">ack ✓</small> : <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(async () => { await mk(`connections/${id}/work/${r.id}/ack`, 'POST', {}); d.reload(); })}>Acknowledge</button>)}
                    </div>
                  ))}
                </Section>
              )}
            </section>
          )}

          {tab === 'review' && (
            <section id="review">
              {myReview ? (
                <Section title="Your review" icon="star"><Stars value={myReview.rating} /> <b>{myReview.rating}.0</b>{myReview.text && <p className="mt-sm">“{myReview.text}”</p>}{myReview.response && <p className="muted mt-sm">↳ {other?.name} replied: “{myReview.response}”</p>}</Section>
              ) : (
                <form className="k-section" style={{ marginTop: 0 }} onSubmit={(e) => { e.preventDefault(); if (rv.rating) void run(async () => { await mk(`connections/${id}/review`, 'POST', rv); reviews.reload(); }); }}>
                  <h2>Leave a review for {other?.name}</h2>
                  <p className="muted k-small">Honest reviews help build trust. Only people who completed an arrangement can review.</p>
                  <fieldset style={{ border: 0, padding: 0, margin: '12px 0' }}><legend className="k-field-label">Overall rating *</legend>
                    <div className="row" style={{ gap: 4 }}>{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={rv.rating === n} onClick={() => setRv({ ...rv, rating: n })} style={{ padding: 4 }}><svg width="34" height="34" viewBox="0 0 24 24"><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" fill={n <= rv.rating ? '#f2b01e' : '#e6dfcf'} /></svg></button>)}<b className="mt-sm">{rv.rating ? `${rv.rating}.0 / 5` : ''}</b></div>
                  </fieldset>
                  {ASPECT.filter(([k]) => me.role === 'household' || ['communication', 'reliability', 'behaviour'].includes(k)).map(([k, l]) => (
                    <div key={k} className="row between" style={{ padding: '4px 0' }}><span>{l}</span><span className="row" style={{ gap: 0 }}>{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} aria-label={`${l} ${n}`} onClick={() => setRv({ ...rv, aspects: { ...rv.aspects, [k]: n } })} style={{ padding: 2 }}><svg width="22" height="22" viewBox="0 0 24 24"><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" fill={n <= (rv.aspects[k] ?? 0) ? '#f2b01e' : '#e6dfcf'} /></svg></button>)}</span></div>
                  ))}
                  <label className="field mt"><span>Your review</span><textarea value={rv.text} maxLength={300} onChange={(e) => setRv({ ...rv, text: e.target.value })} placeholder="What went well? What could be better?" /></label>
                  <button className="btn btn-primary block" disabled={busy || !rv.rating}>Submit review</button>
                </form>
              )}
              {aboutMe && <Section title={`${other?.name}’s review of you`} icon="star"><Stars value={aboutMe.rating} /> <b>{aboutMe.rating}.0</b>{aboutMe.text && <p className="mt-sm">“{aboutMe.text}”</p>}{aboutMe.response ? <p className="muted mt-sm">↳ You replied: “{aboutMe.response}”</p> : <Link className="k-link mt-sm" style={{ display: 'inline-flex' }} href="/reviews">Reply on the reviews page</Link>}</Section>}
            </section>
          )}

          {live && <div className="btn-row mt"><button className="btn btn-outline" disabled={busy || !can('complete')} onClick={() => confirm(`Mark the arrangement with ${other?.name} as completed? You can both leave a review afterwards.`) && act('complete')}><Icon name="checkcircle" size={18} /> Mark completed</button><button className="btn btn-danger" disabled={busy} onClick={() => confirm('End (cancel) this arrangement?') && act('cancel')}><Icon name="ban" size={18} /> End arrangement</button></div>}
          {can('withdraw') && !['invited', 'interested'].includes(c.status) && <button className="btn btn-ghost block mt" disabled={busy} onClick={() => confirm('Withdraw from this conversation?') && act('withdraw')}>Withdraw from conversation</button>}
          <button className="btn btn-ghost block" onClick={() => setReport(true)}><Icon name="flag" size={16} /> Report or block</button>
          <details className="mt k-small"><summary>Activity history</summary><ul>{c.history.map((h: any, i: number) => <li key={i}>{new Date(h.at).toLocaleString('en-IN')} · {String(h.status).replaceAll('_', ' ')} · {h.by === me.role ? 'you' : h.by === 'system' ? 'automatic' : other?.name}{h.version ? ` (v${h.version})` : ''}</li>)}</ul></details>

          {report && (
            <Sheet title={`Report ${other?.name}`} onClose={() => setReport(false)}>
              <p className="muted">Reports are reviewed by the KaamSakshi team. Blocking stops all contact and hides you from each other.</p>
              <label className="field mt"><span>What happened?</span><textarea value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></label>
              <label className="row" style={{ gap: 10 }}><input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} style={{ width: 22, height: 22 }} /> Also block {other?.name}</label>
              <button className="btn btn-danger block mt" disabled={busy || !reason.trim()} onClick={() => run(async () => { await mk('reports', 'POST', { target_id: other?.id, reason, block }); setReport(false); setReason(''); })}>Submit report</button>
            </Sheet>
          )}
        </>
      )}
    </RoleScreen>
  );
}
