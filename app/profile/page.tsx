'use client';
import { SetPasswordCard, SpaceNote } from '@/lib/mk';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Avatar, Screen, Sheet, Toggle } from '@/components/ui';
import { useStore } from '@/lib/store';
import { dutyLabel, LANGS } from '@/lib/i18n';
import { DUTIES, inr, totals, type AppData, type Profile } from '@/lib/data';

export default function ProfilePage() {
  const { data, t, lang, setSettings, setProfile, resetDemo, clearAll, services, update, account } = useStore();
  const accountAction = async (path: string, method: string) => { const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : '{}' }); return r.ok ? r.json() : Promise.reject(new Error()); };
  const exportAccount = async () => { try { const d = await accountAction('/api/market/export', 'GET'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = 'kaamsakshi-account-export.json'; a.click(); URL.revokeObjectURL(a.href); } catch { setToast(t('restoreBad')); } };
  const signOut = async () => { await accountAction('/api/auth/logout', 'POST').catch(() => {}); window.location.href = '/'; };
  const deleteAccount = async () => { if (!confirm('Delete your KaamSakshi account and all its records? This cannot be undone.')) return; await accountAction('/api/market/me', 'DELETE').catch(() => {}); window.location.href = '/'; };
  const [toast, setToast] = useState('');
  const router = useRouter();
  const [edit, setEdit] = useState<Profile | null>(null);
  const [info, setInfo] = useState<'help' | 'about' | null>(null);
  const p = data.profile;
  const s = data.settings;
  const T = totals(data.records);
  const years = new Date().getFullYear() - p.workingSince;

  function exportData() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `kaamsakshi-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function restoreData(file: File) {
    try {
      const d = JSON.parse(await file.text()) as AppData;
      const valid = d && d.version === 1 && ['households', 'records', 'agreements', 'reminders'].every((k) => Array.isArray((d as unknown as Record<string, unknown>)[k])) && d.profile && d.settings
        && d.records.every((r) => typeof r.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && typeof r.expectedPay === 'number');
      if (!valid) throw new Error('invalid');
      if (!confirm(t('restoreConfirm'))) return;
      update(() => ({ ...d, settings: { ...d.settings, onboarded: true } }));
      setToast(t('restoreDone'));
    } catch {
      setToast(t('restoreBad'));
    }
    setTimeout(() => setToast(''), 2200);
  }

  return (
    <Screen>
      <section className="prof-head">
        <Avatar size={92} />
        <div style={{ flex: 1 }}>
          <h1 style={{ fontSize: '1.6em' }}>{p.name[lang] || p.name.en || t('myProfile')}</h1>
          <p className="muted"><Icon name="home" size={14} /> {p.area || '—'}</p>
          <p className="muted"><Icon name="phone" size={14} /> {p.phone || '—'}</p>
        </div>
        <button className="icon-btn" style={{ background: 'var(--sage-100)', color: 'var(--forest)', alignSelf: 'flex-start' }} onClick={() => setEdit({ ...p, name: { ...p.name } })} aria-label={t('edit')}><Icon name="pen" size={18} /></button>
      </section>

      <div className="card prof-stats">
        <div><Icon name="calendar" className="green" /><b className="num">{years}</b><small>{t('experience')}</small></div>
        <div><Icon name="home" className="green" /><b className="num">{T.households}</b><small>{t('homes')}</small></div>
        <div><Icon name="clock" className="green" /><b className="num">{T.hours.toLocaleString('en-IN')}</b><small>{t('hoursU')}</small></div>
        <div><Icon name="coins" className="green" /><b className="num">{inr(T.earned)}</b><small>{t('earned')}</small></div>
      </div>

      <div className="section-title"><h2>{t('skills')}</h2></div>
      <div className="chips">
        {DUTIES.filter((d) => d !== 'other').map((d) => {
          const on = p.skills.includes(d);
          return <button key={d} className="chip" aria-pressed={on} onClick={() => setProfile({ skills: on ? p.skills.filter((x) => x !== d) : [...p.skills, d] })}>{on && <Icon name="check" size={14} />}{dutyLabel(lang, d)}</button>;
        })}
      </div>

      <div className="section-title" id="settings"><h2>{t('settings')}</h2></div>
      <div className="card set-list">
        <div className="set-row"><span className="ic"><Icon name="globe" size={20} /></span><span className="grow">{t('language')}</span>
          <select className="input" style={{ width: 'auto', minHeight: 42 }} value={s.lang} onChange={(e) => setSettings({ lang: e.target.value as typeof s.lang })} aria-label={t('language')}>
            {LANGS.map((l) => <option key={l.id} value={l.id}>{l.native}</option>)}
          </select>
        </div>
        <div className="set-row"><span className="ic"><Icon name="volume" size={20} /></span><span className="grow">{t('voiceReplies')}<small>{t('voiceRepliesSub')}</small></span><Toggle checked={s.voiceReplies} onChange={(v) => setSettings({ voiceReplies: v })} label={t('voiceReplies')} /></div>
        <div className="set-row"><span className="ic"><Icon name="bell" size={20} /></span><span className="grow">{t('reminderNotifs')}</span><Toggle checked={s.notifications} onChange={(v) => setSettings({ notifications: v })} label={t('reminderNotifs')} /></div>
        <div className="set-row"><span className="ic"><Icon name="search" size={20} /></span><span className="grow">{t('largeText')}</span><Toggle checked={s.textSize === 'large'} onChange={(v) => setSettings({ textSize: v ? 'large' : 'normal' })} label={t('largeText')} /></div>
        <div className="set-row"><span className="ic"><Icon name="info" size={20} /></span><span className="grow">{t('highContrast')}</span><Toggle checked={s.highContrast} onChange={(v) => setSettings({ highContrast: v })} label={t('highContrast')} /></div>
      </div>

      <div className="section-title"><h2>{t('services')}</h2></div>
      <div className="card set-list">
        {([['sttL', services?.stt], ['ttsL', services?.tts], ['llmL', services?.llm]] as const).map(([k, on]) => (
          <div key={k} className="set-row"><span className="ic"><Icon name={k === 'llmL' ? 'sparkle' : k === 'sttL' ? 'mic' : 'volume'} size={20} /></span><span className="grow">{t(k)}</span>
            <span className={`pill ${on ? 'pill-paid' : 'pill-neutral'}`}>{on ? t('connected') : t('demoFallback')}</span>
          </div>
        ))}
      </div>

      <div className="section-title" id="privacy"><h2>{t('privacy')}</h2></div>
      <div className="card tint row" style={{ alignItems: 'flex-start' }}>
        <Icon name="lock" size={32} className="green" />
        <p>{t('privacyPromise')}</p>
      </div>
      {account ? (
        <div className="card set-list mt">
          <p className="muted" style={{ padding: '8px 12px' }}>Signed in as <strong>{account.name}</strong>. Your records are saved to your KaamSakshi account and shared only with households you have confirmed arrangements with.</p>
          <Link className="set-row" href="/availability"><span className="ic"><Icon name="eye" size={20} /></span><span className="grow">What households can see</span><Icon name="right" className="muted" /></Link>
          <Link className="set-row" href="/reviews"><span className="ic"><Icon name="star" size={20} /></span><span className="grow">Reviews & feedback</span><Icon name="right" className="muted" /></Link>
          <Link className="set-row" href="/help"><span className="ic"><Icon name="shield" size={20} /></span><span className="grow">Help, trust & safety</span><Icon name="right" className="muted" /></Link>
          <Link className="set-row" href="/how-it-works"><span className="ic"><Icon name="settings" size={20} /></span><span className="grow">How KaamSakshi works</span><Icon name="right" className="muted" /></Link>
          <button className="set-row" onClick={exportAccount}><span className="ic"><Icon name="download" size={20} /></span><span className="grow">{t('exportData')}</span><Icon name="right" className="muted" /></button>
          <button className="set-row" onClick={signOut}><span className="ic"><Icon name="logout" size={20} /></span><span className="grow">Sign out</span><Icon name="right" className="muted" /></button>
          <div style={{ padding: '0 12px' }}><SetPasswordCard env={account.env} /><SpaceNote env={account.env} /></div>
          <button className="set-row danger" onClick={deleteAccount}><span className="ic warm"><Icon name="trash" size={20} /></span><span className="grow">Delete my account</span><Icon name="right" className="muted" /></button>
        </div>
      ) : (
      <div className="card set-list mt">
        <button className="set-row" onClick={exportData}><span className="ic"><Icon name="download" size={20} /></span><span className="grow">{t('exportData')}</span><Icon name="right" className="muted" /></button>
        <label className="set-row" style={{ cursor: 'pointer' }}><span className="ic"><Icon name="refresh" size={20} /></span><span className="grow">{t('restoreData')}</span><Icon name="right" className="muted" />
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) restoreData(f); e.target.value = ''; }} />
        </label>
        <button className="set-row" onClick={() => confirm(t('resetConfirm')) && resetDemo()}><span className="ic"><Icon name="refresh" size={20} /></span><span className="grow">{t('resetDemo')}</span><Icon name="right" className="muted" /></button>
        <button className="set-row danger" onClick={() => confirm(t('deleteConfirm')) && clearAll()}><span className="ic warm"><Icon name="trash" size={20} /></span><span className="grow">{t('deleteData')}</span><Icon name="right" className="muted" /></button>
      </div>
      )}

      <div className="card set-list mt">
        <button className="set-row" onClick={() => setInfo('help')}><span className="ic"><Icon name="help" size={20} /></span><span className="grow">{t('help')}</span><Icon name="right" className="muted" /></button>
        <button className="set-row" onClick={() => setInfo('about')}><span className="ic"><Icon name="info" size={20} /></span><span className="grow">{t('about')}</span><Icon name="right" className="muted" /></button>
        <button className="set-row" onClick={() => { setSettings({ onboarded: false }); router.push('/'); }}><span className="ic"><Icon name="play" size={18} /></span><span className="grow">{t('restartOnboarding')}</span><Icon name="right" className="muted" /></button>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}
      {info && <Sheet title={t(info)} onClose={() => setInfo(null)}><p>{t(info === 'help' ? 'helpText' : 'aboutText')}</p></Sheet>}

      {edit && (
        <Sheet title={t('personal')} onClose={() => setEdit(null)}>
          <label className="field"><span>{t('name')}</span><input value={edit.name[lang]} onChange={(e) => setEdit({ ...edit, name: { ...edit.name, [lang]: e.target.value } })} /></label>
          <label className="field"><span>{t('phone')}</span><input type="tel" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></label>
          <label className="field"><span>{t('area')}</span><input value={edit.area} onChange={(e) => setEdit({ ...edit, area: e.target.value })} /></label>
          <label className="field"><span>{t('workingSince')}</span><input type="number" min="1970" max={new Date().getFullYear()} value={edit.workingSince} onChange={(e) => setEdit({ ...edit, workingSince: Number(e.target.value) })} /></label>
          <div className="field"><span>{t('languagesL')}</span>
            <div className="chips">{LANGS.map((l) => { const on = edit.languages.includes(l.id); return <button key={l.id} className="chip" aria-pressed={on} onClick={() => setEdit({ ...edit, languages: on ? edit.languages.filter((x) => x !== l.id) : [...edit.languages, l.id] })}>{l.native}</button>; })}</div>
          </div>
          <button className="btn btn-primary block" onClick={() => { setProfile(edit); setEdit(null); }}><Icon name="check" />{t('save')}</button>
        </Sheet>
      )}
      <style>{`
        .prof-head { display: flex; align-items: center; gap: 14px; margin: 8px 0 16px; }
        .prof-stats { display: grid; grid-template-columns: repeat(4, 1fr); padding: 14px 6px; }
        .prof-stats > div { display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; border-right: 1px solid var(--line); padding: 0 4px; }
        .prof-stats > div:last-child { border-right: 0; }
        .prof-stats b { font-size: 1.05em; }
        .prof-stats small { color: var(--muted); font-size: .75em; }
        .set-list { padding: 4px 14px; }
        .set-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 60px; padding: 8px 0; border-bottom: 1px solid var(--line); text-align: left; font-weight: 600; }
        .set-row:last-child { border-bottom: 0; }
        .set-row .grow { flex: 1; }
        .set-row small { display: block; font-weight: 400; color: var(--muted); font-size: .82em; }
        .set-row.danger { color: #a2321a; }
      `}</style>
    </Screen>
  );
}
