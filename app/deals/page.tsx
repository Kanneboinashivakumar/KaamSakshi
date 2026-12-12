'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Hero, Pill, Tabs } from '@/components/kit';
import { Screen } from '@/components/ui';
import { Empty, inrf, mk, SERVICE_LABEL, Skeleton, UNIT, useLoad, useMe } from '@/lib/mk';
import { ampm, daysLabel } from '@/lib/schedule';
import { useTx } from '@/lib/tx';

const LABEL: Record<string, string> = { invited: 'Invitation', interested: 'Sent', accepted: 'Discussing', negotiating: 'Negotiating', agreement_pending: 'Confirming', confirmed: 'Confirmed', active: 'Active', completed: 'Completed', declined: 'Declined', withdrawn: 'Withdrawn', expired: 'Expired', cancelled: 'Cancelled' };

/** Worker inbox: invitations received, applications sent, live arrangements and history. Households use /h/bookings. */
export default function Deals() {
  const me = useMe();
  const tx = useTx();
  const router = useRouter();
  const list = useLoad(() => mk<{ connections: any[] }>('connections'), []);
  const [tab, setTab] = useState<'inv' | 'app' | 'live' | 'past'>('inv');
  useEffect(() => { if (me?.role === 'household') router.replace('/h/bookings'); }, [me, router]);
  if (!me || me.role === 'household') return null;
  const all = list.data?.connections ?? [];
  const OPEN = ['invited', 'interested', 'accepted', 'negotiating', 'agreement_pending'];
  const groups = {
    inv: all.filter((c) => c.initiated_by === 'household' && OPEN.includes(c.status)),
    app: all.filter((c) => c.initiated_by === 'worker' && OPEN.includes(c.status)),
    live: all.filter((c) => ['confirmed', 'active'].includes(c.status)),
    past: all.filter((c) => ['completed', 'declined', 'withdrawn', 'expired', 'cancelled'].includes(c.status)),
  };
  const rows = groups[tab];
  return (
    <Screen back="/home">
      <Hero title={tx('Invitations & applications')} sub="Invitations sent to you, work you showed interest in, and their status." icon="users" />
      <Tabs label="Inbox" value={tab} onChange={setTab} items={[{ id: 'inv', label: tx('Invitations'), icon: 'userplus', count: groups.inv.length }, { id: 'app', label: tx('Applications'), icon: 'send', count: groups.app.length }, { id: 'live', label: tx('My agreements'), count: groups.live.length }, { id: 'past', label: 'Past', count: groups.past.length }]} />
      {list.loading ? <Skeleton /> : list.error ? <Empty title={list.error} action={<button className="btn btn-soft" onClick={list.reload}>{tx('Retry')}</button>} /> : !rows.length ? (
        <Empty title={tab === 'inv' ? 'No invitations right now' : tab === 'app' ? 'No applications yet' : tab === 'live' ? 'No active arrangements' : 'Nothing here yet'} sub={tab === 'inv' ? 'Keep your availability published so households can invite you.' : 'Browse work near you and show interest.'} action={<Link className="btn btn-primary" href={tab === 'inv' ? '/availability' : '/opportunities'}>{tab === 'inv' ? tx('My availability') : tx('Find work')}</Link>} />
      ) : rows.map((c) => {
        const t = c.confirmed_terms ?? c.latest?.terms;
        return (
          <Link key={c.id} href={`/deals/${c.id}`} className="k-person" style={{ alignItems: 'center' }}>
            <span className="ic lg"><Icon name="home" size={26} /></span>
            <span className="k-person-main">
              <span className="row between"><strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.1em' }}>{c.counterpart}</strong>{c.status === 'invited' && <Pill tone="amber">{tx('New')}</Pill>}{c.awaiting_me && c.status !== 'invited' && <Pill tone="red">Your turn</Pill>}</span>
              <span className="k-person-meta"><span>{c.requirement ? tx(SERVICE_LABEL[c.requirement.service]) : 'General invitation'}</span>{c.requirement?.area && <span><Icon name="pin" size={14} /> {c.requirement.area}</span>}</span>
              {t && <span className="k-person-meta"><span><Icon name="calendar" size={14} /> {t.frequency === 'recurring' ? daysLabel(t.days) : t.frequency.replace('_', ' ')}</span><span>{ampm(t.start_time)} – {ampm(t.end_time)}</span></span>}
              {t && <span className="k-amount"><Icon name="rupee" size={16} /> {inrf(t.pay_amount).replace('₹', '')} <small className="muted">{tx(UNIT[t.pay_unit])}</small></span>}
              <Pill tone={['confirmed', 'active'].includes(c.status) ? 'green' : OPEN.includes(c.status) ? 'amber' : 'grey'}>{LABEL[c.status]}</Pill>
            </span>
            <Icon name="right" size={18} />
          </Link>
        );
      })}
      <div className="k-note mt"><Icon name="sparkle" size={20} /><span><strong>Tip:</strong> invitations that match your skills, availability and area will reach you sooner. Declining has no penalty.</span></div>
    </Screen>
  );
}
