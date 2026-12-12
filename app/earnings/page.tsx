'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Bars, Donut, PageTitle, Row, Screen, Segmented, StatusPill } from '@/components/ui';
import { useStore } from '@/lib/store';
import { fmtMonth, hhName } from '@/lib/i18n';
import { inMonth, inr, monthKey, monthlyTrend, pendingByHousehold, prevMonthKey, todayYmd, totals, type WorkRecord } from '@/lib/data';

type Period = 'this' | 'last' | 'all';

export default function Earnings() {
  const { data, t, lang } = useStore();
  const [period, setPeriod] = useState<Period>('this');
  const ym = monthKey(todayYmd());
  const recs: WorkRecord[] = period === 'this' ? inMonth(data.records, ym) : period === 'last' ? inMonth(data.records, prevMonthKey(ym)) : data.records;
  const T = totals(recs);
  const prev = period === 'this' ? totals(inMonth(data.records, prevMonthKey(ym))) : period === 'last' ? totals(inMonth(data.records, prevMonthKey(prevMonthKey(ym)))) : null;
  const change = prev?.earned ? Math.round(((T.earned - prev.earned) / prev.earned) * 100) : null;
  const trend = monthlyTrend(data.records, 6);
  const pending = pendingByHousehold(data.records);
  const pendingSum = pending.reduce((a, b) => a + b.amount, 0);

  // household breakdown for the selected period
  const byHh = new Map<string, { earned: number; received: number }>();
  for (const r of recs) {
    const c = byHh.get(r.householdId) ?? { earned: 0, received: 0 };
    c.earned += r.expectedPay;
    c.received += Math.min(r.receivedPay, r.expectedPay);
    byHh.set(r.householdId, c);
  }
  const hhRows = [...byHh.entries()].sort((a, b) => b[1].earned - a[1].earned);
  const pct = T.earned ? Math.round((T.received / T.earned) * 100) : 0;

  return (
    <Screen>
      <PageTitle title={t('myEarnings')} sub={t('earningsSub')} art="coins" />
      <Segmented label={t('myEarnings')} value={period} onChange={setPeriod} options={[{ id: 'this', label: t('thisMonth') }, { id: 'last', label: t('lastMonth') }, { id: 'all', label: t('allTime') }]} />

      <div className="card mt" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <div style={{ flex: 1 }}>
          <span className="muted">{period === 'all' ? t('allTime') : period === 'this' ? t('thisMonthEarnings') : t('lastMonth')}</span>
          <div className="big-amount">{inr(T.earned)}</div>
          {change !== null && <span className={change >= 0 ? 'trend-up' : 'trend-down'}><Icon name="trend" size={16} />{change >= 0 ? '+' : ''}{change}% <span className="muted" style={{ fontWeight: 400 }}>{t('vsLastMonth')}</span></span>}
        </div>
        <div style={{ width: 130 }}><Bars values={trend.map((m) => m.earned)} height={80} /></div>
      </div>

      <div className="grid-3 mt">
        <div className="stat"><span className="ic"><Icon name="check" size={20} /></span><small>{t('receivedL')}</small><b className="num green">{inr(T.received)}</b></div>
        <div className="stat"><span className="ic warm"><Icon name="hourglass" size={20} /></span><small>{t('pendingL')}</small><b className="num terra">{inr(T.pending)}</b></div>
        <div className="stat"><span className="ic"><Icon name="calendar" size={20} /></span><small>{t('workDays')}</small><b className="num">{T.days}</b></div>
      </div>

      {pendingSum > 0 && (
        <Link href="/reminders" className="list-card mt" style={{ background: '#fdf3e8', borderColor: '#f2dcc5' }}>
          <span className="ic warm"><Icon name="bell" /></span>
          <span className="grow">
            <span className="title terra">{t('pendingAlert')}</span>
            <span className="meta">{inr(pendingSum)} — {pending.length} {t('pendingFrom')}</span>
          </span>
          <Icon name="right" className="chev" />
        </Link>
      )}

      <div className="section-title"><h2>{t('monthlyTrend')}</h2></div>
      <div className="card">
        <Bars values={trend.map((m) => m.earned)} labels={trend.map((m) => fmtMonth(lang, m.ym))} height={170} format={inr} />
      </div>

      <div className="section-title"><h2>{t('paymentStatus')}</h2></div>
      <div className="card row">
        <Donut parts={[{ value: T.received, color: 'var(--forest)' }, { value: T.pending, color: 'var(--sage-300)' }]} center={<><small className="muted">{t('earned')}</small><b className="num">{inr(T.earned)}</b></>} />
        <div className="legend">
          <div><i style={{ background: 'var(--forest)' }} />{t('receivedL')} ({pct}%)<b className="num">{inr(T.received)}</b></div>
          <div><i style={{ background: 'var(--sage-300)' }} />{t('pendingL')} ({100 - pct}%)<b className="num">{inr(T.pending)}</b></div>
        </div>
      </div>

      <div className="section-title"><h2>{t('highlights')}</h2></div>
      <div className="card" style={{ padding: '4px 16px' }}>
        <Row icon="calendar" label={t('workDays')}>{T.days}</Row>
        <Row icon="clock" label={t('totalHours')}>{T.hours} {t('hoursU')}</Row>
        <Row icon="home" label={t('homesWorked')}>{T.households}</Row>
        <Row icon="rupee" label={t('avgPerDay')}>{inr(T.days ? T.earned / T.days : 0)}</Row>
      </div>

      <div className="section-title"><h2>{t('byHousehold')}</h2></div>
      {hhRows.length === 0 && <p className="empty">{t('noRecords')}</p>}
      {hhRows.map(([id, v]) => (
        <Link key={id} href={`/history?h=${id}`} className="list-card">
          <span className="ic"><Icon name="home" /></span>
          <span className="grow">
            <span className="title">{hhName(lang, data.households.find((h) => h.id === id))}</span>
            <span className="meta">{t('receivedL')} {inr(v.received)}</span>
          </span>
          <span style={{ textAlign: 'right' }}>
            <StatusPill status={v.received >= v.earned ? 'paid' : v.received > 0 ? 'partial' : 'pending'} />
            <span className="amount" style={{ display: 'block', marginTop: 4 }}>{inr(v.earned)}</span>
          </span>
        </Link>
      ))}
    </Screen>
  );
}
