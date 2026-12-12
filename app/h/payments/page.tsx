'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Avatar, Hero, Pill, Section } from '@/components/kit';
import { Empty, HScreen, inrf, mk, Notice, SERVICE_LABEL, Skeleton, UNIT, useBusy, useLoad, useMe } from '@/lib/mk';
import { ampm, daysLabel } from '@/lib/schedule';

const ym = new Date().toISOString().slice(0, 7);
const monthName = new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

function WorkerPayments({ c, onChange }: { c: any; onChange: () => void }) {
  const d = useLoad(() => mk<any>('connections/' + c.id), [c.id]);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const { busy, error, run } = useBusy();
  const t = c.confirmed_terms;
  if (!d.data) return <Skeleton n={1} />;
  const pays: any[] = d.data.payments;
  const paidMonth = pays.filter((p) => p.paid_on.startsWith(ym)).reduce((a, p) => a + p.amount, 0);
  const pending = d.data.balance.pending as number;
  const agreed = t?.pay_unit === 'month' ? t.pay_amount : null;
  const pct = agreed ? Math.min(100, Math.round((paidMonth / agreed) * 100)) : null;
  const record = () => run(async () => {
    await mk(`connections/${c.id}/payments`, 'POST', { amount: Number(amount), paid_on: date, idem_key: crypto.randomUUID() });
    setAmount(''); d.reload(); onChange();
  });
  return (
    <section className="k-section" aria-label={`Payments for ${c.counterpart}`}>
      <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
        <Avatar name={c.counterpart} size={56} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="row between"><strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.2em' }}>{c.counterpart}</strong><Pill tone={c.status === 'completed' ? 'grey' : 'green'}>{c.status === 'completed' ? 'Completed' : 'Active'}</Pill></div>
          {t && <div className="k-person-meta"><span>{t.duties.map((x: string) => SERVICE_LABEL[x] ?? x).join(' + ')}</span><span><Icon name="calendar" size={14} /> {t.frequency === 'recurring' ? daysLabel(t.days) : t.frequency.replace('_', ' ')}</span><span><Icon name="clock" size={14} /> {ampm(t.start_time)} – {ampm(t.end_time)}</span><span><Icon name="rupee" size={14} /> {inrf(t.pay_amount)} {UNIT[t.pay_unit]}</span></div>}
        </div>
      </div>
      <h3 className="mt">{monthName} – payment summary</h3>
      <div className="k-stats mt-sm">
        <div className="k-stat tint"><Icon name="rupee" size={20} /><b>{agreed ? inrf(agreed) : '—'}</b><span>Agreed{agreed ? ' (monthly)' : ''}</span></div>
        <div className="k-stat"><Icon name="checkcircle" size={20} /><b>{inrf(paidMonth)}</b><span>Paid this month</span></div>
        <div className="k-stat"><Icon name="hourglass" size={20} /><b>{inrf(pending)}</b><span>Pending (work records)</span></div>
        {pct != null && <div className="k-stat"><b>{pct}%</b><span>of agreed paid</span></div>}
      </div>
      <p className="muted k-small mt-sm">“Pending” comes from the worker’s confirmed work records for this arrangement, minus payments she has recorded or acknowledged.</p>

      <h3 className="mt">Payment history</h3>
      {!pays.length ? <p className="muted">No payments recorded yet.</p> : (
        <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0' }}>
          {pays.map((p) => (
            <li key={p.id} className="row" style={{ padding: '8px 0', borderTop: '1px solid var(--line)', gap: 10 }}>
              <Icon name={p.acknowledged_at || p.recorded_by === 'worker' ? 'checkcircle' : 'hourglass'} size={20} />
              <span style={{ flex: 1 }}><strong>{inrf(p.amount)}</strong> paid on {new Date(p.paid_on).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}<br /><small className="muted">Recorded by {p.recorded_by === 'household' ? 'you' : c.counterpart}{p.note ? ` · ${p.note}` : ''}</small></span>
              {p.recorded_by === 'household' ? <Pill tone={p.acknowledged_at ? 'green' : 'amber'}>{p.acknowledged_at ? 'Acknowledged' : 'Awaiting her confirmation'}</Pill>
                : !p.acknowledged_at ? <button className="btn btn-soft btn-sm" disabled={busy} onClick={() => run(async () => { await mk(`connections/${c.id}/payments/${p.id}/ack`, 'POST', {}); d.reload(); })}>Acknowledge</button> : <Pill>Acknowledged</Pill>}
            </li>
          ))}
        </ul>
      )}
      {c.status !== 'completed' && (
        <form className="mt" onSubmit={(e) => { e.preventDefault(); if (Number(amount) > 0) void record(); }}>
          <h3>Record a payment</h3>
          {error && <Notice kind="error">{error}</Notice>}
          <div className="field-row mt-sm">
            <label className="field"><span>Amount ₹</span><input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} /></label>
            <label className="field"><span>Paid on</span><input type="date" max={new Date().toISOString().slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)} /></label>
          </div>
          <button className="btn btn-primary block" disabled={busy || !amount}><Icon name="rupee" size={18} /> Record payment</button>
          <p className="muted k-small mt-sm">This is a record only — KaamSakshi does not transfer money. It counts in {c.counterpart}’s ledger once she acknowledges it.</p>
        </form>
      )}
      <Link className="k-link mt-sm" style={{ display: 'inline-flex' }} href={`/deals/${c.id}`}>Open arrangement <Icon name="arrow" size={14} /></Link>
    </section>
  );
}

export default function HPayments() {
  const me = useMe('household');
  const sum = useLoad(() => mk<{ all: any; month: any }>('summary'), []);
  const conns = useLoad(() => mk<{ connections: any[] }>('connections'), []);
  if (!me) return null;
  const rows = conns.data?.connections.filter((c) => ['confirmed', 'active', 'completed'].includes(c.status) && c.confirmed_version > 0) ?? [];
  return (
    <HScreen me={me} back="/h">
      <Hero title="Payment Details" sub="See dues, record payments and track payment history for your workers." icon="wallet" />
      {sum.data && (
        <Section title="All workers" icon="users">
          <div className="k-stats">
            <div className="k-stat tint"><b>{inrf(sum.data.month.received)}</b><span>Paid in {monthName}</span></div>
            <div className="k-stat"><b>{inrf(sum.data.all.pending)}</b><span>Pending overall</span></div>
            <div className="k-stat"><b>{inrf(sum.data.all.received)}</b><span>Paid overall</span></div>
          </div>
        </Section>
      )}
      {conns.loading ? <Skeleton /> : conns.error ? <Empty title={conns.error} /> : !rows.length ? <Empty title="No arrangements to pay yet" sub="Payments appear after you and a worker confirm an arrangement." /> : rows.map((c) => <WorkerPayments key={c.id} c={c} onChange={sum.reload} />)}
      <div className="k-note mt"><Icon name="shieldcheck" size={20} /><span><strong>Important:</strong> payments here are records only. They help both of you keep track; no money moves through KaamSakshi.</span></div>
    </HScreen>
  );
}
