'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { AreaMap, Hero, MicPanel, SERVICE_ICON, Tabs, Tile, useVoice } from '@/components/kit';
import { InviteSheet, useSaved, WorkerRow } from '@/components/invite';
import { Sheet } from '@/components/ui';
import { DAYS, Empty, HScreen, mk, SERVICE_LABEL, Skeleton, useLoad, useMe } from '@/lib/mk';
import type { WorkerCard } from '@/lib/market';

const SVCS = ['cleaning', 'cooking', 'eldercare', 'childcare', 'gardening', 'other'];
type F = { service: string; lang: string; day: string; time: string; maxKm: string; maxPay: string; q: string; sort: string };

function Discover() {
  const me = useMe('household');
  const sp = useSearchParams();
  const [f, setF] = useState<F>({ service: sp.get('service') ?? '', lang: '', day: '', time: '', maxKm: '', maxPay: '', q: sp.get('q') ?? '', sort: 'distance' });
  const [q, setQ] = useState(f.q);
  const [view, setView] = useState<'list' | 'map'>('list');
  const [sheet, setSheet] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(sp.get('voice') === '1');
  const [note, setNote] = useState('');
  const [invite, setInvite] = useState<WorkerCard | null>(null);
  const saved = useSaved();
  const qs = Object.entries(f).filter(([, v]) => v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const res = useLoad(() => mk<{ workers: WorkerCard[] }>('workers?' + qs), [qs]);
  const prof = useLoad(() => mk<{ profile: any }>('me'), []);
  const set = (k: keyof F, v: string) => setF((o) => ({ ...o, [k]: v }));
  useEffect(() => { const t = setTimeout(() => set('q', q.trim()), 350); return () => clearTimeout(t); }, [q]);

  const voice = useVoice(async (text) => {
    try {
      const { draft } = await mk<{ draft: any }>('extract/search', 'POST', { text });
      setF((o) => ({ ...o, service: draft.service ?? '', time: draft.time ?? '', day: draft.day != null ? String(draft.day) : '', lang: draft.lang ?? '', maxPay: draft.max_pay ? String(draft.max_pay) : '' }));
      setNote(`Heard: “${text}”. Filters were set from it — change them anytime.`);
      setVoiceOpen(false);
    } catch { setNote('Could not read that request. Try again or use the filters.'); }
  });
  if (!me) return null;
  const workers = res.data?.workers ?? [];
  const active = [f.lang && { k: 'lang' as const, l: { te: 'Telugu', hi: 'Hindi', en: 'English' }[f.lang] }, f.day && { k: 'day' as const, l: DAYS[Number(f.day)] }, f.time && { k: 'time' as const, l: f.time }, f.maxKm && { k: 'maxKm' as const, l: `≤ ${f.maxKm} km` }, f.maxPay && { k: 'maxPay' as const, l: `≤ ₹${f.maxPay}` }].filter(Boolean) as { k: keyof F; l: string }[];
  const area = prof.data?.profile?.locality;

  return (
    <HScreen me={me} back="/h">
      <Hero title="Find a Worker" sub="Discover nearby workers for your home needs. You see only what each worker chooses to share." img="/img/role-household.webp" />
      <form className="hh-search" role="search" onSubmit={(e) => e.preventDefault()} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 58, padding: '6px 6px 6px 16px', borderRadius: 999, background: '#fff', border: '1px solid var(--line)', boxShadow: 'var(--shadow)' }}>
        <Icon name="search" size={22} />
        <label htmlFor="dq" className="sr-only">Search workers by name, area or skill</label>
        <input id="dq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. “Cook near Kondapur”" style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', minHeight: 44 }} />
        <button type="button" className="icon-btn" style={{ background: 'var(--sage-100)', color: 'var(--forest)' }} aria-label="Search by voice" aria-expanded={voiceOpen} onClick={() => setVoiceOpen((v) => !v)}><Icon name="mic" /></button>
      </form>
      {voiceOpen && <div className="mt-sm"><MicPanel compact voice={voice} prompt="Say what help you need" example="“Telugu-speaking cook in the morning near KPHB, up to ₹7000”" /></div>}
      {note && <p className="muted k-small mt-sm" role="status">{note}</p>}

      <div className="k-tiles six mt">
        <Tile icon="grid" label="All" active={!f.service} onClick={() => set('service', '')} />
        {SVCS.filter((s) => s !== 'other').map((s) => <Tile key={s} icon={SERVICE_ICON[s]} label={SERVICE_LABEL[s]} active={f.service === s} onClick={() => set('service', f.service === s ? '' : s)} />)}
      </div>

      <div className="chips scroll mt" style={{ margin: '12px -16px 0', padding: '2px 16px' }}>
        <button className="chip" onClick={() => setSheet(true)}><Icon name="pin" size={16} /> {f.maxKm ? `Within ${f.maxKm} km` : area ? `Near ${area.name}` : 'Distance'} <Icon name="down" size={14} /></button>
        <button className="chip" onClick={() => setSheet(true)}><Icon name="calendar" size={16} /> {f.day || f.time ? [f.day && DAYS[Number(f.day)], f.time].filter(Boolean).join(' · ') : 'Availability'} <Icon name="down" size={14} /></button>
        <button className="chip" onClick={() => setSheet(true)}><Icon name="rupee" size={16} /> {f.maxPay ? `Up to ₹${f.maxPay}` : 'Expected pay'} <Icon name="down" size={14} /></button>
        <button className="chip" onClick={() => setSheet(true)}><Icon name="sliders" size={16} /> More filters</button>
      </div>
      {active.length > 0 && <div className="chips mt-sm">{active.map((a) => <button key={a.k} className="chip on" onClick={() => set(a.k, '')} aria-label={`Remove filter ${a.l}`}>{a.l} <Icon name="x" size={14} /></button>)}</div>}

      <div className="row between mt" style={{ alignItems: 'center' }}>
        <h2 aria-live="polite">{res.data ? `${workers.length} worker${workers.length === 1 ? '' : 's'} found` : 'Searching…'}</h2>
        <div className="k-viewtoggle"><Tabs label="View" value={view} onChange={setView} items={[{ id: 'list', label: 'List', icon: 'listbullet' }, { id: 'map', label: 'Map', icon: 'map' }]} /></div>
      </div>

      {res.loading ? <Skeleton /> : res.error ? <Empty title={res.error} action={<button className="btn btn-soft" onClick={res.reload}>Retry</button>} /> : !workers.length ? (
        <Empty title="No workers match these filters" sub="Remove a filter or widen the distance. You can also post a requirement so nearby workers can show interest — we can’t promise a match." />
      ) : view === 'map' ? (
        <>
          <AreaMap height={340} center={area} radiusKm={f.maxKm ? Number(f.maxKm) : undefined} points={workers.filter((w) => w.area_point).map((w) => ({ id: w.id, ...w.area_point!, label: w.name, sub: `${w.skills.map((s) => SERVICE_LABEL[s]).join(', ')} · ${w.area}`, href: `/h/worker/${w.id}` }))} />
          <p className="muted k-small mt-sm">Pins show each worker’s approximate area centre, never a home address. Orange dot: your area.</p>
        </>
      ) : (
        <div className="mt-sm">{workers.map((w) => <WorkerRow key={w.id} w={w} saved={saved} onInvite={setInvite} />)}</div>
      )}

      <div className="k-section tint" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Icon name="sparkle" size={28} />
        <div style={{ flex: 1 }}><strong>Not finding the right match?</strong><p className="muted k-small">Post a requirement and let interested workers reach you.</p></div>
        <Link className="btn btn-primary btn-sm" href="/h/post"><Icon name="plus" size={16} /> Post</Link>
      </div>

      {sheet && (
        <Sheet title="Filters" onClose={() => setSheet(false)}>
          <div className="field-row">
            <label className="field"><span>Within</span><select value={f.maxKm} onChange={(e) => set('maxKm', e.target.value)}><option value="">Any distance</option>{[2, 3, 5, 10, 20].map((k) => <option key={k} value={k}>{k} km</option>)}</select></label>
            <label className="field"><span>Max pay ₹</span><input inputMode="numeric" value={f.maxPay} onChange={(e) => set('maxPay', e.target.value.replace(/\D/g, ''))} /></label>
          </div>
          <div className="field-row">
            <label className="field"><span>Day</span><select value={f.day} onChange={(e) => set('day', e.target.value)}><option value="">Any day</option>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
            <label className="field"><span>Time</span><select value={f.time} onChange={(e) => set('time', e.target.value)}><option value="">Any time</option><option value="morning">Morning</option><option value="afternoon">Afternoon</option><option value="evening">Evening</option></select></label>
          </div>
          <div className="field-row">
            <label className="field"><span>Language</span><select value={f.lang} onChange={(e) => set('lang', e.target.value)}><option value="">Any</option><option value="te">Telugu</option><option value="hi">Hindi</option><option value="en">English</option></select></label>
            <label className="field"><span>Sort by</span><select value={f.sort} onChange={(e) => set('sort', e.target.value)}><option value="distance">Nearest</option><option value="rating">Best rated</option><option value="experience">Most experience</option><option value="pay">Lowest pay</option></select></label>
          </div>
          <p className="muted k-small">We never filter or rank by caste, religion or other sensitive traits.</p>
          <div className="btn-row mt"><button className="btn btn-soft" onClick={() => setF((o) => ({ ...o, lang: '', day: '', time: '', maxKm: '', maxPay: '', sort: 'distance' }))}>Clear</button><button className="btn btn-primary" onClick={() => setSheet(false)}>Show {workers.length} results</button></div>
        </Sheet>
      )}
      {invite && <InviteSheet w={invite} onClose={() => setInvite(null)} />}
    </HScreen>
  );
}

export default function Page() { return <Suspense><Discover /></Suspense>; }
