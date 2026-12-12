'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { Avatar, Hero, MicPanel, Rating, useVoice } from '@/components/kit';
import { HScreen, inrf, mk, SERVICE_LABEL, UNIT, useMe } from '@/lib/mk';
import { speak, useStore } from '@/lib/store';
import { ampm, dayLabel, upcomingVisits } from '@/lib/schedule';
import type { WorkerCard } from '@/lib/market';

type Turn = { id: number; q: string; kind: 'answer' | 'search' | 'post' | 'visits' | 'help'; text: string; workers?: WorkerCard[]; href?: string; draft?: any; visits?: ReturnType<typeof upcomingVisits> };
const SAY: [IconName, string][] = [['search', 'Find a home cook near me'], ['plus', 'I need a cleaner Monday to Friday 9 to 11 near KPHB, 4000 per month'], ['rupee', 'How much payment is pending?'], ['calendar', 'Show my upcoming visits'], ['help', 'I want to report an issue']];
const LANGS: [string, string][] = [['en', 'English'], ['te', 'తెలుగు'], ['hi', 'हिंदी']];
const isPost = (t: string) => /\b(post|publish|requirement)\b|i need (a|an|someone)|need (a|an) |चाहिए|కావాలి/i.test(t) && !/\b(show|find|search)\b/i.test(t);
const isSearch = (t: string) => /\b(find|search|show|near|available|workers?|cook|cleaner|maid|caregiver|nanny)\b|ढूंढ|खोज|వెతుక/i.test(t);
const isMoney = (t: string) => /pay|paid|pending|owe|due|salary|spent|how much|बकाया|भुगतान|బాకీ|చెల్లింపు|జీతం/i.test(t);
const isVisits = (t: string) => /visit|schedule|booking|arrangement|tomorrow|today|upcoming|कल|రేపు/i.test(t);
const isHelp = (t: string) => /help|report|issue|problem|support|complain|शिकायत|సహాయం/i.test(t);

