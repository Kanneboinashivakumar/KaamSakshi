'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { fillNote as fill, NOTE_TEXT as K, type Cat } from '@/lib/notes';
import { Hero, Pill, Tabs } from '@/components/kit';
import { Empty, mk, RoleScreen, Skeleton, useLoad, useMe } from '@/lib/mk';

const bucket = (iso: string) => { const d = new Date(iso), n = new Date(); const days = Math.floor((new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 864e5); return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : 'Earlier'; };

export default function Notifications() {
  const me = useMe();
  const list = useLoad(() => mk<{ notifications: any[] }>('notifications'), []);
  const [tab, setTab] = useState<'all' | Cat>('all');
  if (!me) return null;
  const all = list.data?.notifications ?? [];
  const rows = all.filter((n) => tab === 'all' || K[n.kind]?.[3] === tab);
  const count = (c: Cat) => all.filter((n) => K[n.kind]?.[3] === c).length;
  const groups = ['Today', 'Yesterday', 'Earlier'].map((g) => [g, rows.filter((n) => bucket(n.created_at) === g)] as const).filter(([, r]) => r.length);
  const markAll = async () => { await mk('notifications', 'POST', {}); list.reload(); };
  return (
    <RoleScreen role={me.role} me={me} back={me.role === 'household' ? '/h' : '/home'}>
      <Hero title="Notifications" sub="Invitations, interest, bookings, messages and payment records." icon="bell" />
      <Tabs label="Filter notifications" value={tab} onChange={setTab} items={[{ id: 'all', label: 'All', count: all.length }, { id: 'invites', label: me.role === 'household' ? 'Interest' : 'Invitations', count: count('invites') }, { id: 'talks', label: 'Messages', count: count('talks') }, { id: 'bookings', label: 'Bookings', count: count('bookings') }, { id: 'payments', label: 'Payments', count: count('payments') }]} />
      {all.some((n) => !n.read_at) && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="k-link" onClick={markAll}>Mark all as read <Icon name="check" size={16} /></button></div>}
      {list.loading ? <Skeleton /> : list.error ? <Empty title={list.error} action={<button className="btn btn-soft" onClick={list.reload}>Retry</button>} /> : !rows.length ? <Empty title="You’re all caught up" sub="New invitations, messages and payment records will show here." /> : groups.map(([g, rs]) => (
        <section key={g}>
          <h2 className="mt" style={{ fontSize: '1.2em' }}>{g}</h2>
          {rs.map((n) => {
            const [title, text, icon] = K[n.kind] ?? ['Update', n.kind, 'bell'];
            const body = (
              <>
                {!n.read_at && <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--forest-500)', flex: 'none' }} aria-label="Unread" />}
                <span className="ic"><Icon name={icon} size={22} /></span>
                <span className="grow"><span className="title">{title}</span><br /><span className="muted k-small">{fill(text, n.params)}</span></span>
                <span style={{ display: 'grid', justifyItems: 'end', gap: 4 }}><small className="muted">{new Date(n.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small>{!n.read_at && <Pill tone="red">New</Pill>}</span>
              </>
            );
            return n.link ? <Link key={n.id} href={n.link.replace('/connections/', '/deals/')} className="list-card mt-sm">{body}</Link> : <div key={n.id} className="list-card mt-sm">{body}</div>;
          })}
        </section>
      ))}
      <div className="k-note mt"><Icon name="bulb" size={20} /><span><strong>Tip:</strong> notifications are shown inside the app. KaamSakshi never messages or calls anyone on your behalf.</span></div>
    </RoleScreen>
  );
}
