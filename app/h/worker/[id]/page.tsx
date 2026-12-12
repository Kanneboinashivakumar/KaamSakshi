'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Avatar, Pill, Rating, Section, SERVICE_ICON, Stars } from '@/components/kit';
import { InviteSheet, payText, SaveHeart, useSaved } from '@/components/invite';
import { Empty, HScreen, mk, SERVICE_LABEL, Signals, Skeleton, useLoad, useMe } from '@/lib/mk';
import { ampm } from '@/lib/schedule';
import type { WorkerCard } from '@/lib/market';

const DAYN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LANG: Record<string, string> = { te: 'Telugu', hi: 'Hindi', en: 'English' };
type Detail = WorkerCard & { open_connection: string | null; reviews: { id: string; author_name: string; rating: number; text: string; response: string | null; created_at: string }[] };

export default function WorkerProfile() {
  const { id } = useParams<{ id: string }>();
  const me = useMe('household');
  const d = useLoad(() => mk<Detail>('workers/' + id), [id]);
  const saved = useSaved();
  const [invite, setInvite] = useState(false);
  if (!me) return null;
  const w = d.data;
  const days = new Set(w?.availability.flatMap((a) => (a.kind === 'recurring' ? a.days : [])) ?? []);
  const times = [...new Set(w?.availability.map((a) => `${ampm(a.start_time)} – ${ampm(a.end_time)}`) ?? [])];

  return (
    <HScreen me={me} back="/h/discover">
      {d.loading ? <Skeleton /> : d.error || !w ? <Empty title={d.error || 'Not found'} sub="This worker may have hidden their profile." action={<Link className="btn btn-soft" href="/h/discover">Back to search</Link>} /> : (
        <>
          <section className="wp-head">
            <Avatar name={w.name} size={104} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h1>{w.name}</h1>
              <p className="muted">{w.skills.map((s) => SERVICE_LABEL[s]).join(' & ')}</p>
              <Rating r={w.rating} />
              <p className="k-person-meta mt-sm"><span><Icon name="pin" size={16} /> {w.area ?? '—'}{w.distance_km != null && ` · ~${w.distance_km} km away`}</span></p>
            </div>
            <SaveHeart id={w.id} name={w.name} saved={saved} />
          </section>

          <div className="k-stats mt">
            <div className="k-stat tint"><Icon name="briefcase" size={22} /><b>{w.experience_years != null ? `${w.experience_years}+ yrs` : '—'}</b><span>Experience</span></div>
            <div className="k-stat tint"><Icon name="star" size={22} /><b>{w.rating ? w.rating.avg.toFixed(1) : '—'}</b><span>{w.rating ? `${w.rating.count} review${w.rating.count === 1 ? '' : 's'}` : 'No reviews yet'}</span></div>
            <div className="k-stat tint"><Icon name="globe" size={22} /><b>{w.languages?.length ?? '—'}</b><span>Languages</span></div>
          </div>
          <div className="mt-sm"><Signals v={w.verification} /></div>

          {w.bio && <Section title="About" icon="user"><p>{w.bio}</p></Section>}

          <Section title="Skills & services" icon="settings">
            <div className="chips">{w.skills.map((s) => <span key={s} className="chip"><Icon name={SERVICE_ICON[s]} size={18} /> {SERVICE_LABEL[s]}</span>)}</div>
          </Section>

          <Section title="Availability" icon="calendar">
            {!w.availability.length ? <p className="muted">No open availability right now. You can still send an invitation.</p> : (
              <>
                {days.size > 0 && <div className="k-days">{DAYN.map((dn, i) => { const di = (i + 1) % 7; return <span key={dn} className={`k-day${days.has(di) ? ' on' : ''}`}>{dn}<span>{days.has(di) ? '✓' : '–'}</span></span>; })}</div>}
                {w.availability.filter((a) => a.kind === 'temporary').map((a) => <p key={a.id} className="mt-sm"><Pill tone="amber">Temporary</Pill> {a.date}{a.end_date && a.end_date !== a.date ? ` → ${a.end_date}` : ''}</p>)}
                <p className="k-person-meta mt-sm"><span><Icon name="clock" size={16} /> {times.join('  |  ')}</span></p>
              </>
            )}
          </Section>

          <div className="k-fields two mt">
            <div className="k-section" style={{ marginTop: 0 }}><h2 className="row" style={{ gap: 8 }}><Icon name="rupee" /> Expected pay</h2><p className="k-amount mt-sm">{payText(w.pay) ?? 'Not shared'}</p>{w.pay && <p className="muted k-small">Final pay is agreed between you two.</p>}</div>
            <div className="k-section" style={{ marginTop: 0 }}><h2 className="row" style={{ gap: 8 }}><Icon name="globe" /> Languages</h2><div className="chips mt-sm">{w.languages ? w.languages.map((l) => <span key={l} className="k-pill green">{LANG[l]}</span>) : <span className="muted">Not shared</span>}</div></div>
          </div>

          <Section title={<>Reviews {w.reviews.length > 0 && `(${w.reviews.length})`}</>} icon="star">
            {!w.reviews.length ? <p className="muted">No reviews yet. Reviews come only from households who completed an arrangement with {w.name} on KaamSakshi.</p> : w.reviews.slice(0, 5).map((r) => (
              <div key={r.id} className="wp-review">
                <Avatar name={r.author_name} size={40} tone="warm" />
                <div style={{ flex: 1 }}>
                  <div className="row between"><strong>{r.author_name}</strong><small className="muted">{new Date(r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</small></div>
                  <Stars value={r.rating} /> <b>{r.rating.toFixed(1)}</b>
                  {r.text && <p className="mt-sm">“{r.text}”</p>}
                  {r.response && <p className="muted k-small mt-sm">↳ {w.name}: “{r.response}”</p>}
                </div>
              </div>
            ))}
          </Section>

          <div className="k-section tint" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Icon name="handshake" size={34} />
            <div style={{ flex: 1 }}><strong>Want to work with {w.name}?</strong><p className="muted k-small">Send an invitation to discuss work details. Nothing is final until you both confirm.</p></div>
          </div>
          <div className="k-cta-row">
            <button className="btn btn-outline" onClick={() => saved.toggle(w.id)}><Icon name="bookmark" size={18} /> {saved.has(w.id) ? 'Saved' : 'Save profile'}</button>
            {w.open_connection ? <Link className="btn btn-primary" href={`/deals/${w.open_connection}`}><Icon name="chat" size={18} /> Open conversation</Link> : <button className="btn btn-primary" onClick={() => setInvite(true)}><Icon name="send" size={18} /> Invite worker</button>}
          </div>
          {invite && <InviteSheet w={w} onClose={() => { setInvite(false); d.reload(); }} />}
        </>
      )}
      <style>{`
        .wp-head { display: flex; gap: 14px; align-items: flex-start; padding: 14px; border-radius: 24px; background: var(--ivory); border: 1px solid var(--line); box-shadow: var(--shadow); }
        .wp-head h1 { font-size: 1.8rem; color: var(--ink); }
        .wp-review { display: flex; gap: 12px; padding: 12px; border-radius: 16px; border: 1px solid var(--line); background: #fff; }
        .wp-review + .wp-review { margin-top: 8px; }
        .k-day span { display: block; font-size: .8em; }
      `}</style>
    </HScreen>
  );
}
