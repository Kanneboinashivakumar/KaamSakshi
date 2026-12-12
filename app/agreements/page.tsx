'use client';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { PageTitle, Row, Screen, Segmented } from '@/components/ui';
import { useStore } from '@/lib/store';
import { dutyLabel, fmtDate, hhName, weekdayShort } from '@/lib/i18n';
import { DUTIES, inr, todayYmd, uid, type Agreement } from '@/lib/data';

type View = { mode: 'list' } | { mode: 'form'; a: Agreement; employer: string } | { mode: 'detail'; id: string };
const DAYS = [1, 2, 3, 4, 5, 6, 0];

export default function Agreements() {
  const { data, t, lang, saveAgreement, upsertHousehold } = useStore();
  const [view, setView] = useState<View>({ mode: 'list' });
  const [filter, setFilter] = useState<'all' | 'active' | 'ended'>('all');
  const name = (id: string) => hhName(lang, data.households.find((h) => h.id === id));

  if (view.mode === 'form') {
    const a = view.a;
    const set = (p: Partial<Agreement>) => setView({ ...view, a: { ...a, ...p } });
    const valid = (a.householdId || view.employer.trim()) && a.duties.length && a.days.length && a.monthlySalary > 0 && a.startDate;
    return (
      <Screen back={false} right={<button className="icon-btn" onClick={() => setView({ mode: 'list' })} aria-label={t('close')}><Icon name="x" /></button>}>
        <PageTitle title={data.agreements.some((x) => x.id === a.id) ? t('edit') : t('newAgreement')} sub={t('agreementsSub')} />
        <div className="card">
          <label className="field"><span>{t('household')} *</span>
            <select value={a.householdId} onChange={(e) => set({ householdId: e.target.value })}>
              <option value="">{t('newHousehold')}</option>
              {data.households.map((h) => <option key={h.id} value={h.id}>{hhName(lang, h)}</option>)}
            </select>
          </label>
          {!a.householdId && <label className="field"><span>{t('employerName')} *</span><input value={view.employer} onChange={(e) => setView({ ...view, employer: e.target.value })} /></label>}
          <div className="field"><span>{t('duties')} *</span>
            <div className="chips">{DUTIES.map((d) => { const on = a.duties.includes(d); return <button key={d} className="chip" aria-pressed={on} onClick={() => set({ duties: on ? a.duties.filter((x) => x !== d) : [...a.duties, d] })}>{on && <Icon name="check" size={14} />}{dutyLabel(lang, d)}</button>; })}</div>
          </div>
          <div className="field-row">
            <label className="field"><span>{t('workTime')} *</span><input type="time" value={a.startTime} onChange={(e) => set({ startTime: e.target.value })} /></label>
            <label className="field"><span>&nbsp;</span><input type="time" value={a.endTime} onChange={(e) => set({ endTime: e.target.value })} aria-label="End time" /></label>
          </div>
          <div className="field"><span>{t('workDaysL')} *</span>
            <div className="chips">{DAYS.map((d) => { const on = a.days.includes(d); return <button key={d} className="chip" aria-pressed={on} onClick={() => set({ days: on ? a.days.filter((x) => x !== d) : [...a.days, d] })}>{on && <Icon name="check" size={14} />}{weekdayShort(lang, d)}</button>; })}</div>
          </div>
          <div className="field-row">
            <label className="field"><span>{t('monthlySalary')} (₹) *</span><input type="number" inputMode="numeric" min="0" value={a.monthlySalary || ''} onChange={(e) => set({ monthlySalary: Number(e.target.value) })} /></label>
            <label className="field"><span>{t('startDate')} *</span><input type="date" value={a.startDate} onChange={(e) => set({ startDate: e.target.value })} /></label>
          </div>
          <label className="field"><span>{t('ackLabel')}</span>
            <select value={a.acknowledgement} onChange={(e) => set({ acknowledgement: e.target.value as Agreement['acknowledgement'] })}>
              <option value="worker_recorded">{t('ackWorker')}</option>
              <option value="employer_acknowledged">{t('ackEmployer')}</option>
            </select>
          </label>
          <label className="field"><span>{t('notes')}</span><textarea value={a.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
        </div>
        <button className="btn btn-primary block mt" disabled={!valid} onClick={() => {
          const householdId = a.householdId || upsertHousehold(view.employer);
          saveAgreement({ ...a, householdId, demo: false });
          setView({ mode: 'detail', id: a.id });
        }}><Icon name="check" />{t('save')}</button>
      </Screen>
    );
  }

  if (view.mode === 'detail') {
    const a = data.agreements.find((x) => x.id === view.id);
    if (!a) { setView({ mode: 'list' }); return null; }
    return (
      <Screen back={false} right={<button className="icon-btn" onClick={() => setView({ mode: 'list' })} aria-label={t('close')}><Icon name="x" /></button>}>
        <PageTitle title={t('agreements')} />
        <div className="card">
          <div className="row between">
            <div className="row"><span className="ic lg"><Icon name="home" /></span><div><h2>{name(a.householdId)}</h2><p className="muted">{a.duties.map((d) => dutyLabel(lang, d)).join(', ')}</p></div></div>
            <span className={`pill ${a.status === 'active' ? 'pill-paid' : 'pill-neutral'}`}>{t(a.status)}</span>
          </div>
          <div className="mt-sm">
            <Row icon="calendar" label={t('startDate')}>{fmtDate(lang, a.startDate)}</Row>
            <Row icon="calendar" label={t('endDate')}>{a.endDate ? fmtDate(lang, a.endDate) : t('ongoing')}</Row>
            <Row icon="clock" label={t('workTime')}>{a.startTime} – {a.endTime}</Row>
            <Row icon="list" label={t('workDaysL')}>{DAYS.filter((d) => a.days.includes(d)).map((d) => weekdayShort(lang, d)).join(', ')}</Row>
            <Row icon="rupee" label={t('monthlySalary')}>{inr(a.monthlySalary)}</Row>
            {a.notes && <Row icon="file" label={t('notes')}>{a.notes}</Row>}
          </div>
        </div>
        <p className={`disclaimer mt`} style={a.acknowledgement === 'employer_acknowledged' ? { background: 'var(--sage-50)', borderColor: 'var(--sage-200)', color: 'var(--forest)' } : undefined}>
          <Icon name={a.acknowledgement === 'employer_acknowledged' ? 'handshake' : 'pen'} size={18} />
          {a.acknowledgement === 'employer_acknowledged' ? t('ackEmployer') : t('ackWorker')}
        </p>
        <div className="grid-3 mt">
          <button className="btn btn-soft" style={{ flexDirection: 'column', gap: 4 }} onClick={() => setView({ mode: 'form', a: { ...a }, employer: '' })}><Icon name="pen" />{t('edit')}</button>
          <button className="btn btn-soft" style={{ flexDirection: 'column', gap: 4 }} disabled={a.status === 'ended'} onClick={() => saveAgreement({ ...a, status: 'ended', endDate: todayYmd() })}><Icon name="calendar" />{t('endAgreement')}</button>
          <button className="btn btn-primary" style={{ flexDirection: 'column', gap: 4 }} onClick={() => window.print()}><Icon name="share" />PDF</button>
        </div>
      </Screen>
    );
  }

  const list = data.agreements.filter((a) => filter === 'all' || a.status === filter);
  const n = (s: string) => data.agreements.filter((a) => a.status === s).length;
  return (
    <Screen>
      <PageTitle title={t('agreements')} sub={t('agreementsSub')} art="handshake" />
      <button className="btn btn-primary block" onClick={() => setView({ mode: 'form', employer: '', a: { id: 'a-' + uid(), householdId: '', duties: [], days: [1, 2, 3, 4, 5], startTime: '09:00', endTime: '13:00', monthlySalary: 0, startDate: todayYmd(), notes: '', status: 'active', acknowledgement: 'worker_recorded' } })}>
        <Icon name="plus" />{t('newAgreement')}
      </button>
      <div className="mt"><Segmented label={t('agreements')} value={filter} onChange={setFilter} options={[{ id: 'all', label: `${t('all')} (${data.agreements.length})` }, { id: 'active', label: `${t('active')} (${n('active')})` }, { id: 'ended', label: `${t('ended')} (${n('ended')})` }]} /></div>
      <div className="mt">
        {list.length === 0 && <p className="empty">{t('noRecords')}</p>}
        {list.map((a) => (
          <button key={a.id} className="list-card" onClick={() => setView({ mode: 'detail', id: a.id })}>
            <span className="ic"><Icon name="home" /></span>
            <span className="grow">
              <span className="title">{name(a.householdId)}</span>
              <span className="meta">{a.duties.map((d) => dutyLabel(lang, d)).join(', ')} · {inr(a.monthlySalary)} {t('perMonth')}</span>
            </span>
            <span className={`pill ${a.status === 'active' ? 'pill-paid' : 'pill-neutral'}`}>{a.status === 'active' ? <Icon name="check" size={14} /> : null}{t(a.status)}</span>
            <Icon name="right" className="chev" />
          </button>
        ))}
      </div>
      <div className="card tint mt row" style={{ alignItems: 'flex-start' }}>
        <Icon name="shield" size={28} className="green" />
        <div><b>{t('whyAgreement')}</b><p className="muted">{t('whyAgreementText')}</p></div>
      </div>
    </Screen>
  );
}
