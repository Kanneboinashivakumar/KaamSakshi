'use client';
// Shows a brief banner when something new arrives from the other side (invitation, message, confirmation, payment…).
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { fillNote, NOTE_TEXT } from '@/lib/notes';
import { subscribePulse, type Pulse } from '@/lib/pulse';

export function LiveToast() {
  const [note, setNote] = useState<Pulse['latest']>(null);
  useEffect(() => {
    let active = true;
    let unsub = () => {};
    // Only signed-in accounts poll; the phone-only diary never does.
    fetch('/api/auth/me').then((r) => r.json()).then((r) => {
      if (!active || !r?.user) return;
      unsub = subscribePulse((p, prev) => {
        if (prev && p.latest && p.latest.id !== prev.latest?.id && !p.latest.read_at) setNote(p.latest);
      });
    }).catch(() => {});
    return () => { active = false; unsub(); };
  }, []);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 7000); return () => clearTimeout(t); }, [note]);
  if (!note) return null;
  const [title, text, icon] = NOTE_TEXT[note.kind] ?? ['Update', 'Something changed.', 'bell'];
  const href = note.link?.replace('/connections/', '/deals/');
  return (
    <div className="live-toast" role="status" aria-live="polite">
      <span className="ic"><Icon name={icon} size={20} /></span>
      <span className="grow"><strong>{title}</strong><br /><small>{fillNote(text, note.params)}</small></span>
      {href && <Link href={href} className="btn btn-primary btn-sm" onClick={() => setNote(null)}>Open</Link>}
      <button className="icon-btn" aria-label="Dismiss" onClick={() => setNote(null)}><Icon name="x" size={18} /></button>
    </div>
  );
}
