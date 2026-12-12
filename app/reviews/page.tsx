'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Avatar, Hero, Pill, Section, Stars, Tabs } from '@/components/kit';
import { Empty, mk, Notice, RoleScreen, Skeleton, useBusy, useLoad, useMe } from '@/lib/mk';

export default function Reviews() {
  const me = useMe();
  const r = useLoad(() => mk<any>('reviews'), []);
  const [tab, setTab] = useState<'pending' | 'given' | 'received'>('pending');
  const [reply, setReply] = useState<Record<string, string>>({});
  const { busy, error, run } = useBusy();
  if (!me) return null;
  const d = r.data;
  const date = (s: string) => new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <RoleScreen role={me.role} me={me} back={me.role === 'household' ? '/h' : '/home'}>
      <Hero title="Reviews & Feedback" sub="Rate completed work, share feedback and help build a trustworthy community." icon="star" />
      {r.loading ? <Skeleton /> : r.error ? <Empty title={r.error} action={<button className="btn btn-soft" onClick={r.reload}>Retry</button>} /> : (
        <>
          <div className="k-stats">
            <div className="k-stat tint"><b>{d.summary ? <>{d.summary.avg.toFixed(1)} <Icon name="star" size={16} /></> : '—'}</b><span>Your rating ({d.summary?.count ?? 0} received)</span></div>
            <div className="k-stat"><b>{d.written.length}</b><span>Reviews given</span></div>
            <div className="k-stat"><b>{d.pending.length}</b><span>Waiting for you</span></div>
          </div>
          <div className="mt"><Tabs label="Reviews" value={tab} onChange={setTab} items={[{ id: 'pending', label: 'To review', count: d.pending.length }, { id: 'given', label: 'Given', count: d.written.length }, { id: 'received', label: 'About me', count: d.received.length }]} /></div>
          {error && <Notice kind="error">{error}</Notice>}
          {tab === 'pending' && (!d.pending.length ? <Empty title="No reviews pending" sub="After an arrangement is completed, you can review it here." /> : d.pending.map((p: any) => (
            <div key={p.connection_id} className="list-card">
              <Avatar name={p.name} size={48} />
              <span className="grow"><span className="title">{p.name}</span><br /><small className="muted">Completed · {date(p.completed_at)}</small></span>
              <Link className="btn btn-outline btn-sm" href={`/deals/${p.connection_id}#review`}>Rate & review</Link>
            </div>
          )))}
          {tab === 'given' && (!d.written.length ? <Empty title="You haven’t written any reviews yet" /> : d.written.map((w: any) => (
            <Section key={w.id} title={w.target_name} icon="user">
              <Stars value={w.rating} /> <b>{w.rating}.0</b> <small className="muted">· {date(w.created_at)}</small>
              {w.text && <p className="mt-sm">“{w.text}”</p>}
              {w.response && <div className="k-note mt-sm"><Icon name="chat" size={18} /><span><strong>Response from {w.target_name}</strong><br />{w.response}</span></div>}
            </Section>
          )))}
          {tab === 'received' && (!d.received.length ? <Empty title="No reviews about you yet" sub="Reviews come only from people who completed an arrangement with you." /> : d.received.map((w: any) => (
            <Section key={w.id} title={w.author_name} icon="user">
              <Stars value={w.rating} /> <b>{w.rating}.0</b> <small className="muted">· {date(w.created_at)}</small>
              {w.text && <p className="mt-sm">“{w.text}”</p>}
              {Object.keys(w.aspects ?? {}).length > 0 && <div className="chips mt-sm">{Object.entries(w.aspects).map(([k, v]) => <Pill key={k} tone="grey">{k.replace('_', ' ')} {String(v)}★</Pill>)}</div>}
              {w.response ? <p className="muted mt-sm">↳ You replied: “{w.response}”</p> : (
                <form className="k-composer" onSubmit={(e) => { e.preventDefault(); void run(async () => { await mk(`reviews/${w.id}/respond`, 'POST', { text: reply[w.id] }); r.reload(); }); }}>
                  <input value={reply[w.id] ?? ''} onChange={(e) => setReply({ ...reply, [w.id]: e.target.value })} placeholder="Write a public reply…" aria-label={`Reply to ${w.author_name}`} maxLength={300} />
                  <button className="btn btn-primary btn-sm" disabled={busy || !reply[w.id]?.trim()}>Reply</button>
                </form>
              )}
            </Section>
          )))}
          <div className="k-note mt"><Icon name="bulb" size={20} /><span><strong>Tip:</strong> honest, respectful reviews help everyone. Reviews can only be written after a completed arrangement, once per arrangement.</span></div>
        </>
      )}
    </RoleScreen>
  );
}
