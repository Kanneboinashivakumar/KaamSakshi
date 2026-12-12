'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { Avatar, Hero, IconField, Pill } from '@/components/kit';
import { Sheet } from '@/components/ui';
import { api, HScreen, mk, Notice, PlacePicker, SetPasswordCard, SpaceNote, useBusy, useLoad, useMe } from '@/lib/mk';
import { useStore } from '@/lib/store';
import type { Place } from '@/lib/geo';

const HOME: Record<string, string> = { apartment: 'Apartment', independent: 'Independent house', other: 'Other' };
const LANGS: [string, string][] = [['te', 'తెలుగు'], ['hi', 'हिन्दी'], ['en', 'English']];

function Row({ icon, title, sub, onClick, href, right }: { icon: IconName; title: string; sub?: string; onClick?: () => void; href?: string; right?: React.ReactNode }) {
  const body = <><span className="ic"><Icon name={icon} size={20} /></span><span className="grow"><span className="title">{title}</span>{sub && <><br /><small className="muted">{sub}</small></>}</span>{right}<Icon name="right" size={18} className="chev" /></>;
  return href ? <Link href={href} className="pf-row">{body}</Link> : <button className="pf-row" onClick={onClick}>{body}</button>;
}

export default function HProfile() {
  const me = useMe('household');
  const router = useRouter();
  const { setSettings, data } = useStore();
  const prof = useLoad(() => mk<{ profile: any }>('me'), []);
  const [edit, setEdit] = useState<null | 'details' | 'privacy' | 'language' | 'access'>(null);
  const [area, setArea] = useState<Place | null>(null);
  const [work, setWork] = useState<Place | null>(null);
  const [label, setLabel] = useState('');
  const [about, setAbout] = useState('');
  const [name, setName] = useState('');
  const [homeType, setHomeType] = useState('');
  const [members, setMembers] = useState('');
  const [ok, setOk] = useState('');
  const { busy, error, run } = useBusy();
  const p = prof.data?.profile;
  useEffect(() => { if (p) { setArea(p.locality); setWork(p.work_location); setLabel(p.work_location?.label ?? ''); setAbout(p.about ?? ''); setHomeType(p.home_type ?? ''); setMembers(p.members ? String(p.members) : ''); } }, [p]);
  useEffect(() => { if (me) setName(me.name); }, [me]);
  if (!me) return null;

  const save = () => run(async () => {
    await mk('me', 'PATCH', { name, profile: { locality: area, about, home_type: homeType || null, members: members ? Number(members) : null, work_location: work && label.trim() ? { ...work, label: label.trim() } : null } });
    setOk('Saved.'); setEdit(null); prof.reload();
  });
  const setLang = (l: string) => run(async () => { await mk('me', 'PATCH', { lang: l }); setSettings({ lang: l as 'te' | 'hi' | 'en' }); setEdit(null); });
  const logout = () => run(async () => { await api('/api/auth/logout', 'POST', {}); router.replace('/'); });
  const exportData = () => run(async () => {
    const d = await mk('export');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = 'kaamsakshi-account-export.json'; a.click(); URL.revokeObjectURL(a.href);
  });
  const del = () => run(async () => { if (!confirm('Delete your account and all its data? This cannot be undone.')) return; await mk('me', 'DELETE'); router.replace('/'); });

  return (
    <HScreen me={me} back="/h">
      <Hero title="Profile & Settings" sub="Manage your account, household details, preferences and privacy." icon="home" />
      {ok && <Notice>{ok}</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      <section className="k-section" style={{ marginTop: 0 }}>
        <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
          <Avatar name={me.name} size={76} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ fontSize: '1.4em' }}>{me.name}</h2>
            <div className="chips mt-sm"><Pill>Household account</Pill></div>
            <p className="k-person-meta mt-sm"><span><Icon name="phone" size={14} /> {me.phone ?? 'Signed in with username'}</span>{me.phone_verified && <Pill>Phone verified</Pill>}</p>
          </div>
          <button className="btn btn-outline btn-sm" onClick={() => setEdit('details')}><Icon name="pen" size={14} /> Edit</button>
        </div>
        <div className="k-stats mt">
          <div className="k-stat tint"><Icon name="users" size={20} /><b>{p?.members ?? '—'}</b><span>Household size</span></div>
          <div className="k-stat tint"><Icon name="pin" size={20} /><b style={{ fontSize: '1em' }}>{p?.locality?.name ?? '—'}</b><span>Area</span></div>
          <div className="k-stat tint"><Icon name="home" size={20} /><b style={{ fontSize: '1em' }}>{HOME[p?.home_type] ?? '—'}</b><span>Home type</span></div>
        </div>
        <p className="muted k-small mt-sm">Phone verification only confirms you control this number. It is not an identity or address check.</p>
      </section>

      <h2 className="mt row" style={{ gap: 8 }}><Icon name="user" /> Account & household</h2>
      <div className="pf-list">
        <Row icon="home" title="Household details" sub="Name, area, home type, family size" onClick={() => setEdit('details')} />
        <Row icon="pin" title="Work location" sub={p?.work_location ? 'Shared with a worker only after you both confirm' : 'Not set — add it before work starts'} onClick={() => setEdit('details')} />
        <Row icon="star" title="Reviews & feedback" sub="Reviews you gave and received" href="/reviews" />
      </div>
      <h2 className="mt row" style={{ gap: 8 }}><Icon name="sliders" /> Preferences</h2>
      <div className="pf-list">
        <Row icon="globe" title="Language" right={<span className="muted">{LANGS.find(([k]) => k === me.lang)?.[1]}</span>} onClick={() => setEdit('language')} />
        <Row icon="bell" title="Notifications" sub="In-app notifications for invitations, messages and payments" href="/h/notifications" />
        <Row icon="settings" title="Accessibility" sub={`Text size: ${data.settings.textSize}, contrast: ${data.settings.highContrast ? 'high' : 'normal'}`} onClick={() => setEdit('access')} />
      </div>
      <h2 className="mt row" style={{ gap: 8 }}><Icon name="shieldcheck" /> Privacy & security</h2>
      <div className="pf-list">
        <Row icon="lock" title="Privacy controls" sub="What workers can see about you" onClick={() => setEdit('privacy')} />
        <Row icon="download" title="Download my data" sub="Everything stored for this account, as JSON" onClick={exportData} />
        <Row icon="trash" title="Delete my account" sub="Removes your account, requirements and arrangements" onClick={del} />
      </div>
      <h2 className="mt row" style={{ gap: 8 }}><Icon name="help" /> Support & about</h2>
      <div className="k-tiles mt-sm">
        <Link className="k-tile" href="/help"><Icon name="chat" size={24} /><span className="k-tile-label">Help & support</span></Link>
        <Link className="k-tile" href="/help#faq"><Icon name="help" size={24} /><span className="k-tile-label">FAQs</span></Link>
        <Link className="k-tile" href="/help#safety"><Icon name="shield" size={24} /><span className="k-tile-label">Trust & safety</span></Link>
        <Link className="k-tile" href="/how-it-works"><Icon name="settings" size={24} /><span className="k-tile-label">How it works</span></Link>
      </div>
      <SetPasswordCard env={me.env} hasPassword={me.has_password} />
      <SpaceNote env={me.env} />
      <button className="btn btn-outline block mt" style={{ color: '#b3321b', borderColor: '#e7b4a6' }} onClick={logout} disabled={busy}><Icon name="logout" size={18} /> Log out</button>

      {edit === 'details' && (
        <Sheet title="Household details" onClose={() => setEdit(null)}>
          <form className="k-fields" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <IconField icon="user" label="Household name" required><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></IconField>
            <div className="k-field"><span className="k-field-ic"><Icon name="pin" size={20} /></span><div className="k-field-body"><PlacePicker value={area} onChange={setArea} label="Your area (shown to workers, approximate)" /></div></div>
            <IconField icon="home" label="Home type" group><span className="k-seg">{Object.entries(HOME).map(([k, l]) => <button type="button" key={k} aria-pressed={homeType === k} onClick={() => setHomeType(homeType === k ? '' : k)}>{l}</button>)}</span></IconField>
            <IconField icon="users" label="Family members"><select value={members} onChange={(e) => setMembers(e.target.value)}><option value="">Not set</option>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}</select></IconField>
            <div className="k-field"><span className="k-field-ic"><Icon name="lock" size={20} /></span><div className="k-field-body"><PlacePicker value={work} onChange={setWork} label="Work location (revealed only after both confirm)" />{work && <input value={label} maxLength={160} onChange={(e) => setLabel(e.target.value)} placeholder="Flat / street details" aria-label="Address details" />}</div></div>
            <IconField icon="file" label="About your household (optional)"><textarea value={about} maxLength={300} onChange={(e) => setAbout(e.target.value)} /></IconField>
            <button className="btn btn-primary block" disabled={busy || !name.trim()}>Save</button>
          </form>
        </Sheet>
      )}
      {edit === 'language' && (
        <Sheet title="Language" onClose={() => setEdit(null)}>
          <div style={{ display: 'grid', gap: 10 }}>{LANGS.map(([k, l]) => <button key={k} className={`btn ${me.lang === k ? 'btn-primary' : 'btn-outline'} block`} onClick={() => setLang(k)}>{l}</button>)}</div>
        </Sheet>
      )}
      {edit === 'access' && <AccessSheet onClose={() => setEdit(null)} />}
      {edit === 'privacy' && (
        <Sheet title="Privacy controls" onClose={() => setEdit(null)}>
          <ul style={{ display: 'grid', gap: 10, paddingLeft: 18 }}>
            <li><strong>Workers see:</strong> your name, approximate area and your requirement details.</li>
            <li><strong>Never shown:</strong> your phone number. Your exact address is shared only with a worker after you both confirm an arrangement.</li>
            <li><strong>No tracking:</strong> KaamSakshi never tracks your location continuously.</li>
            <li><strong>Your data:</strong> download it or delete your account anytime from this page.</li>
          </ul>
        </Sheet>
      )}
      <style>{`
        .pf-list { margin-top: 8px; border-radius: 20px; overflow: hidden; border: 1px solid var(--line); background: var(--ivory); box-shadow: var(--shadow); }
        .pf-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; padding: 10px 14px; text-align: left; }
        .pf-row + .pf-row { border-top: 1px solid var(--line); }
        .pf-row:hover { background: var(--sage-50); }
        .pf-row .grow { flex: 1; min-width: 0; }
        .pf-row .title { font-weight: 700; }
        .pf-row .chev { color: var(--muted); }
      `}</style>
    </HScreen>
  );
}

