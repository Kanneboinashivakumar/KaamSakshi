'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { PageTitle, Screen } from '@/components/ui';
import { speak, stopSpeaking, useStore } from '@/lib/store';
import { startRecording, transcribe, type Recording } from '@/lib/audio';
import { useVoice } from '@/components/kit';
import type { Key } from '@/lib/i18n';

interface Msg { q: string; a?: string; highlight?: { label: string; value: string } | null; provider?: string }

export default function Ask() {
  const { t, lang, data, account, services, accountChecked } = useStore();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState<Recording | null>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  // Without Gnani STT, fall back to the browser's own speech recognition (Chrome/Edge/Android) instead of a dead end.
  const bvoice = useVoice((txt) => ask(txt));
  const listening = !!rec || bvoice.state === 'listening';

  // A question passed in the link (e.g. from the voice screen) is answered once we know which records to use.
  useEffect(() => {
    if (!accountChecked) return;
    const q = new URLSearchParams(window.location.search).get('q');
    if (q) { window.history.replaceState(null, '', '/ask'); ask(q); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountChecked]);
  useEffect(() => () => stopSpeaking(), []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs]);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setInput('');
    setNote('');
    setBusy(true);
    setMsgs((m) => [...m, { q }]);
    let ans: Msg;
    try {
      if (account) {
        // Signed in: answered on the server from this account's saved records only; totals are computed, not generated.
        const res = await fetch('/api/market/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: q, lang }) });
        const j = await res.json();
        if (!res.ok || !j.answer) throw new Error('records');
        ans = { q, a: j.answer, highlight: j.highlight, provider: 'your account records' };
      } else {
        const res = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'ask', lang, text: q, data }) });
        const j = await res.json();
        if (!j.answer) throw new Error();
        ans = { q, a: j.answer, highlight: j.highlight, provider: j.provider === 'gemini' ? 'Gemini' : 'rules' };
      }
    } catch {
      if (account) ans = { q, a: 'Your records could not be loaded right now, so I can’t answer safely. Please check your connection and try again.', provider: 'error' };
      else { const { answerFallback } = await import('@/lib/fallback'); ans = { q, ...answerFallback(q, data, lang), provider: 'rules (offline)' }; }
    }
    setMsgs((m) => [...m.slice(0, -1), ans]);
    setBusy(false);
    if (data.settings.voiceReplies && ans.a) speak(ans.a, lang);
  }

  async function mic() {
    if (!services?.stt && bvoice.available && !rec) { stopSpeaking(); bvoice.toggle(); return; }
    if (rec) {
      setRec(null);
      setBusy(true);
      try {
        const res = await transcribe(await rec.stop(), lang);
        setBusy(false);
        if (res.demo) setNote(t('demoMode'));
        else if (res.transcript?.trim()) ask(res.transcript.trim());
        else setNote(t('sttError'));
      } catch { setBusy(false); setNote(t('sttError')); }
      return;
    }
    try { stopSpeaking(); setRec(await startRecording(setLevels)); } catch { setNote(t('micError')); }
  }

  const suggestions = (['q1', 'q2', 'q3', 'q4'] as Key[]).map((k) => t(k));

  return (
    <Screen>
      <PageTitle title={t('askKS')} sub={t('askSub')} art="sparkle" />
      {msgs.length === 0 && (
        <>
          <h2 className="mt-sm" style={{ marginBottom: 10 }}>{t('youCanAsk')}</h2>
          {suggestions.map((s) => (
            <button key={s} className="list-card" style={{ minHeight: 56 }} onClick={() => ask(s)}>
              <Icon name="mic" size={20} className="green" /><span className="grow">{s}</span><Icon name="arrow" size={18} className="chev" />
            </button>
          ))}
        </>
      )}
      <div className="chat" aria-live="polite">
        {msgs.map((m, i) => (
          <div key={i}>
            <p className="bubble-q"><Icon name="mic" size={16} /> {m.q}</p>
            {m.a ? (
              <div className="card bubble-a">
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <span className="ic" style={{ background: 'var(--forest)', color: '#fff', borderRadius: '50%' }}><Icon name="wave" size={20} /></span>
                  <p style={{ flex: 1, whiteSpace: 'pre-line' }}>{m.a}</p>
                </div>
                {m.highlight?.value && (
                  <div className="hl"><Icon name="coins" size={28} /><span><small>{m.highlight.label}</small><b className="num">{m.highlight.value}</b></span></div>
                )}
                <div className="row between mt-sm">
                  <small className="muted"><Icon name="shield" size={14} /> {t('fromRecords')} · {m.provider}</small>
                  <button className="btn btn-ghost btn-sm" onClick={() => speak(m.a!, lang)}><Icon name="volume" size={16} />{t('listen')}</button>
                </div>
              </div>
            ) : (
              <div className="card tint bubble-a row"><span className="spinner" /> {t('thinking')}</div>
            )}
          </div>
        ))}
        {msgs.length > 0 && !busy && (
          <div className="card tint mt">
            <b>{t('youCanAsk')}</b>
            <div className="chips mt-sm">{suggestions.filter((s) => !msgs.some((m) => m.q === s)).map((s) => <button key={s} className="chip q" onClick={() => ask(s)}><Icon name="mic" size={14} />{s}</button>)}</div>
          </div>
        )}
        <div ref={endRef} />
      </div>
      {note && <p className="disclaimer mt" role="status"><Icon name="info" size={16} />{note}</p>}
      <form className="ask-bar" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
        <Icon name="keyboard" className="muted" />
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('askPlaceholder')} aria-label={t('askPlaceholder')} disabled={listening} />
        {input.trim() ? (
          <button type="submit" className="ask-mic" aria-label={t('submit')} disabled={busy}><Icon name="arrow" /></button>
        ) : (
          <button type="button" className={`ask-mic${listening ? ' live' : ''}`} onClick={mic} aria-label={listening ? t('stopRec') : t('tapToSpeak')} disabled={busy && !listening}>
            {listening ? <Icon name="stop" size={18} /> : <Icon name="mic" />}
          </button>
        )}
      </form>
      {bvoice.state === 'listening' && <p className="center muted mt-sm" role="status">{t('listening')} {bvoice.live && `“${bvoice.live}”`}</p>}
      {bvoice.error && <p className="center muted mt-sm" role="alert">{bvoice.error}</p>}
      {rec && <p className="center muted mt-sm"><span className="wave-bars live" style={{ height: 30 }}>{levels.slice(0, 9).map((v, i) => <i key={i} style={{ height: 4 + v * 26 }} />)}</span> {t('listening')}</p>}
      <style>{`
        .chat { margin-top: 8px; }
        .bubble-q { margin: 16px 0 8px auto; max-width: 85%; width: fit-content; padding: 10px 16px; border-radius: 18px 18px 4px 18px; background: var(--sage-100); color: var(--forest); font-weight: 600; display: flex; gap: 8px; align-items: center; }
        .bubble-a { border-radius: 18px 18px 18px 4px; }
        .hl { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 12px; padding: 12px; border-radius: 14px; background: var(--sage-50); color: var(--forest); }
        .hl small { display: block; color: var(--ink-2); }
        .hl b { font-size: 1.6em; }
        .ask-bar { position: sticky; bottom: calc(var(--nav-h) + var(--safe-b) + 10px); display: flex; align-items: center; gap: 10px; margin-top: 18px; padding: 8px 8px 8px 16px; border-radius: 22px; background: var(--ivory); border: 1px solid var(--line); box-shadow: var(--shadow); z-index: 3; }
        .ask-bar input { flex: 1; border: 0; background: transparent; min-height: 44px; outline: none; }
        .ask-mic { width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center; color: #fff; background: var(--forest); flex: none; }
        .ask-mic.live { background: #c0412b; animation: pulse-soft 1.2s ease-in-out infinite; }
        .center { text-align: center; display: flex; align-items: center; justify-content: center; gap: 8px; }
      `}</style>
    </Screen>
  );
}
