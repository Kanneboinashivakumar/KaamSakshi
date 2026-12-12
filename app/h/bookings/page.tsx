'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Avatar, Hero, Pill, Section, Tabs } from '@/components/kit';
import { Empty, HScreen, inrf, mk, SERVICE_LABEL, Skeleton, UNIT, useLoad, useMe } from '@/lib/mk';
import { ampm, dayLabel, daysLabel, upcomingVisits } from '@/lib/schedule';

const OPEN = ['invited', 'interested', 'accepted', 'negotiating', 'agreement_pending'];
const LABEL: Record<string, string> = { invited: 'Invited', interested: 'Interested', accepted: 'In discussion', negotiating: 'Negotiating', agreement_pending: 'Awaiting confirmation', completed: 'Completed', declined: 'Declined', withdrawn: 'Withdrawn', expired: 'Expired', cancelled: 'Cancelled' };

function Bookings() {
  const me = useMe('household');
  const sp = useSearchParams();
  const [tab, setTab] = useState<'active' | 'upcoming' | 'talks' | 'history'>((sp.get('tab') as 'upcoming') ?? 'active');
  const conns = useLoad(() => mk<{ connections: any[] }>('connections'), []);
  const sum = useLoad(() => mk<{ month: { received: number; pending: number } }>('summary'), []);
  if (!me) return null;
  const all = conns.data?.connections ?? [];
  const live = all.filter((c) => ['confirmed', 'active'].includes(c.status));
  const talks = all.filter((c) => OPEN.includes(c.status));
  const past = all.filter((c) => !OPEN.includes(c.status) && !['confirmed', 'active'].includes(c.status));
  const items = live.map((c) => ({ connectionId: c.id, name: c.counterpart, terms: c.confirmed_terms, status: c.status }));
  const visits = upcomingVisits(items, new Date(), 12, 21);
  const now = new Date(); const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthVisits = upcomingVisits(items, monthStart, 99, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()).length;

  return (
    <HScreen me={me} back="/h">
      <Hero title="Bookings & Arrangements" sub="Your confirmed workers, upcoming visits, conversations and history in one place." icon="calendar" />
      <Tabs label="Bookings" value={tab} onChange={setTab} items={[{ id: 'active', label: 'Active', count: live.length }, { id: 'upcoming', label: 'Upcoming', count: visits.length }, { id: 'talks', label: 'In progress', count: talks.length }, { id: 'history', label: 'History', count: past.length }]} />
      {conns.loading ? <Skeleton /> : conns.error ? <Empty title={conns.error} action={<button className="btn btn-soft" onClick={conns.reload}>Retry</button>} /> : (
        <>
          {tab === 'active' && (!live.length ? <Empty title="No active arrangements" sub="Arrangements appear here after you and a worker both confirm the same terms." action={<Link className="btn btn-primary" href="/h/discover">Find a worker</Link>} /> : live.map((c) => {
            const t = c.confirmed_terms;
            return (
              <article key={c.id} className="k-person">
                <Avatar name={c.counterpart} size={60} />
                <div className="k-person-main">
                  <span className="k-person-name">{c.counterpart}</span>
                  <span className="muted k-small">{t ? t.duties.map((d: string) => SERVICE_LABEL[d] ?? d).join(' + ') : ''}</span>
                  <Pill tone={c.status === 'active' ? 'green' : 'amber'}>{c.status === 'active' ? 'Active' : `Starts ${t ? dayLabel(t.start_date) : 'soon'}`}</Pill>
                  {t && <div className="k-person-meta mt-sm"><span><Icon name="calendar" size={14} /> {t.frequency === 'recurring' ? daysLabel(t.days) : t.frequency.replace('_', ' ')}</span><span><Icon name="clock" size={14} /> {ampm(t.start_time)} – {ampm(t.end_time)}</span><span><Icon name="rupee" size={14} /> {inrf(t.pay_amount)} {UNIT[t.pay_unit]}</span></div>}
                  {c.awaiting_me && <Pill tone="red">Changed terms need your confirmation</Pill>}
                </div>
                <div className="k-person-side">
                  <Link className="btn btn-outline btn-sm" href={`/deals/${c.id}#chat`}><Icon name="chat" size={16} /> Message</Link>
                  <Link className="btn btn-soft btn-sm" href={`/deals/${c.id}`}><Icon name="settings" size={16} /> Manage</Link>
                </div>
              </article>
            );
          }))}

          {tab === 'upcoming' && (!visits.length ? <Empty title="No upcoming visits" sub="Visits are worked out from confirmed days and times." /> : (
            <div className="k-section" style={{ marginTop: 0 }}>{visits.map((v, i) => (
              <Link key={v.date + v.connectionId} href={`/deals/${v.connectionId}`} className="row" style={{ padding: '10px 4px', borderTop: i ? '1px solid var(--line)' : 0, gap: 12 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: i === 0 ? 'var(--forest-500)' : 'var(--line)', flex: 'none' }} />
                <span style={{ flex: 1 }}><strong>{dayLabel(v.date)}</strong><br /><small className="muted">{v.name} – {SERVICE_LABEL[v.service] ?? v.service}</small></span>
                <span className="k-pill grey">{ampm(v.start)}</span>
              </Link>
            ))}</div>
          ))}

          {tab === 'talks' && (!talks.length ? <Empty title="No conversations in progress" sub="Invite a worker from Discover, or wait for interest in your requirements." /> : talks.map((c) => (
            <Link key={c.id} href={`/deals/${c.id}`} className="list-card">
              <Avatar name={c.counterpart} size={46} />
              <span className="grow"><span className="title">{c.counterpart}</span><br /><small className="muted">{c.requirement ? SERVICE_LABEL[c.requirement.service] : 'General'} · {c.initiated_by === 'household' ? 'You invited' : 'They showed interest'}</small>{c.awaiting_me && <><br /><small className="terra">Your reply or confirmation is needed</small></>}</span>
              <Pill tone="amber">{LABEL[c.status]}</Pill>
            </Link>
          )))}

          {tab === 'history' && (!past.length ? <Empty title="No past arrangements" /> : past.map((c) => (
            <Link key={c.id} href={`/deals/${c.id}`} className="list-card">
              <Avatar name={c.counterpart} size={46} tone="warm" />
              <span className="grow"><span className="title">{c.counterpart}</span><br /><small className="muted">{new Date(c.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</small></span>
              <Pill tone="grey">{LABEL[c.status] ?? c.status}</Pill>
            </Link>
          )))}

          <div className="k-fields two mt">
            <Section title="This month at a glance" icon="bars">
              <div className="k-stats">
                <div className="k-stat"><Icon name="calendar" size={20} /><b>{monthVisits}</b><span>Visits scheduled</span></div>
                <div className="k-stat"><Icon name="rupee" size={20} /><b>{sum.data ? inrf(sum.data.month.received) : '…'}</b><span>Paid (recorded)</span></div>
                <div className="k-stat"><Icon name="hourglass" size={20} /><b>{sum.data ? inrf(sum.data.month.pending) : '…'}</b><span>Pending</span></div>
              </div>
            </Section>
            <Section title="Quick actions" icon="sparkle">
              <div className="k-tiles" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <Link className="k-tile" href="/h/payments"><Icon name="card" size={24} /><span className="k-tile-label">Record payment</span></Link>
                <Link className="k-tile" href={live[0] ? `/deals/${live[0].id}#terms` : '/h/discover'}><Icon name="pen" size={24} /><span className="k-tile-label">Update terms</span></Link>
                <Link className="k-tile" href="/h/post"><Icon name="plus" size={24} /><span className="k-tile-label">New requirement</span></Link>
                <Link className="k-tile" href="/reviews"><Icon name="star" size={24} /><span className="k-tile-label">Reviews</span></Link>
              </div>
            </Section>
          </div>
          <div className="k-note mt"><Icon name="shieldcheck" size={20} /><span><strong>A safe and fair experience.</strong> Every arrangement is consent-based, with terms both sides confirmed and payment records.</span></div>
        </>
      )}
    </HScreen>
  );
}
export default function Page() { return <Suspense><Bookings /></Suspense>; }
