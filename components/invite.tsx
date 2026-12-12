'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Avatar, DictateField, Pill, Rating, SERVICE_ICON } from '@/components/kit';
import { Sheet } from '@/components/ui';
import { inrf, mk, Notice, SERVICE_LABEL, UNIT, useBusy, useLoad } from '@/lib/mk';
import { ampm, daysLabel } from '@/lib/schedule';
import type { WorkerCard } from '@/lib/market';

// Saved workers are a private, on-device shortlist (nothing is sent to the worker).
const KEY = 'ks:saved-workers';
export function useSaved() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => { try { setIds(JSON.parse(localStorage.getItem(KEY) ?? '[]')); } catch { /* ignore */ } }, []);
  const toggle = (id: string) => setIds((cur) => { const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]; localStorage.setItem(KEY, JSON.stringify(next)); return next; });
  return { ids, toggle, has: (id: string) => ids.includes(id) };
}
export function SaveHeart({ id, name, saved }: { id: string; name: string; saved: ReturnType<typeof useSaved> }) {
  const on = saved.has(id);
  return <button type="button" className="k-heart" aria-pressed={on} aria-label={on ? `Remove ${name} from saved` : `Save ${name}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); saved.toggle(id); }}><Icon name="heart" size={22} /></button>;
}

const payText = (p: WorkerCard['pay']) => (p && p.min != null ? `${inrf(p.min)}${p.max && p.max !== p.min ? ` – ${inrf(p.max)}` : ''}${p.unit ? ' ' + UNIT[p.unit] : ''}` : null);
export { payText };

/** One worker row as in the Find a Worker reference: identity, skills, area, availability, pay, save + invite. */
export function WorkerRow({ w, saved, onInvite }: { w: WorkerCard; saved: ReturnType<typeof useSaved>; onInvite: (w: WorkerCard) => void }) {
  const a = w.availability[0];
  return (
    <article className="k-person">
      <Link href={`/h/worker/${w.id}`} aria-label={`${w.name} profile`} style={{ display: 'contents' }}>
        <Avatar name={w.name} size={64} />
      </Link>
      <div className="k-person-main">
        <Link href={`/h/worker/${w.id}`} className="k-person-name">{w.name}{w.verification.phone_verified && <Icon name="checkcircle" size={18} />}</Link>
        <Rating r={w.rating} />
        <div className="k-person-meta"><span><Icon name={SERVICE_ICON[w.skills[0]] ?? 'grid'} size={15} /> {w.skills.slice(0, 2).map((s) => SERVICE_LABEL[s]).join(' · ')}</span></div>
        <div className="k-person-meta"><span><Icon name="pin" size={15} /> {w.area ?? '—'}{w.distance_km != null && ` (~${w.distance_km} km)`}</span></div>
        {a ? (
          <div className="k-person-meta">
            <Pill>Available</Pill>
            <span><Icon name="calendar" size={14} /> {a.kind === 'recurring' ? daysLabel(a.days) : a.date}</span>
            <span><Icon name="clock" size={14} /> {ampm(a.start_time)} – {ampm(a.end_time)}</span>
          </div>
        ) : <div className="k-person-meta"><Pill tone="grey">No open availability</Pill></div>}
        {payText(w.pay) && <div className="k-person-meta"><span><Icon name="rupee" size={14} /> {payText(w.pay)}</span></div>}
      </div>
      <div className="k-person-side">
        <SaveHeart id={w.id} name={w.name} saved={saved} />
        <button className="btn btn-primary btn-sm" onClick={() => onInvite(w)}><Icon name="send" size={16} /> Invite</button>
      </div>
    </article>
  );
}

/** Invitation sheet: optional requirement + message. Nothing is confirmed by inviting; the worker can decline. */
export function InviteSheet({ w, onClose, presetRequirement }: { w: Pick<WorkerCard, 'id' | 'name'>; onClose: () => void; presetRequirement?: string }) {
  const [msg, setMsg] = useState('');
  const [reqId, setReqId] = useState(presetRequirement ?? '');
  const reqs = useLoad(() => mk<{ requirements: any[] }>('requirements'), []);
  const [done, setDone] = useState<string | null>(null);
  const { busy, error, run } = useBusy();
  const published = reqs.data?.requirements.filter((r) => r.status === 'published') ?? [];
  const invite = () => run(async () => {
    const r = await mk<{ connection: { id: string } }>('connections', 'POST', { worker_id: w.id, requirement_id: reqId || undefined, message: msg || undefined });
    setDone(r.connection.id);
  });
  return (
    <Sheet title={`Invite ${w.name}`} onClose={onClose}>
      {done ? (
        <div className="k-success">
          <span className="k-seal"><Icon name="send" size={40} /></span>
          <h2>Invitation sent</h2>
          <p className="muted">{w.name} can accept to discuss or decline. Nothing is confirmed until you both agree to the same terms.</p>
          <Link className="btn btn-primary block" href={`/deals/${done}`}>Open conversation</Link>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {error && <Notice kind="error">{error}</Notice>}
          {published.length > 0 && (
            <label className="field"><span>For which requirement? (optional)</span>
              <select value={reqId} onChange={(e) => setReqId(e.target.value)}><option value="">General invitation</option>{published.map((r) => <option key={r.id} value={r.id}>{SERVICE_LABEL[r.service]} · {r.locality?.name}</option>)}</select>
            </label>
          )}
          <div className="field"><span>Message (optional)</span><DictateField value={msg} onChange={setMsg} placeholder={`Hello ${w.name}, are you available for… (or tap the mic)`} label={`Message to ${w.name}`} /></div>
          <div className="k-note"><Icon name="shieldcheck" size={18} /><span>Your phone number and address are not shared. Your area is shown approximately.</span></div>
          <button className="btn btn-primary block" disabled={busy} onClick={invite}><Icon name="send" size={18} /> Send invitation</button>
        </div>
      )}
    </Sheet>
  );
}
