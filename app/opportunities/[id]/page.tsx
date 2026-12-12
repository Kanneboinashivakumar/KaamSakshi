'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { DictateField, Pill, SERVICE_ICON } from '@/components/kit';
import { Screen } from '@/components/ui';
import { Empty, mk, Notice, reqPay, SERVICE_LABEL, Skeleton, UNIT, useBusy, useLoad, useMe } from '@/lib/mk';
import { ampm, daysLabel } from '@/lib/schedule';
import { useTx } from '@/lib/tx';

export default function Requirement() {
  const { id } = useParams<{ id: string }>();
  const me = useMe('worker');
  const tx = useTx();
  const router = useRouter();
  const res = useLoad(() => mk<{ requirements: any[] }>('requirements'), []);
  const [msg, setMsg] = useState('');
  const { busy, error, run } = useBusy();
  if (!me) return null;
  const r = res.data?.requirements.find((x) => x.id === id);
  const interest = () => run(async () => { const c = await mk<{ connection: { id: string } }>('connections', 'POST', { requirement_id: id, message: msg || undefined }); router.push(`/deals/${c.connection.id}`); });

  return (
    <Screen back="/opportunities">
      {res.loading ? <Skeleton /> : !r ? <Empty title="This work is no longer open" sub="The household may have filled or withdrawn it." action={<Link className="btn btn-soft" href="/opportunities">{tx('Find work')}</Link>} /> : (
        <>
          <div className="op-photo"><Image src="/img/hh-home-hero.webp" alt="" fill sizes="480px" /><span className="op-tag"><Icon name={SERVICE_ICON[r.service]} size={18} /> {tx(SERVICE_LABEL[r.service])}</span></div>
          <section className="row mt" style={{ gap: 12 }}>
            <span className="ic lg"><Icon name="home" size={28} /></span>
            <div><h1 style={{ fontSize: '1.5rem' }}>{r.household_name}</h1><p className="k-person-meta"><span><Icon name="pin" size={14} /> {r.locality?.name}{r.distance_km != null && ` · ${r.distance_km} km`}</span></p></div>
          </section>
          <div className="k-section tint" style={{ textAlign: 'center' }}><span className="k-amount" style={{ fontSize: '1.6em' }}>₹ {reqPay(r).replaceAll('₹', '')}</span> <span className="muted">{tx(UNIT[r.pay_unit ?? 'month'])}</span></div>
          <div className="k-section">
            <dl className="k-kv">
              <dt><Icon name="calendar" size={18} /> {tx('Work days')}</dt><dd>{r.frequency === 'recurring' ? `${daysLabel(r.days)} (${r.days.length}/week)` : r.frequency === 'temporary' ? `Temporary${r.duration_days ? `, ${r.duration_days} days` : ''}` : 'One time'}</dd>
              <dt><Icon name="clock" size={18} /> {tx('Work time')}</dt><dd>{ampm(r.start_time)} – {ampm(r.end_time)}</dd>
              <dt><Icon name="check" size={18} /> {tx('Duties')}</dt><dd>{r.duties.map((d: string) => tx(SERVICE_LABEL[d] ?? d)).join(', ')}</dd>
              <dt><Icon name="calendar" size={18} /> {tx('Start date')}</dt><dd>{r.start_date ?? 'Flexible'}</dd>
              {r.notes && <><dt><Icon name="file" size={18} /> Details</dt><dd>{r.notes}</dd></>}
            </dl>
          </div>
          <div className="k-note mt"><Icon name="shieldcheck" size={18} /><span>Only the area is shown. The exact address is shared after you both confirm an arrangement. Your phone number is never shared.</span></div>
          {error && <Notice kind="error">{error}</Notice>}
          {r.my_connection ? (
            <Link className="btn btn-primary block mt" href={`/deals/${r.my_connection}`}><Icon name="chat" size={18} /> {tx('Discuss')}</Link>
          ) : (
            <>
              <div className="field mt"><span>Message to the household (optional)</span><DictateField value={msg} onChange={setMsg} placeholder="Namaste, I can do this work… (or tap the mic and speak)" label="Message to the household" /></div>
              <div className="k-cta-row"><Link className="btn btn-outline" href="/opportunities">{tx('Back')}</Link><button className="btn btn-primary" disabled={busy} onClick={interest}><Icon name="send" size={18} /> {tx('I’m interested')}</button></div>
              <p className="muted k-small mt-sm">Showing interest doesn’t commit you. The household must accept, and you both confirm the terms before work starts.</p>
            </>
          )}
          {r.my_connection && <Pill tone="amber">You are already talking with this household</Pill>}
        </>
      )}
      <style>{`.op-photo { position: relative; height: 170px; border-radius: 22px; overflow: hidden; } .op-photo img { object-fit: cover; object-position: 60% 40%; } .op-tag { position: absolute; top: 12px; right: 12px; display: inline-flex; gap: 6px; align-items: center; padding: 6px 12px; border-radius: 999px; background: #fff; font-weight: 700; color: var(--forest); box-shadow: var(--shadow); }`}</style>
    </Screen>
  );
}
