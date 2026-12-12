'use client';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Donut, PageTitle, Screen, Sheet } from '@/components/ui';
import { useStore } from '@/lib/store';
import { fmtDate, fmtMonth, hhName } from '@/lib/i18n';
import { addDays, inMonth, inr, monthKey, pendingByHousehold, todayYmd, totals, uid, ymd, type Reminder } from '@/lib/data';

const MSG = {
  te: (name: string, amt: string, month: string) => `నమస్తే ${name} గారు, ${month} నెలకు సంబంధించిన ${amt} చెల్లింపు ఇంకా అందలేదు. దయచేసి వీలైనంత త్వరగా చెల్లించగలరా? ధన్యవాదాలు.`,
  hi: (name: string, amt: string, month: string) => `नमस्ते ${name} जी, ${month} महीने का ${amt} भुगतान अभी तक नहीं मिला है. कृपया जल्दी भुगतान कर दें. धन्यवाद.`,
  en: (name: string, amt: string, month: string) => `Namaste ${name}, the payment of ${amt} for ${month} is still pending. Could you please pay at the earliest? Thank you.`,
};

export default function Reminders() {
  const { data, t, lang, update, saveReminder, deleteReminder } = useStore();
  const [follow, setFollow] = useState<{ householdId: string; amount: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState<Reminder | null>(null);
  const [toast, setToast] = useState('');
  const pending = pendingByHousehold(data.records);
  const total = pending.reduce((a, b) => a + b.amount, 0);
  const month = totals(inMonth(data.records, monthKey(todayYmd())));
  const hh = (id: string) => data.households.find((h) => h.id === id);
  const flash = (s: string) => { setToast(s); setTimeout(() => setToast(''), 1800); };

  function openFollow(householdId: string, amount: number) {
    const h = hh(householdId);
    setMsg(MSG[lang](h?.names[lang] || h?.names.en || '', inr(amount), fmtMonth(lang, monthKey(todayYmd()), 'long')));
    setFollow({ householdId, amount });
  }

  function markPaid(householdId: string) {
    update((d) => ({ ...d, records: d.records.map((r) => (r.householdId === householdId && r.paymentStatus !== 'paid' ? { ...r, receivedPay: r.expectedPay, paymentStatus: 'paid' } : r)) }));
    setFollow(null);
  }

  const reminders = [...data.reminders].sort((a, b) => Number(a.done) - Number(b.done) || a.dueDate.localeCompare(b.dueDate));

  return (
    <Screen>
      <PageTitle title={t('reminders')} sub={t('remindersSub')} art="bell" />
      <div className="card row">
        <Donut parts={[{ value: month.received, color: 'var(--forest)' }, { value: total, color: 'var(--terracotta)' }]} center={<><small className="muted">{t('totalPending')}</small><b className="num terra">{inr(total)}</b></>} />
        <div className="legend">
          <div><i style={{ background: 'var(--forest)' }} />{t('receivedL')} ({t('thisMonth')})<b className="num">{inr(month.received)}</b></div>
          <div><i style={{ background: 'var(--terracotta)' }} />{t('totalPending')}<b className="num">{inr(total)}</b></div>
        </div>
      </div>

      <div className="section-title"><h2>{t('pendingL')} ({pending.length})</h2></div>
      {pending.length === 0 && <p className="empty">{t('noPending')}</p>}
      {pending.map((p) => (
        <button key={p.householdId} className="list-card" onClick={() => openFollow(p.householdId, p.amount)}>
          <span className="ic warm"><Icon name="home" /></span>
          <span className="grow">
            <span className="title">{hhName(lang, hh(p.householdId))}</span>
            <span className="meta">{fmtDate(lang, p.since)} {t('dueSince')} · {p.count} {t('records')}</span>
          </span>
          <span className="pill pill-pending">{inr(p.amount)}</span>
          <Icon name="right" className="chev" />
        </button>
      ))}

      <div className="section-title"><h2>{t('myReminders')}</h2></div>
      {reminders.length === 0 && <p className="empty">—</p>}
      {reminders.map((r) => {
        const overdue = !r.done && r.dueDate < todayYmd();
        return (
          <div key={r.id} className="list-card" style={r.done ? { opacity: 0.6 } : undefined}>
            <span className={`ic ${overdue ? 'warm' : ''}`}><Icon name="bell" /></span>
            <span className="grow">
              <span className="title">{hhName(lang, hh(r.householdId))}{r.amount ? ` · ${inr(r.amount)}` : ''}</span>
              <span className="meta">{fmtDate(lang, r.dueDate)} · {r.time} · {t(r.repeat)}{overdue && <span className="pill pill-pending">{t('overdue')}</span>}</span>
              {r.note && <span className="meta">{r.note}</span>}
            </span>
            <button className="icon-btn" aria-label={t('done')} aria-pressed={r.done} onClick={() => saveReminder({ ...r, done: !r.done })}><Icon name="check" /></button>
            <button className="icon-btn" aria-label={t('delete')} onClick={() => deleteReminder(r.id)}><Icon name="trash" size={20} /></button>
          </div>
        );
      })}
      <button className="btn btn-primary block mt" onClick={() => setForm({ id: 'rm-' + uid(), householdId: pending[0]?.householdId ?? data.households[0]?.id ?? '', amount: pending[0]?.amount ?? 0, dueDate: ymd(addDays(new Date(), 3)), repeat: 'once', time: '09:00', note: '', done: false })}>
        <Icon name="plus" />{t('addReminder')}
      </button>
      <p className="disclaimer mt"><Icon name="shield" size={18} />{t('remindersSub')}</p>

      {follow && (
        <Sheet title={t('followUp')} onClose={() => setFollow(null)}>
          <div className="card row">
            <span className="ic warm"><Icon name="home" /></span>
            <div style={{ flex: 1 }}><b>{hhName(lang, hh(follow.householdId))}</b></div>
            <span className="pill pill-pending">{inr(follow.amount)}</span>
          </div>
          <p className="muted mt">{t('followUpTips')}</p>
          <label className="field mt"><span><Icon name="pen" size={16} /> {t('messageDraft')}</span><textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={4} /></label>
          <div className="stack-btns">
            <button className="btn btn-soft block" onClick={async () => { await navigator.clipboard?.writeText(msg); flash(t('copied')); }}><Icon name="copy" />{t('copyMsg')}</button>
            <a className="btn btn-soft block" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer"><Icon name="chat" />{t('openWhatsapp')}</a>
            <button className="btn btn-soft block" onClick={() => { setForm({ id: 'rm-' + uid(), householdId: follow.householdId, amount: follow.amount, dueDate: ymd(addDays(new Date(), 3)), repeat: 'once', time: '09:00', note: '', done: false }); setFollow(null); }}><Icon name="bell" />{t('addReminder')}</button>
            <button className="btn btn-primary block" onClick={() => markPaid(follow.householdId)}><Icon name="check" />{t('markPaid')}</button>
          </div>
        </Sheet>
      )}

      {form && (
        <Sheet title={t('addReminder')} onClose={() => setForm(null)}>
          <label className="field"><span>{t('household')} *</span>
            <select value={form.householdId} onChange={(e) => setForm({ ...form, householdId: e.target.value })}>
              {data.households.map((h) => <option key={h.id} value={h.id}>{hhName(lang, h)}</option>)}
            </select>
          </label>
          <div className="field-row">
            <label className="field"><span>{t('amount')} (₹)</span><input type="number" min="0" value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} /></label>
            <label className="field"><span>{t('dueDate')} *</span><input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></label>
          </div>
          <div className="field"><span>{t('repeat')}</span>
            <div className="chips">{(['once', 'weekly', 'monthly'] as const).map((r) => <button key={r} className="chip" aria-pressed={form.repeat === r} onClick={() => setForm({ ...form, repeat: r })}>{t(r)}</button>)}</div>
          </div>
          <label className="field"><span>{t('time')}</span><input type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></label>
          <label className="field"><span>{t('notes')}</span><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
          <button className="btn btn-primary block" disabled={!form.householdId || !form.dueDate} onClick={() => { saveReminder(form); setForm(null); flash('✓'); }}><Icon name="check" />{t('save')}</button>
        </Sheet>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </Screen>
  );
}