export default function VoiceAssistant() {
  const me = useMe('household');
  const { lang, setSettings, data } = useStore();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const n = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [turns]);

  async function handle(q: string) {
    if (!q.trim()) return;
    setBusy(true);
    const id = ++n.current;
    let t: Turn;
    try {
      if (isMoney(q)) {
        const r = await mk<{ answer: string }>('ask', 'POST', { text: q, lang });
        t = { id, q, kind: 'answer', text: r.answer };
      } else if (isPost(q)) {
        const { draft } = await mk<{ draft: any }>('extract/requirement', 'POST', { text: q });
        t = { id, q, kind: 'post', text: 'Here’s the requirement I prepared. Please review it before anything is published.', draft, href: `/h/post?text=${encodeURIComponent(q)}` };
      } else if (isVisits(q) && !isSearch(q)) {
        const { connections } = await mk<{ connections: any[] }>('connections');
        const v = upcomingVisits(connections.map((c) => ({ connectionId: c.id, name: c.counterpart, terms: c.confirmed_terms, status: c.status })), new Date(), 5);
        t = { id, q, kind: 'visits', text: v.length ? `You have ${v.length} upcoming visit${v.length > 1 ? 's' : ''}. The next is ${dayLabel(v[0].date)} at ${ampm(v[0].start)} with ${v[0].name}.` : 'You have no upcoming visits from confirmed arrangements.', visits: v };
      } else if (isSearch(q)) {
        const { draft } = await mk<{ draft: any }>('extract/search', 'POST', { text: q });
        const qs = new URLSearchParams(Object.entries({ service: draft.service ?? '', time: draft.time ?? '', lang: draft.lang ?? '', day: draft.day ?? '', maxPay: draft.max_pay ?? '', sort: 'distance' }).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, String(v)])).toString();
        const { workers } = await mk<{ workers: WorkerCard[] }>('workers?' + qs);
        t = { id, q, kind: 'search', text: workers.length ? `I found ${workers.length} worker${workers.length > 1 ? 's' : ''}${draft.service ? ` for ${SERVICE_LABEL[draft.service].toLowerCase()}` : ''} near your area.` : 'No workers match that right now. You can post a requirement so nearby workers can show interest.', workers: workers.slice(0, 3), href: '/h/discover?' + qs };
      } else if (isHelp(q)) {
        t = { id, q, kind: 'help', text: 'You can read FAQs, report a problem or block someone from Help & Support.', href: '/help' };
      } else {
        t = { id, q, kind: 'help', text: 'I can find workers, prepare a requirement, tell you about payments you recorded, and show upcoming visits. Try one of the suggestions below.' };
      }
    } catch { t = { id, q, kind: 'help', text: 'Sorry, I couldn’t complete that. Please check your connection and try again.' }; }
    setTurns((a) => [...a, t]);
    if (data.settings.voiceReplies) void speak(t.text, lang);
    setBusy(false);
  }
  const voice = useVoice((t) => void handle(t));
  if (!me) return null;

  return (
    <HScreen me={me} back="/h">
      <Hero title="Voice Assistant" sub="Talk to KaamSakshi in your language and get things done." icon="mic" />
      <div className="k-seg" role="group" aria-label="Language">{LANGS.map(([k, l]) => <button key={k} aria-pressed={lang === k} onClick={() => setSettings({ lang: k as 'te' | 'hi' | 'en' })}>{l}</button>)}</div>
      <div className="mt"><MicPanel voice={voice} prompt="Tap & speak" /></div>

      <div className="k-msgs mt" aria-live="polite">
        {turns.map((t) => (
          <div key={t.id} style={{ display: 'grid', gap: 8 }}>
            <div className="k-bubble me"><Icon name="mic" size={14} /> {t.q}</div>
            <div className="k-section" style={{ marginTop: 0 }}>
              <div className="row" style={{ gap: 8, alignItems: 'flex-start' }}><span className="ic" style={{ width: 34, height: 34 }}><Icon name="wave" size={18} /></span><p style={{ flex: 1, whiteSpace: 'pre-line' }}>{t.text}</p><button className="icon-btn" aria-label="Replay answer" onClick={() => speak(t.text, lang)}><Icon name="volume" size={18} /></button></div>
              {t.kind === 'post' && t.draft && (
                <dl className="k-kv mt">
                  <dt><Icon name="briefcase" size={16} /> Service</dt><dd>{t.draft.service ? SERVICE_LABEL[t.draft.service] : <em className="muted">not heard</em>}</dd>
                  <dt><Icon name="pin" size={16} /> Location</dt><dd>{t.draft.locality_text ?? <em className="muted">not heard</em>}</dd>
                  <dt><Icon name="calendar" size={16} /> Work type</dt><dd>{t.draft.frequency?.replace('_', ' ') ?? <em className="muted">not heard</em>}</dd>
                  <dt><Icon name="clock" size={16} /> Timing</dt><dd>{t.draft.start_time ? `${ampm(t.draft.start_time)} – ${ampm(t.draft.end_time)}` : <em className="muted">not heard</em>}</dd>
                  <dt><Icon name="rupee" size={16} /> Expected pay</dt><dd>{t.draft.budget_min || t.draft.budget_max ? `${inrf(t.draft.budget_min ?? t.draft.budget_max)}${t.draft.budget_max && t.draft.budget_max !== t.draft.budget_min ? ` – ${inrf(t.draft.budget_max)}` : ''} ${UNIT[t.draft.pay_unit ?? 'month']}` : <em className="muted">not heard</em>}</dd>
                </dl>
              )}
              {t.kind === 'search' && t.workers?.map((w) => (
                <Link key={w.id} href={`/h/worker/${w.id}`} className="list-card mt-sm"><Avatar name={w.name} size={44} /><span className="grow"><span className="title">{w.name}</span><br /><Rating r={w.rating} /><br /><small className="muted">{w.area}{w.distance_km != null && ` · ~${w.distance_km} km`} · {w.skills.map((s) => SERVICE_LABEL[s]).join(', ')}</small></span><Icon name="right" size={18} /></Link>
              ))}
              {t.kind === 'visits' && t.visits?.map((v) => <Link key={v.date + v.connectionId} href={`/deals/${v.connectionId}`} className="list-card mt-sm"><span className="ic"><Icon name="calendar" size={20} /></span><span className="grow"><span className="title">{dayLabel(v.date)}, {ampm(v.start)}</span><br /><small className="muted">{v.name} · {SERVICE_LABEL[v.service] ?? v.service}</small></span></Link>)}
              {t.href && <Link className="btn btn-primary block mt" href={t.href}>{t.kind === 'post' ? 'Review & publish' : t.kind === 'search' ? 'View all results' : 'Open'} <Icon name="arrow" size={18} /></Link>}
            </div>
          </div>
        ))}
        {busy && <p className="muted" role="status">Working on it…</p>}
        <div ref={end} />
      </div>

      <form className="k-composer" onSubmit={(e) => { e.preventDefault(); void handle(typed); setTyped(''); }}>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Ask something…" aria-label="Type a request" />
        <button className="btn btn-primary btn-sm" disabled={busy || !typed.trim()} aria-label="Send"><Icon name="send" size={18} /></button>
      </form>

      <h2 className="mt" style={{ fontSize: '1.1em' }}>You can say…</h2>
      <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>{SAY.map(([ic, s]) => <button key={s} className="chip q" style={{ justifyContent: 'flex-start', minHeight: 48 }} onClick={() => handle(s)} disabled={busy}><Icon name={ic} size={18} /> “{s}”</button>)}</div>
      <p className="muted k-small mt">Payment answers are calculated from records in your arrangements — never guessed. The assistant never confirms anything for you.</p>
    </HScreen>
  );
}
