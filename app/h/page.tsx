'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Avatar, Pill, SERVICE_ICON, Section, Tile } from '@/components/kit';
import { HScreen, inrf, mk, SERVICE_LABEL, Skeleton, useLoad, useMe } from '@/lib/mk';
import { ampm, dayLabel, daysLabel, upcomingVisits } from '@/lib/schedule';

const SERVICES = ['cleaning', 'cooking', 'eldercare', 'childcare', 'gardening', 'other'];
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default function HouseholdHome() {
  const me = useMe('household');
  const router = useRouter();
  const [q, setQ] = useState('');
  const conns = useLoad(() => mk<{ connections: any[] }>('connections'), []);
  const sum = useLoad(() => mk<{ all: { earned: number; received: number; pending: number }; month: { earned: number; received: number; pending: number } }>('summary'), []);
  const reqs = useLoad(() => mk<{ requirements: any[] }>('requirements'), []);
  if (!me) return null;
  const all = conns.data?.connections ?? [];
  const live = all.filter((c) => ['confirmed', 'active'].includes(c.status));
  const open = all.filter((c) => ['invited', 'interested', 'accepted', 'negotiating', 'agreement_pending'].includes(c.status));
  const done = all.filter((c) => c.status === 'completed').length;
  const visits = upcomingVisits(live.map((c) => ({ connectionId: c.id, name: c.counterpart, terms: c.confirmed_terms, status: c.status })), new Date(), 2);
  const activeReqs = reqs.data?.requirements.filter((r) => r.status === 'published').length ?? 0;
  const search = () => router.push('/h/discover' + (q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''));

  return (
    <HScreen me={me} bg={false}>
      <div className="hh-hero" aria-hidden="true"><Image src="/img/hh-home-hero.webp" alt="" fill priority sizes="480px" /></div>
      <section className="hh-greet">
        <h1>{greeting()},<br />{me.name}! <span aria-hidden="true">👋</span></h1>
        <p>Find trusted home help, manage work and build long-term support for your home.</p>
      </section>

      <form className="hh-search" role="search" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <Icon name="search" size={22} />
        <label className="sr-only" htmlFor="hh-q">Find a worker</label>
        <input id="hh-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a cook, cleaner, caregiver…" />
        <Link href="/h/discover?voice=1" className="hh-voice-btn"><Icon name="mic" size={20} /> <span>Search by voice</span></Link>
      </form>

      <div className="hh-big">
        <Link href="/h/discover" className="hh-big-card green">
          <span className="photo"><Image src="/img/worker-apron.webp" alt="" fill sizes="200px" /></span>
          <span className="txt"><strong>Find a Worker</strong><span>Discover and invite workers near you</span></span>
          <span className="go"><Icon name="arrow" size={18} /></span>
        </Link>
        <Link href="/h/post" className="hh-big-card">
          <span className="ic lg"><Icon name="clipboard" size={30} /></span>
          <span className="txt"><strong>Post a Requirement</strong><span>Describe your need (in text or voice)</span></span>
          <span className="go dark"><Icon name="arrow" size={18} /></span>
        </Link>
      </div>

      <div className="k-tiles six mt">{SERVICES.map((s) => <Tile key={s} icon={SERVICE_ICON[s]} label={SERVICE_LABEL[s]} href={`/h/discover?service=${s === 'other' ? '' : s}`} />)}</div>

      <Section title={<>Your Arrangements {live.length > 0 && `(${live.length})`}</>} icon="users" action={{ label: 'View all', href: '/h/bookings' }}>
        {conns.loading ? <Skeleton n={1} /> : conns.error ? <p role="alert">{conns.error} <button className="k-link" onClick={conns.reload}>Retry</button></p> : !live.length ? (
          <p className="muted">No confirmed arrangements yet. An arrangement starts only after you and the worker both confirm the same terms.{open.length > 0 && <> You have <Link className="k-link" href="/h/bookings">{open.length} conversation{open.length > 1 ? 's' : ''} in progress</Link>.</>}</p>
        ) : live.map((c) => {
          const t = c.confirmed_terms;
          return (
            <Link key={c.id} href={`/deals/${c.id}`} className="hh-arr">
              <Avatar name={c.counterpart} size={50} />
              <span className="who">
                <span className="top"><strong>{c.counterpart}</strong><Pill tone={c.status === 'active' ? 'green' : 'amber'}>{c.status === 'active' ? '● Ongoing' : 'Starts ' + (t ? dayLabel(t.start_date) : 'soon')}</Pill></span>
                <small>{t ? t.duties.map((d: string) => SERVICE_LABEL[d] ?? d).join(' + ') : 'Arrangement'}</small>
                {t && <span className="when"><span><Icon name="calendar" size={15} /> {t.frequency === 'recurring' ? daysLabel(t.days) : t.frequency.replace('_', ' ')}</span><span><Icon name="clock" size={15} /> {ampm(t.start_time)} – {ampm(t.end_time)}</span></span>}
              </span>
            </Link>
          );
        })}
      </Section>

      <div className="hh-mini">
        <Link href="/h/payments" className="hh-mini-card"><Icon name="wallet" size={26} /><span><strong>Payments</strong><small>{sum.data ? `${inrf(sum.data.month.received)} paid this month` : '…'}</small></span></Link>
        <Link href="/h/requirements" className="hh-mini-card"><Icon name="file" size={26} /><span><strong>Requirements</strong><small>{activeReqs} active</small></span></Link>
        <Link href="/reviews" className="hh-mini-card"><Icon name="star" size={26} /><span><strong>Reviews</strong><small>{done} completed</small></span></Link>
      </div>

      <Section title="Upcoming Work" icon="calendar" action={{ label: 'View schedule', href: '/h/bookings?tab=upcoming' }} tint>
        {!visits.length ? <p className="muted">No visits scheduled. Visits appear here from confirmed arrangement terms.</p> : visits.map((v) => (
          <Link key={v.date + v.connectionId} href={`/deals/${v.connectionId}`} className="hh-visit">
            <span className="ic"><Icon name="calendar" size={24} /></span>
            <span style={{ flex: 1 }}><strong className="green">{dayLabel(v.date)}, {ampm(v.start)}</strong><br /><small>{SERVICE_LABEL[v.service] ?? v.service} · {v.name}</small></span>
            <Icon name="right" size={18} />
          </Link>
        ))}
      </Section>

      <style>{`
        .hh-hero { position: absolute; top: 0; right: 0; width: 62%; height: 270px; z-index: 0; pointer-events: none; -webkit-mask-image: linear-gradient(90deg, transparent, #000 40%), linear-gradient(180deg, #000 60%, transparent); mask-image: linear-gradient(90deg, transparent 0%, #000 45%); }
        .hh-hero img { object-fit: cover; object-position: 75% 30%; }
        .hh-hero::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, transparent 55%, var(--cream)); }
        .hh-greet { position: relative; z-index: 1; padding: 6px 0 14px; max-width: 72%; }
        .hh-greet h1 { font-size: clamp(1.7rem, 7.5vw, 2.15rem); line-height: 1.12; }
        .hh-greet p { margin: 8px 0; color: var(--ink-2); text-shadow: 0 0 10px var(--cream), 0 0 4px var(--cream); }
        .hh-search { position: relative; z-index: 1; display: flex; align-items: center; gap: 8px; min-height: 60px; padding: 6px 6px 6px 16px; border-radius: 999px; background: #fff; border: 1px solid var(--line); box-shadow: var(--shadow); }
        .hh-search svg { color: var(--forest); flex: none; }
        .hh-search input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; min-height: 46px; }
        .hh-voice-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 46px; padding: 0 14px; border-radius: 999px; background: var(--sage-100); color: var(--forest); font-weight: 600; font-size: .9rem; white-space: nowrap; }
        @media (max-width: 400px) { .hh-voice-btn span { display: none; } }
        .hh-big { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; }
        .hh-big-card { position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 10px; min-height: 150px; padding: 14px; border-radius: 22px; background: linear-gradient(160deg, #f3f8ea, var(--sage-100)); border: 1px solid var(--sage-200); box-shadow: var(--shadow); }
        .hh-big-card.green { background: linear-gradient(160deg, var(--forest-500), var(--forest-700)); color: #fff; border: 0; }
        .hh-big-card .photo { position: absolute; inset: 0 45% 0 0; opacity: .95; }
        .hh-big-card .photo img { object-fit: cover; object-position: 30% 10%; -webkit-mask-image: linear-gradient(90deg, #000 40%, transparent); mask-image: linear-gradient(90deg, #000 40%, transparent); }
        .hh-big-card.green .txt { margin-left: 42%; }
        .hh-big-card .txt { position: relative; display: grid; gap: 4px; }
        .hh-big-card strong { font-family: var(--font-display); font-size: 1.15rem; line-height: 1.2; }
        .hh-big-card .txt span { font-size: .86rem; opacity: .92; }
        .hh-big-card .go { position: relative; margin-top: auto; align-self: flex-end; width: 36px; height: 36px; display: grid; place-items: center; border-radius: 50%; background: #fff; color: var(--forest); }
        .hh-big-card .go.dark { background: var(--forest); color: #fff; }
        .hh-arr { display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: 18px; border: 1px solid var(--line); background: #fff; }
        .hh-arr + .hh-arr { margin-top: 8px; }
        .hh-arr .who { flex: 1; min-width: 0; display: grid; gap: 2px; }
        .hh-arr .who .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .hh-arr .who .top strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .hh-arr .who strong { font-family: var(--font-display); font-size: 1.08rem; }
        .hh-arr .who small, .hh-arr .when { color: var(--ink-2); font-size: .82rem; }
        .hh-arr .when { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 2px; }
        .hh-arr .when span { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
        .hh-mini { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 14px; }
        .hh-mini-card { min-width: 0; display: flex; flex-direction: column; gap: 6px; padding: 12px 10px; border-radius: 18px; background: #fff; border: 1px solid var(--line); box-shadow: var(--shadow); color: var(--forest); }
        .hh-mini-card span { display: grid; color: var(--ink); min-width: 0; }
        .hh-mini-card strong { font-size: .95rem; overflow-wrap: normal; }
        @media (max-width: 400px) {
          .hh-mini { grid-template-columns: 1fr; gap: 8px; }
          .hh-mini-card { flex-direction: row; align-items: center; gap: 12px; padding: 12px 14px; }
          .hh-mini-card span { flex: 1; display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
        }
        .hh-mini-card small { color: var(--muted); font-size: .78rem; }
        .hh-visit { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 16px; background: rgba(255,255,255,.7); }
        .hh-visit + .hh-visit { margin-top: 8px; }
      `}</style>
    </HScreen>
  );
}