function AccessSheet({ onClose }: { onClose: () => void }) {
  const { data, setSettings } = useStore();
  const s = data.settings;
  return (
    <Sheet title="Accessibility" onClose={onClose}>
      <div style={{ display: 'grid', gap: 12 }}>
        <IconField icon="file" label="Text size" group><span className="k-seg">{(['normal', 'large'] as const).map((v) => <button type="button" key={v} aria-pressed={s.textSize === v} onClick={() => setSettings({ textSize: v })}>{v === 'normal' ? 'Normal' : 'Large'}</button>)}</span></IconField>
        <IconField icon="eye" label="High contrast" group><span className="k-seg">{[false, true].map((v) => <button type="button" key={String(v)} aria-pressed={s.highContrast === v} onClick={() => setSettings({ highContrast: v })}>{v ? 'On' : 'Off'}</button>)}</span></IconField>
        <IconField icon="volume" label="Speak answers aloud" group><span className="k-seg">{[true, false].map((v) => <button type="button" key={String(v)} aria-pressed={s.voiceReplies === v} onClick={() => setSettings({ voiceReplies: v })}>{v ? 'On' : 'Off'}</button>)}</span></IconField>
        <p className="muted k-small">Reduced motion follows your phone’s setting automatically.</p>
      </div>
    </Sheet>
  );
}
