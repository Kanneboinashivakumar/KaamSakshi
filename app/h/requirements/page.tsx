'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Avatar, Hero, Pill, SERVICE_ICON, Tabs } from '@/components/kit';
import { Empty, HScreen, inrf, mk, Notice, SERVICE_LABEL, Skeleton, UNIT, useBusy, useLoad, useMe } from '@/lib/mk';
import { ampm, daysLabel } from '@/lib/schedule';

const STATUS: Record<string, [string, 'green' | 'amber' | 'grey' | 'red']> = { invited: ['Invited', 'amber'], interested: ['Interested', 'amber'], accepted: ['In discussion', 'green'], negotiating: ['In discussion', 'green'], agreement_pending: ['Confirming', 'amber'], confirmed: ['Hired', 'green'], active: ['Hired', 'green'], completed: ['Completed', 'grey'], declined: ['Declined', 'grey'], withdrawn: ['Withdrawn', 'grey'], expired: ['Expired', 'grey'], cancelled: ['Cancelled', 'grey'] };

export default function Requirements() {
  const me = useMe('household');
  const reqs = useLoad(() => mk<{ requirements: any[] }>('requirements'), []);
  const conns = useLoad(() => mk<{ connections: any[] }>('connections'), []);
  const [tab, setTab] = useState<'active' | 'drafts' | 'closed'>('active');
  const { busy, error, run } = useBusy();
  if (!me) return null;
  const all = reqs.data?.requirements ?? [];
  const group = (s: string) => (s === 'published' ? 'active' : s === 'draft' ? 'drafts' : 'closed');
  const rows = all.filter((r) => group(r.status) === tab);
  const setStatus = (id: string, status: string) => run(async () => { await mk('requirements/' + id, 'PATCH', { status }); reqs.reload(); });

  return (
    <HScreen me={me} back="/h">
      <Hero title="My Requirements" sub="Track your posted requirements, see interested workers and manage invitations." icon="clipboard" />
      <Tabs label="Requirement status" value={tab} onChange={setTab} items={[{ id: 'active', label: 'Active', icon: 'briefcase', count: all.filter((r) => group(r.status) === 'active').length }, { id: 'drafts', label: 'Drafts', icon: 'file', count: all.filter((r) => r.status === 'draft').length }, { id: 'closed', label: 'Closed', icon: 'checkcircle', count: all.filter((r) => group(r.status) === 'closed').length }]} />
      {error && <Notice kind="error">{error}</Notice>}
      {reqs.loading ? <Skeleton /> : reqs.error ? <Empty title={reqs.error} action={<button className="btn btn-soft" onClick={reqs.reload}>Retry</button>} /> : !rows.length ? (
        <Empty title={tab === 'active' ? 'No active requirements' : tab === 'drafts' ? 'No drafts' : 'Nothing closed yet'} sub="Post one by voice or form; nearby workers can then show interest." action={<Link className="btn btn-primary" href="/h/post"><Icon name="plus" size={18} /> Post a requirement</Link>} />
      ) : rows.map((r) => {
        const people = conns.data?.connections.filter((c) => c.requirement?.id === r.id) ?? [];
        const n = (ss: string[]) => people.filter((c) => ss.includes(c.status)).length;
        return (
          <section key={r.id} className="k-section" aria-label={`${SERVICE_LABEL[r.service]} requirement`}>
            <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
              <span className="ic lg"><Icon name={SERVICE_ICON[r.service]} size={28} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row between"><h2>{SERVICE_LABEL[r.service]}</h2><Pill tone={r.status === 'published' ? 'green' : r.status === 'draft' ? 'amber' : 'grey'}>{r.status === 'published' ? 'Active' : r.status}</Pill></div>
                <div className="k-person-meta mt-sm">
                  <span><Icon name="pin" size={14} /> {r.locality?.name ?? 'No area yet'}</span>
                  <span><Icon name="calendar" size={14} /> {r.frequency === 'recurring' ? daysLabel(r.days) || '—' : r.frequency.replace('_', ' ')}</span>
                  {r.start_time && <span><Icon name="clock" size={14} /> {ampm(r.start_time)} – {ampm(r.end_time)}</span>}
                  <span><Icon name="rupee" size={14} /> {inrf(r.budget_min)}{r.budget_max && r.budget_max !== r.budget_min ? ` – ${inrf(r.budget_max)}` : ''} {UNIT[r.pay_unit ?? 'month']}</span>
                </div>
              </div>
            </div>
            <div className="k-stats mt">
              <div className="k-stat tint"><b>{n(['interested'])}</b><span>Interested</span></div>
              <div className="k-stat"><b>{n(['invited'])}</b><span>Invited</span></div>
              <div className="k-stat"><b>{n(['accepted', 'negotiating', 'agreement_pending'])}</b><span>In discussion</span></div>
              <div className="k-stat"><b>{n(['confirmed', 'active', 'completed'])}</b><span>Hired</span></div>
            </div>
            {people.length > 0 && (
              <div className="mt">
                <strong className="row" style={{ gap: 6 }}><Icon name="users" size={18} /> Workers ({people.length})</strong>
                {people.map((c) => (
                  <Link key={c.id} href={`/deals/${c.id}`} className="list-card mt-sm">
                    <Avatar name={c.counterpart} size={44} />
                    <span className="grow"><span className="title">{c.counterpart}</span><br /><small className="muted">{c.initiated_by === 'worker' ? 'Showed interest' : 'You invited'}{c.awaiting_me ? ' · your reply is needed' : ''}</small></span>
                    <Pill tone={STATUS[c.status]?.[1] ?? 'grey'}>{STATUS[c.status]?.[0] ?? c.status}</Pill>
                    <Icon name="right" size={18} className="chev" />
                  </Link>
                ))}
              </div>
            )}
            {!people.length && r.status === 'published' && <p className="muted k-small mt">No one yet. <Link className="k-link" href={`/h/discover?service=${r.service}`}>Find {SERVICE_LABEL[r.service].toLowerCase()} workers</Link> and invite them.</p>}
            <div className="chips mt">
              {r.status === 'draft' && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => setStatus(r.id, 'published')}>Publish</button>}
              {r.status === 'published' && <Link className="btn btn-soft btn-sm" href={`/h/discover?service=${r.service}`}><Icon name="search" size={16} /> Find workers</Link>}
              {r.status === 'published' && <button className="btn btn-soft btn-sm" disabled={busy} onClick={() => setStatus(r.id, 'fulfilled')}>Mark filled</button>}
              {['draft', 'published'].includes(r.status) && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => confirm('Withdraw this requirement? Workers will no longer see it.') && setStatus(r.id, 'withdrawn')}>Withdraw</button>}
            </div>
          </section>
        );
      })}
      <Link href="/h/post" className="btn btn-outline block mt"><Icon name="plus" size={18} /> Post a new requirement</Link>
      <div className="k-section tint" style={{ display: 'flex', gap: 10 }}><Icon name="sparkle" size={24} /><p><strong>What’s next?</strong><br /><span className="muted k-small">Invite a worker to discuss details, confirm the same terms together, and the arrangement starts.</span></p></div>
    </HScreen>
  );
}
