'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { Hero, Section, Tile } from '@/components/kit';
import { RoleScreen, useMe } from '@/lib/mk';

const FAQ: [string, string, 'household' | 'worker' | 'both'][] = [
  ['How do I post a requirement?', 'Tap the mic on Home or open Post a Requirement. Speak or type what you need; KaamSakshi fills a form you can correct. Nothing is published until you tap Publish.', 'household'],
  ['How do I invite and hire a worker?', 'Open Discover, choose a worker and tap Invite. The worker can accept to discuss or decline. You agree terms in the conversation, and the arrangement starts only after both of you confirm the same version.', 'household'],
  ['How do I share my availability?', 'Open My Availability, say when you are free (for example “tomorrow 9 to 12, cooking, near LB Nagar”) or fill the form, check it and publish. You can pause or withdraw it anytime.', 'worker'],
  ['How are payments recorded?', 'Payments are records only — no money moves through KaamSakshi. A household can record a payment; it counts in the worker’s records once she acknowledges it. The worker can record money she received.', 'both'],
  ['Can we change the timing or pay later?', 'Yes. Either side can propose a change from the arrangement’s Terms tab. It creates a new version; the old terms stay in force until both confirm the new one.', 'both'],
  ['How do I end an arrangement?', 'Open the arrangement and choose Mark completed or End arrangement. After completion, both of you can leave a review.', 'both'],
  ['What does “Phone verified” mean?', 'Only that the person controls that mobile number (via OTP). It is not an identity, address or background check. KaamSakshi shows each check separately and never claims checks it didn’t do.', 'both'],
  ['Is my phone number or address shared?', 'Your phone number is never shown. Only your approximate area is visible; a household’s exact work location is shared with the worker only after both confirm an arrangement.', 'both'],
];
const SAFETY: [IconName, string, string][] = [
  ['flag', 'Report an issue', 'Open the conversation or arrangement and tap “Report or block”. Reports are reviewed by the team.'],
  ['ban', 'Block someone', 'Blocking hides you from each other in search and stops new invitations and messages.'],
  ['shieldcheck', 'Verification & trust', 'Phone verification, identity checks and background checks are separate, and each is shown only if it was actually done.'],
  ['handshake', 'Fair arrangements', 'Both sides confirm the exact same terms. Every change is versioned and needs both confirmations.'],
  ['lock', 'Privacy', 'No continuous location tracking. Download or delete your data from your profile.'],
];

export default function Help() {
  const me = useMe();
  const [q, setQ] = useState('');
  if (!me) return null;
  const faqs = FAQ.filter(([qq, a, r]) => (r === 'both' || r === me.role) && (!q || (qq + a).toLowerCase().includes(q.toLowerCase())));
  return (
    <RoleScreen role={me.role} me={me} back={me.role === 'household' ? '/h/profile' : '/profile'}>
      <Hero title="Help & Support" sub="Get answers, report issues or get help by voice." icon="help" />
      <label className="k-input" style={{ borderRadius: 999 }}><Icon name="search" /><span className="sr-only">Search help</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for help, e.g. “How to post a requirement?”" /></label>
      <div className="k-tiles mt">
        <Tile icon="mic" label="Ask by voice" sub="In your language" href={me.role === 'household' ? '/h/voice' : '/ask'} />
        <Tile icon="help" label="FAQs" sub="Quick answers" href="#faq" />
        <Tile icon="flag" label="Report an issue" sub="Safety & disputes" href="#safety" />
      </div>
      <section id="faq"><Section title="Frequently asked questions" icon="help"><div className="k-faq">{faqs.length ? faqs.map(([qq, a]) => <details key={qq}><summary>{qq}</summary><p>{a}</p></details>) : <p className="muted">No matching answers. Try other words.</p>}</div></Section></section>
      <section id="safety"><Section title="Trust & Safety Center" icon="shieldcheck">
        {SAFETY.map(([ic, t, d]) => <div key={t} className="row" style={{ gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)', alignItems: 'flex-start' }}><span className="ic"><Icon name={ic} size={20} /></span><span><strong>{t}</strong><br /><small className="muted">{d}</small></span></div>)}
      </Section></section>
      <Section title="Contact support" icon="chat">
        <p className="muted">This is a hackathon prototype: there is no staffed support line or support email yet. Use Report or block inside a conversation for safety issues — reports are stored for review.</p>
      </Section>
      <div className="k-note warn mt"><Icon name="phone" size={20} /><span><strong>In an emergency</strong>, call <a href="tel:112" className="k-link">112</a> (India emergency number). For women’s helpline call <a href="tel:181" className="k-link">181</a>.</span></div>
      <p className="muted k-small mt" style={{ textAlign: 'center' }}><Link href="/how-it-works" className="k-link">How KaamSakshi works</Link> · <Link href={me.role === 'household' ? '/h' : '/home'} className="k-link">Back to home</Link></p>
    </RoleScreen>
  );
}
