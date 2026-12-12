'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { Hero, Pill, Section } from '@/components/kit';
import { Screen } from '@/components/ui';

type Status = { stt: boolean; tts: boolean; llm: boolean };
type Me = { backend?: string; sms?: boolean };

const Chain = ({ steps, active }: { steps: string[]; active: number }) => (
  <ol className="hiw-chain">{steps.map((s, i) => <li key={s} className={i === active ? 'on' : i < active ? 'skip' : ''}>{s}{i === active && <Pill>active now</Pill>}</li>)}</ol>
);
const Item = ({ icon, title, children }: { icon: IconName; title: string; children: React.ReactNode }) => (
  <div className="row" style={{ gap: 12, alignItems: 'flex-start', padding: '10px 0', borderTop: '1px solid var(--line)' }}><span className="ic"><Icon name={icon} size={20} /></span><span><strong>{title}</strong><br /><span className="muted k-small">{children}</span></span></div>
);

export default function HowItWorks() {
  const [s, setS] = useState<Status | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [voiceApi, setVoiceApi] = useState(false);
  useEffect(() => {
    fetch('/api/status').then((r) => r.json()).then(setS).catch(() => setS({ stt: false, tts: false, llm: false }));
    fetch('/api/auth/me').then((r) => r.json()).then(setMe).catch(() => setMe({}));
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    setVoiceApi(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);
  return (
    <Screen back="/profile">
      <Hero title="How KaamSakshi works" sub="What runs where, what happens when a service is down, and the rules that protect both sides." icon="settings" />

      <Section title="Live engines" icon="bars">
        <p className="muted k-small" style={{ marginBottom: 8 }}>Every AI step has a fallback, so the app keeps working without a network service.</p>
        <strong>Speech → text</strong>
        <Chain steps={['Gnani Prisma (te/hi/en, code-mixed)', 'Phone’s own speech recognition', 'Typing (always available)']} active={s === null ? -1 : s.stt ? 0 : voiceApi ? 1 : 2} />
        <strong>Understanding (forms, questions, translation)</strong>
        <Chain steps={['Gemini, JSON-schema output', 'Built-in Telugu/Hindi/English rule engine']} active={s === null ? -1 : s.llm ? 0 : 1} />
        <strong>Text → speech</strong>
        <Chain steps={['Gnani Timbre voice', 'Phone’s own voice']} active={s === null ? -1 : s.tts ? 0 : 1} />
        <strong>Sign-in codes</strong>
        <Chain steps={['SMS', 'On-screen code (evaluation builds only)']} active={me === null ? -1 : me.sms ? 0 : 1} />
        <strong>Records</strong>
        <Chain steps={['Cloud database (Postgres, row-level security)', 'Local server file (development)']} active={me === null ? -1 : me.backend === 'supabase' ? 0 : 1} />
      </Section>

      <Section title="Calculated by code, never by AI" icon="checkcircle">
        <Item icon="rupee" title="Money">Pending = agreed pay − received, per household, including partly-paid work. Payments are applied to the oldest unpaid work first. Totals always add up.</Item>
        <Item icon="calendar" title="Schedules">Upcoming visits come only from terms both sides confirmed. Temporary availability expires on its own.</Item>
        <Item icon="sparkle" title="Answers">“Which payments are pending?” is answered from saved records with computed totals. If something isn’t recorded, it says so.</Item>
        <Item icon="mic" title="One mic, right place">A spoken sentence is routed: questions → answers, “I’m free tomorrow…” → availability, “find work” → jobs, anything else → a new work record to review.</Item>
      </Section>

      <Section title="Agreements both sides control" icon="handshake">
        <ol className="hiw-flow">{['Invite or show interest', 'Accept to discuss (decline anytime)', 'Propose terms → version 1, 2, …', 'Each side confirms the same version', 'Active → payments → completed → reviews'].map((t) => <li key={t}>{t}</li>)}</ol>
        <p className="muted k-small mt-sm">AI can fill a form but can never accept, confirm or pay. Any change creates a new version both must confirm again; old versions are kept. Stale or replayed actions are rejected by the server.</p>
      </Section>

      <Section title="Privacy & safety" icon="shieldcheck">
        <Item icon="lock" title="Phone numbers never shown">Contact happens inside the app.</Item>
        <Item icon="pin" title="Approximate areas only">Exact address shared only after both confirm. Location is read once on tap and matched to an area on the phone.</Item>
        <Item icon="checkcircle" title="Honest verification">Phone-verified, identity-checked and background-checked are separate and shown only when actually done.</Item>
        <Item icon="download" title="Your data, your control">Export or delete your account anytime. Payments are records only — no money moves through the app.</Item>
      </Section>

      <p className="muted k-small mt" style={{ textAlign: 'center' }}><Link className="k-link" href="/help">Help, trust & safety</Link></p>
      <style>{`
        .hiw-chain { list-style: none; padding: 0; margin: 6px 0 14px; display: grid; gap: 6px; }
        .hiw-chain li { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; border-radius: 12px; border: 1px dashed var(--line); color: var(--muted); font-size: .9em; }
        .hiw-chain li.on { border: 1.5px solid var(--forest-500); background: var(--sage-50); color: var(--ink); font-weight: 600; }
        .hiw-chain li:not(:last-child)::after { content: ''; }
        .hiw-flow { margin: 0; padding-left: 20px; display: grid; gap: 6px; }
      `}</style>
    </Screen>
  );
}
