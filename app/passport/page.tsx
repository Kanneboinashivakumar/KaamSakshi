'use client';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Avatar, PageTitle, Row, Screen } from '@/components/ui';
import { useStore } from '@/lib/store';
import { dutyLabel, fmtDate, LANGS } from '@/lib/i18n';
import { totals } from '@/lib/data';

export default function Passport() {
  const { data, t, lang } = useStore();
  const [toast, setToast] = useState('');
  const T = totals(data.records);
  const p = data.profile;
  const years = new Date().getFullYear() - p.workingSince;
  const first = data.records.at(-1)?.date;
  const name = p.name[lang] || p.name.en;
  const dutyCounts = new Map<string, number>();
  data.records.forEach((r) => r.duties.forEach((d) => dutyCounts.set(d, (dutyCounts.get(d) ?? 0) + 1)));

  const summary = [
    `KaamSakshi — ${t('passport')} (${t('workerRecorded')})`,
    `${t('name')}: ${name}`,
    `${t('area')}: ${p.area}`,
    `${t('experience')}: ${years} ${t('years')}`,
    `${t('skills')}: ${p.skills.map((s) => dutyLabel(lang, s)).join(', ')}`,
    `${t('totalRecords')}: ${T.count} · ${t('totalHours')}: ${T.hours} · ${t('homesWorked')}: ${T.households}`,
    first ? `${t('since')}: ${fmtDate(lang, first)}` : '',
    t('passportNote'),
  ].filter(Boolean).join('\n');

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'KaamSakshi', text: summary });
      else { await navigator.clipboard.writeText(summary); setToast(t('copied')); setTimeout(() => setToast(''), 1800); }
    } catch { /* user cancelled */ }
  }

  return (
    <Screen>
      <PageTitle title={t('passport')} sub={t('passportSub')} />
      <article className="pass-card">
        <div className="pass-head">
          <span className="pass-brand"><Icon name="wave" size={18} /> KaamSakshi · Work Identity</span>
          <span className="pill pill-neutral">{t('workerRecorded')}</span>
        </div>
        <div className="row mt">
          <Avatar size={84} />
          <div>
            <h2 style={{ fontSize: '1.5em' }}>{name || '—'}</h2>
            <p className="muted"><Icon name="home" size={14} /> {p.area || '—'}</p>
            <p className="muted"><Icon name="globe" size={14} /> {p.languages.map((l) => LANGS.find((x) => x.id === l)?.native).join(', ')}</p>
          </div>
        </div>
        <div className="grid-3 mt">
          <div className="pstat"><b className="num">{years}</b><small>{t('experience')} ({t('years')})</small></div>
          <div className="pstat"><b className="num">{T.hours.toLocaleString('en-IN')}</b><small>{t('totalHours')}</small></div>
          <div className="pstat"><b className="num">{T.households}</b><small>{t('homesWorked')}</small></div>
        </div>
      </article>

      <div className="section-title"><h2>{t('skills')}</h2></div>
      <div className="chips">
        {p.skills.map((s) => <span key={s} className="chip"><Icon name="check" size={14} className="green" />{dutyLabel(lang, s)}{dutyCounts.get(s) ? <small className="muted"> · {dutyCounts.get(s)}</small> : null}</span>)}
      </div>

      <div className="section-title"><h2>{t('historySub')}</h2></div>
      <div className="card" style={{ padding: '4px 16px' }}>
        <Row icon="file" label={t('totalRecords')}>{T.count}</Row>
        <Row icon="calendar" label={t('workDays')}>{T.days}</Row>
        <Row icon="clock" label={t('totalHours')}>{T.hours}</Row>
        {first && <Row icon="trend" label={t('since')}>{fmtDate(lang, first)}</Row>}
      </div>

      <p className="disclaimer mt"><Icon name="info" size={18} />{t('passportNote')}</p>

      <div className="btn-row mt no-print">
        <button className="btn btn-soft" onClick={() => window.print()}><Icon name="download" />{t('printPdf')}</button>
        <button className="btn btn-primary" onClick={share}><Icon name="share" />{t('share')}</button>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
      <style>{`
        .pass-card { position: relative; overflow: hidden; padding: 18px; border-radius: 24px; color: var(--ink); background: linear-gradient(150deg, #fffdf7 0%, #f1f5e8 60%, #e3edd6 100%); border: 1px solid var(--sage-200); box-shadow: var(--shadow); }
        .pass-card::after { content: ''; position: absolute; right: -40px; top: -40px; width: 160px; height: 160px; border-radius: 50%; background: radial-gradient(circle, rgba(169,201,154,.35), transparent 70%); }
        .pass-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
        .pass-brand { display: inline-flex; gap: 6px; align-items: center; color: var(--forest); font-weight: 700; font-size: .9em; }
        .pstat { text-align: center; padding: 10px 4px; border-radius: 14px; background: rgba(255,253,248,.8); }
        .pstat b { display: block; font-size: 1.35em; color: var(--forest); }
        .pstat small { color: var(--muted); font-size: .75em; line-height: 1.2; display: block; }
      `}</style>
    </Screen>
  );
}
