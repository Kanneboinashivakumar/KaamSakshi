'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/Icon';
import { PageTitle, Screen, StatusPill } from '@/components/ui';
import { useStore } from '@/lib/store';
import { dutyLabel, fmtDate, fmtMonth, hhName } from '@/lib/i18n';
import { inr, monthKey, prevMonthKey, todayYmd, totals, weekRecords, type PayStatus } from '@/lib/data';

type Range = 'all' | 'week' | 'this' | 'last';

export default function History() {
  const { data, t, lang } = useStore();
  const [q, setQ] = useState('');
  const [range, setRange] = useState<Range>('all');
  const [hh, setHh] = useState('');
  const [status, setStatus] = useState<'' | PayStatus>('');
  const [limit, setLimit] = useState(30);

  useEffect(() => {
    const h = new URLSearchParams(window.location.search).get('h');
    if (h) setHh(h);
  }, []);

  const ym = monthKey(todayYmd());
  const week = useMemo(() => new Set(weekRecords(data.records).map((r) => r.id)), [data.records]);
  const name = (id: string) => hhName(lang, data.households.find((h) => h.id === id));

  const list = data.records.filter((r) => {
    if (range === 'week' && !week.has(r.id)) return false;
    if (range === 'this' && monthKey(r.date) !== ym) return false;
    if (range === 'last' && monthKey(r.date) !== prevMonthKey(ym)) return false;
    if (hh && r.householdId !== hh) return false;
    if (status && r.paymentStatus !== status) return false;
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      const hay = [name(r.householdId), ...Object.values(data.households.find((h) => h.id === r.householdId)?.names ?? {}), r.notes, r.date, fmtDate(lang, r.date), ...r.duties.map((d) => dutyLabel(lang, d)), ...r.duties].join(' ').toLowerCase();
      if (!hay.includes(s)) return false;
    }
    return true;
  });
  const T = totals(list);
  const count = (fn: (m: string) => boolean) => data.records.filter((r) => fn(monthKey(r.date))).length;

  return (
    <Screen>
      <PageTitle title={t('myHistory')} sub={t('historySub')} art="calendar" />
      <label className="search">
        <Icon name="search" size={20} />
        <input className="input" type="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('search')} />
      </label>
      <div className="chips scroll mt-sm" role="group" aria-label="Date range">
        {([
          ['all', `${t('all')} (${data.records.length})`],
          ['week', t('thisWeek')],
          ['this', `${fmtMonth(lang, ym, 'long')} (${count((m) => m === ym)})`],
          ['last', `${fmtMonth(lang, prevMonthKey(ym), 'long')} (${count((m) => m === prevMonthKey(ym))})`],
        ] as [Range, string][]).map(([id, label]) => (
          <button key={id} className="chip" aria-pressed={range === id} onClick={() => setRange(id)}>{label}</button>
        ))}
      </div>
      <div className="field-row mt-sm">
        <select className="input" value={hh} onChange={(e) => setHh(e.target.value)} aria-label={t('household')}>
          <option value="">{t('allHomes')}</option>
          {data.households.map((h) => <option key={h.id} value={h.id}>{hhName(lang, h)}</option>)}
        </select>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value as PayStatus | '')} aria-label={t('status')}>
          <option value="">{t('allStatus')}</option>
          <option value="paid">{t('paid')}</option>
          <option value="partial">{t('partial')}</option>
          <option value="pending">{t('pending')}</option>
        </select>
      </div>

      <div className="card row mt" style={{ alignItems: 'stretch' }}>
        <div style={{ textAlign: 'center', minWidth: 90 }}>
          <span className="ic" style={{ margin: '0 auto 4px' }}><Icon name="calendar" size={20} /></span>
          <small className="muted" style={{ display: 'block' }}>{t('records')}</small>
          <b className="num green" style={{ fontSize: '1.6em' }}>{T.count}</b>
        </div>
        <div className="divider-v" />
        <div style={{ flex: 1, display: 'grid', gap: 6, fontSize: '.92em' }}>
          <div className="row between"><span className="muted"><Icon name="clock" size={16} /> {t('totalHours')}</span><b className="num">{T.hours}</b></div>
          <div className="row between"><span className="muted"><Icon name="rupee" size={16} /> {t('earned')}</span><b className="num">{inr(T.earned)}</b></div>
          <div className="row between"><span className="muted"><Icon name="home" size={16} /> {t('homesWorked')}</span><b className="num">{T.households}</b></div>
        </div>
      </div>

      <div className="section-title"><h2>{t('recentWork')}</h2><Link href="/voice"><Icon name="plus" size={16} />{t('qaLog')}</Link></div>
      {list.length === 0 && <p className="empty">{t('noRecords')}</p>}
      {list.slice(0, limit).map((r) => (
        <Link key={r.id} href={`/history/${r.id}`} className="list-card">
          <span className="ic"><Icon name="home" /></span>
          <span className="grow">
            <span className="title" style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name(r.householdId)}</span>
            <span className="meta">
              <span><Icon name="calendar" size={14} />{fmtDate(lang, r.date, { day: 'numeric', month: 'short' })}</span>
              <span><Icon name="clock" size={14} />{r.hours} {t('hoursU')}</span>
              <b className="green">{inr(r.expectedPay)}</b>
            </span>
          </span>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}><StatusPill status={r.paymentStatus} /></span>
          <Icon name="right" className="chev" />
        </Link>
      ))}
      {list.length > limit && <button className="btn btn-soft block mt" onClick={() => setLimit(limit + 30)}>{t('viewAll')} ({list.length - limit})</button>}
    </Screen>
  );
}
