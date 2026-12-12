'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { AreaMap, Hero, MicPanel, Pill, SERVICE_ICON, Tabs, useVoice } from '@/components/kit';
import { Screen } from '@/components/ui';
import { Empty, mk, reqPay, SERVICE_LABEL, Skeleton, UNIT, useLoad, useMe } from '@/lib/mk';
import { ampm, daysLabel } from '@/lib/schedule';
import { useTx } from '@/lib/tx';

const SVCS = ['cooking', 'cleaning', 'childcare', 'eldercare', 'gardening', 'washing'];

function Opportunities() {
  const me = useMe('worker');
  const tx = useTx();
  const sp = useSearchParams();
  const [service, setService] = useState('');
  const [q, setQ] = useState('');
  const [view, setView] = useState<'list' | 'map'>(sp.get('view') === 'map' ? 'map' : 'list');
  const [voiceOpen, setVoiceOpen] = useState(false);
  const res = useLoad(() => mk<{ requirements: any[] }>('requirements' + (service ? `?service=${service}` : '')), [service]);
  const prof = useLoad(() => mk<{ profile: any }>('me'), []);
  const fromText = async (text: string) => {
    try { const { draft } = await mk<{ draft: any }>('extract/search', 'POST', { text }); setService(draft.service ?? ''); setQ(''); } catch { /* keep all */ }
    setVoiceOpen(false);
  };
  const voice = useVoice((text) => void fromText(text));
  // Sentence handed over from the main mic ("find cooking work near me"): apply it as a filter.
  const handed = useRef(false);
  useEffect(() => {
    const say = sp.get('say');
    if (me && say && !handed.current) { handed.current = true; window.history.replaceState(null, '', '/opportunities'); void fromText(say); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);
  if (!me) return null;
  const rows = (res.data?.requirements ?? []).filter((r) => !q || `${r.household_name} ${r.locality?.name} ${r.notes} ${SERVICE_LABEL[r.service]}`.toLowerCase().includes(q.toLowerCase()));
  const area = prof.data?.profile?.locality;

  return (
    <Screen back="/home">
      <Hero title={tx('Find work')} sub={tx('Find suitable household work near you.')} icon="briefcase" />
      <div className="k-input" style={{ borderRadius: 999 }}>
        <Icon name="search" /><label className="sr-only" htmlFor="oq">Search work</label>
        <input id="oq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type of work, area or details…" />
        <button type="button" className="icon-btn" style={{ background: 'var(--forest)', color: '#fff' }} aria-label="Search by voice" aria-expanded={voiceOpen} onClick={() => setVoiceOpen((v) => !v)}><Icon name="mic" size={20} /></button>
      </div>
      {voiceOpen && <div className="mt-sm"><MicPanel compact voice={voice} prompt="Say what work you want" example="“Cooking work near LB Nagar”" /></div>}
      <div className="chips scroll mt" style={{ margin: '12px -18px 0', padding: '2px 18px' }}>
        <button className={`chip${!service ? ' on' : ''}`} onClick={() => setService('')}>{tx('All')}</button>
        {SVCS.map((s) => <button key={s} className={`chip${service === s ? ' on' : ''}`} onClick={() => setService(service === s ? '' : s)}><Icon name={SERVICE_ICON[s]} size={16} /> {tx(SERVICE_LABEL[s])}</button>)}
      </div>
      <div className="row between mt" style={{ alignItems: 'center' }}>
        <h2 aria-live="polite">{tx('Work near you')} ({rows.length})</h2>
        <div className="k-viewtoggle"><Tabs label="View" value={view} onChange={setView} items={[{ id: 'list', label: tx('List'), icon: 'listbullet' }, { id: 'map', label: tx('Map'), icon: 'map' }]} /></div>
      </div>
      {res.loading ? <Skeleton /> : res.error ? <Empty title={res.error} action={<button className="btn btn-soft" onClick={res.reload}>{tx('Retry')}</button>} /> : !rows.length ? (
        <Empty title="No open work right now" sub="Publish your availability so households can find and invite you." action={<Link className="btn btn-primary" href="/availability">{tx('My availability')}</Link>} />
      ) : view === 'map' ? (
        <>
          <AreaMap height={340} center={area} points={rows.filter((r) => r.locality).map((r) => ({ id: r.id, lat: r.locality.lat, lng: r.locality.lng, label: `${tx(SERVICE_LABEL[r.service])} · ${reqPay(r)}`, sub: `${r.household_name} · ${r.locality.name}`, href: `/opportunities/${r.id}` }))} />
          <p className="muted k-small mt-sm">Pins show the household’s approximate area, not an address. The exact place is shared only after both of you confirm an arrangement.</p>
        </>
      ) : rows.map((r) => (
        <Link key={r.id} href={`/opportunities/${r.id}`} className="k-person" style={{ alignItems: 'center' }}>
          <span className="ic lg"><Icon name={SERVICE_ICON[r.service]} size={28} /></span>
          <span className="k-person-main">
            <span className="row between"><strong style={{ fontSize: '1.05em' }}>{tx(SERVICE_LABEL[r.service])} – {r.household_name}</strong>{!r.my_connection && Date.now() - Date.parse(r.created_at) < 3 * 864e5 && <Pill>{tx('New')}</Pill>}</span>
            <span className="k-person-meta"><span><Icon name="pin" size={14} /> {r.locality?.name}{r.distance_km != null && ` · ${r.distance_km} km`}</span></span>
            <span className="k-person-meta"><span><Icon name="clock" size={14} /> {ampm(r.start_time)} – {ampm(r.end_time)}</span><span>{r.frequency === 'recurring' ? daysLabel(r.days) : r.frequency.replace('_', ' ')}</span></span>
            <span className="k-amount">{reqPay(r)} <small className="muted">{tx(UNIT[r.pay_unit ?? 'month'])}</small></span>
            {r.my_connection && <Pill tone="amber">Already talking</Pill>}
          </span>
          <Icon name="right" size={18} />
        </Link>
      ))}
      <Link href="/deals" className="list-card mt"><span className="ic"><Icon name="users" size={20} /></span><span className="grow"><span className="title">{tx('Invitations & applications')}</span></span><Icon name="right" size={18} className="chev" /></Link>
    </Screen>
  );
}
export default function Page() { return <Suspense><Opportunities /></Suspense>; }
