'use client';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { PageTitle, Row, Screen, StatusPill } from '@/components/ui';
import { useStore } from '@/lib/store';
import { dutyLabel, fmtDate, hhName, LOCALE } from '@/lib/i18n';
import { DUTIES, inr, statusFor, todayYmd, type WorkRecord } from '@/lib/data';

export default function RecordDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, t, lang, saveRecord, deleteRecord } = useStore();
  const rec = data.records.find((r) => r.id === id);
  const [edit, setEdit] = useState<WorkRecord | null>(null);

  if (!rec) return <Screen back="/history"><p className="empty">{t('noRecords')}</p></Screen>;
  const h = data.households.find((x) => x.id === rec.householdId);

  if (edit) {
    const set = (p: Partial<WorkRecord>) => setEdit({ ...edit, ...p });
    return (
      <Screen back>
        <PageTitle title={t('editDetails')} />
        <div className="card">
          <label className="field"><span>{t('date')}</span><input type="date" max={todayYmd()} value={edit.date} onChange={(e) => set({ date: e.target.value })} /></label>
          <label className="field"><span>{t('household')}</span>
            <select value={edit.householdId} onChange={(e) => set({ householdId: e.target.value })}>
              {data.households.map((x) => <option key={x.id} value={x.id}>{hhName(lang, x)}</option>)}
            </select>
          </label>
          <div className="field"><span>{t('duties')}</span>
            <div className="chips">{DUTIES.map((d) => {
              const on = edit.duties.includes(d);
              return <button key={d} className="chip" aria-pressed={on} onClick={() => set({ duties: on ? edit.duties.filter((x) => x !== d) : [...edit.duties, d] })}>{dutyLabel(lang, d)}</button>;
            })}</div>
          </div>
          <label className="field"><span>{t('hours')}</span><input type="number" min="0.5" step="0.5" max="24" value={edit.hours} onChange={(e) => set({ hours: Number(e.target.value) })} /></label>
          <div className="field-row">
            <label className="field"><span>{t('expectedPay')} (₹)</span><input type="number" min="0" value={edit.expectedPay} onChange={(e) => set({ expectedPay: Number(e.target.value) })} /></label>
            <label className="field"><span>{t('receivedPay')} (₹)</span><input type="number" min="0" value={edit.receivedPay} onChange={(e) => set({ receivedPay: Number(e.target.value) })} /></label>
          </div>
          <label className="field"><span>{t('notes')}</span><textarea value={edit.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
        </div>
        <div className="btn-row mt">
          <button className="btn btn-soft" onClick={() => setEdit(null)}>{t('cancel')}</button>
          <button className="btn btn-primary" disabled={!edit.date || !(edit.hours > 0) || !edit.duties.length} onClick={() => {
            saveRecord({ ...edit, paymentStatus: statusFor(edit.expectedPay, edit.receivedPay), confirmedAt: new Date().toISOString(), demo: false });
            setEdit(null);
          }}><Icon name="check" />{t('save')}</button>
        </div>
      </Screen>
    );
  }

  return (
    <Screen back>
      <PageTitle title={t('workDetails')} />
      <div className="card row">
        <span className="ic lg"><Icon name="home" /></span>
        <div className="grow" style={{ flex: 1 }}>
          <h2>{hhName(lang, h)}</h2>
          <p className="muted">{rec.duties.map((d) => dutyLabel(lang, d)).join(', ')}</p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <StatusPill status={rec.paymentStatus} />
          <div className="big-amount" style={{ fontSize: '1.6em', marginTop: 4 }}>{inr(rec.expectedPay)}</div>
        </div>
      </div>
      <div className="card mt" style={{ padding: '4px 16px' }}>
        <Row icon="calendar" label={t('date')}>{fmtDate(lang, rec.date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</Row>
        <Row icon="clock" label={t('hours')}>{rec.hours} {t('hoursU')}</Row>
        <Row icon="list" label={t('duties')}>
          <span className="chips" style={{ justifyContent: 'flex-end' }}>{rec.duties.map((d) => <span key={d} className="pill pill-paid">{dutyLabel(lang, d)}</span>)}</span>
        </Row>
        <Row icon="rupee" label={t('expectedPay')}>{inr(rec.expectedPay)}</Row>
        <Row icon="coins" label={t('receivedPay')}>{inr(rec.receivedPay)}</Row>
        {rec.notes && <Row icon="file" label={t('notes')}>{rec.notes}</Row>}
        <Row icon={rec.source === 'voice' ? 'mic' : 'keyboard'} label={t('source')}>{t(rec.source === 'voice' ? 'navVoice' : 'typeInstead')}{rec.confidence != null ? ` · ${Math.round(rec.confidence * 100)}%` : ''}</Row>
        <Row icon="check" label={t('confirmedOn')}>{new Date(rec.confirmedAt).toLocaleString(LOCALE[lang], { dateStyle: 'medium', timeStyle: 'short' })}</Row>
      </div>
      {rec.transcript && <div className="card tint mt"><small className="muted">{t('youSaid')}</small><p style={{ fontStyle: 'italic' }}>“{rec.transcript}”</p></div>}
      <div className="stack-btns mt">
        {rec.paymentStatus !== 'paid' && (
          <button className="btn btn-primary block" onClick={() => saveRecord({ ...rec, receivedPay: rec.expectedPay, paymentStatus: 'paid' })}><Icon name="check" />{t('markPaid')}</button>
        )}
        <button className="btn btn-soft block" onClick={() => setEdit({ ...rec })}><Icon name="pen" />{t('editDetails')}</button>
        <button className="btn btn-danger block" onClick={() => { if (confirm(t('confirmDelete'))) { deleteRecord(rec.id); router.replace('/history'); } }}><Icon name="trash" />{t('delete')}</button>
      </div>
    </Screen>
  );
}
