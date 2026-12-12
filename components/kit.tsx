'use client';
// Shared UI kit for the account, household and marketplace screens (matches references/new updated assets).
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, Logo, type IconName } from '@/components/Icon';
import { startRecording, transcribe, type Recording } from '@/lib/audio';
import { useStore } from '@/lib/store';
import { useTx } from '@/lib/tx';
import { project, fitZoom } from '@/lib/geo';

export const SERVICE_ICON: Record<string, IconName> = { cooking: 'pot', cleaning: 'broom', eldercare: 'elder', childcare: 'baby', gardening: 'sprout', washing: 'repeat', other: 'grid', dishes: 'pot' };
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '•';

// ---------------- avatar (initials only — no photos are collected) ----------------
export function Avatar({ name, size = 48, tone = 'sage' }: { name: string; size?: number; tone?: 'sage' | 'warm' }) {
  return <span className={`k-avatar ${tone}`} style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">{initials(name)}</span>;
}

// ---------------- top bar ----------------
export function TopBar({ back, onMenu, role, name, bellHref, bellDot, profileHref }: { back?: string | boolean; onMenu?: () => void; role?: 'household' | 'worker'; name?: string; bellHref?: string; bellDot?: boolean; profileHref?: string }) {
  const router = useRouter();
  return (
    <header className="k-top">
      {back ? (
        <button className="icon-btn" onClick={() => (typeof back === 'string' ? router.push(back) : router.back())} aria-label="Back"><Icon name="back" /></button>
      ) : onMenu ? (
        <button className="icon-btn" onClick={onMenu} aria-label="Open menu"><Icon name="menu" /></button>
      ) : <span className="k-top-gap" />}
      <Link href={role === 'household' ? '/h' : '/home'} className="brand k-brand" aria-label="KaamSakshi home"><Logo size={34} /><span>KaamSakshi</span></Link>
      {role && <span className="k-role"><Icon name={role === 'household' ? 'home' : 'briefcase'} size={15} /> {role === 'household' ? 'Household' : 'Worker'}</span>}
      <span className="k-top-right">
        {bellHref && <Link href={bellHref} className="icon-btn bell" aria-label={bellDot ? 'Notifications (new)' : 'Notifications'}><Icon name="bell" />{bellDot && <span className="dot" />}</Link>}
        {name && profileHref && <Link href={profileHref} aria-label="Profile"><Avatar name={name} size={40} /></Link>}
      </span>
    </header>
  );
}

// ---------------- page hero: serif title + subtitle + illustration ----------------
export function Hero({ title, sub, icon, img, imgAlt = '' }: { title: ReactNode; sub?: ReactNode; icon?: IconName; img?: string; imgAlt?: string }) {
  return (
    <section className="k-hero">
      <div className="k-hero-text"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {img ? <div className="k-hero-img"><Image src={img} alt={imgAlt} fill sizes="200px" /></div> : icon ? <div className="k-hero-art" aria-hidden="true"><span className="leaf l1" /><span className="leaf l2" /><Icon name={icon} size={54} stroke={1.6} /></div> : null}
    </section>
  );
}

// ---------------- tabs with counts ----------------
export function Tabs<T extends string>({ items, value, onChange, label }: { items: { id: T; label: string; count?: number; icon?: IconName }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="k-tabs" role="tablist" aria-label={label}>
      {items.map((it) => (
        <button key={it.id} role="tab" aria-selected={value === it.id} className={value === it.id ? 'on' : ''} onClick={() => onChange(it.id)}>
          {it.icon && <Icon name={it.icon} size={18} />}{it.label}{it.count != null && ` (${it.count})`}
        </button>
      ))}
    </div>
  );
}

// ---------------- stepper ----------------
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="k-steps" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s} className={i < current ? 'done' : i === current ? 'now' : ''} aria-current={i === current ? 'step' : undefined}>
          <span className="k-step-dot">{i < current ? <Icon name="check" size={14} stroke={3} /> : i + 1}</span>
          <span className="k-step-label">{s}</span>
        </li>
      ))}
    </ol>
  );
}

// ---------------- tiles, sections, fields ----------------
export function Tile({ icon, label, sub, href, onClick, badge, active }: { icon: IconName; label: string; sub?: string; href?: string; onClick?: () => void; badge?: string; active?: boolean }) {
  const body = <>{badge && <span className="k-badge">{badge}</span>}<Icon name={icon} size={30} stroke={1.8} /><span className="k-tile-label">{label}</span>{sub && <small>{sub}</small>}</>;
  return href ? <Link href={href} className={`k-tile${active ? ' on' : ''}`}>{body}</Link> : <button type="button" className={`k-tile${active ? ' on' : ''}`} aria-pressed={active} onClick={onClick}>{body}</button>;
}
export function Section({ title, icon, action, children, tint }: { title: ReactNode; icon?: IconName; action?: { label: string; href?: string; onClick?: () => void }; children: ReactNode; tint?: boolean }) {
  return (
    <section className={`k-section${tint ? ' tint' : ''}`}>
      <div className="k-section-head">
        <h2>{icon && <Icon name={icon} size={22} />}{title}</h2>
        {action && (action.href ? <Link href={action.href} className="k-link">{action.label} <Icon name="arrow" size={16} /></Link> : <button className="k-link" onClick={action.onClick}>{action.label} <Icon name="arrow" size={16} /></button>)}
      </div>
      {children}
    </section>
  );
}
/** Icon + label + control. Use `group` for rows of option buttons (a <label> would hijack clicks onto the first button). */
export function IconField({ icon, label, required, children, wide, group }: { icon: IconName; label: string; required?: boolean; children: ReactNode; wide?: boolean; group?: boolean }) {
  const body = <><span className="k-field-ic"><Icon name={icon} size={20} /></span><span className="k-field-body"><span className="k-field-label">{label}{required && <b aria-hidden="true"> *</b>}</span>{children}</span></>;
  return group ? <div role="group" aria-label={label} className={`k-field${wide ? ' wide' : ''}`}>{body}</div> : <label className={`k-field${wide ? ' wide' : ''}`}>{body}</label>;
}
export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return <span className="k-stars" aria-label={`${value} out of 5`}>{[1, 2, 3, 4, 5].map((i) => <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" fill={i <= Math.round(value) ? '#f2b01e' : '#e6dfcf'} /></svg>)}</span>;
}
export function Rating({ r }: { r: { avg: number; count: number } | null }) {
  if (!r) return <span className="muted k-small">No reviews yet</span>;
  return <span className="k-rating"><Icon name="star" size={16} /> <b>{r.avg.toFixed(1)}</b> <span className="muted">({r.count} review{r.count === 1 ? '' : 's'})</span></span>;
}
export function Pill({ children, tone = 'green' }: { children: ReactNode; tone?: 'green' | 'amber' | 'grey' | 'red' }) {
  return <span className={`k-pill ${tone}`}>{children}</span>;
}

// ---------------- voice capture: Gnani STT when configured, else the browser's speech recognition, else typing ----------------
type SR = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };
const getSR = (): (new () => SR) | null => (typeof window === 'undefined' ? null : ((window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition ?? null));

/** `speechLang` lets one field listen in a different language from the app's (e.g. dictate English while the app is in Telugu). */
export function useVoice(onText: (text: string) => void, speechLang?: 'te' | 'hi' | 'en') {
  const { lang: appLang, services } = useStore();
  const lang = speechLang ?? appLang;
  const [state, setState] = useState<'idle' | 'listening' | 'processing'>('idle');
  const [secs, setSecs] = useState(0);
  const [live, setLive] = useState('');
  const [error, setError] = useState('');
  const rec = useRef<Recording | null>(null);
  const sr = useRef<SR | null>(null);
  const text = useRef('');
  useEffect(() => { if (state !== 'listening') return; const t = setInterval(() => setSecs((s) => s + 1), 1000); return () => clearInterval(t); }, [state]);
  useEffect(() => () => { rec.current?.cancel(); sr.current?.abort(); }, []);
  const locale = lang === 'te' ? 'te-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
  const available = !!services?.stt || !!getSR();

  async function start() {
    setError(''); setLive(''); setSecs(0); text.current = '';
    const SRC = getSR();
    if (!services?.stt && SRC) {
      const r = new SRC();
      r.lang = locale; r.interimResults = true; r.continuous = true;
      r.onresult = (e) => { text.current = Array.from(e.results).map((x) => x[0].transcript).join(' '); setLive(text.current); };
      r.onerror = (e) => setError(e.error === 'not-allowed' ? 'Microphone permission was denied. You can type instead.' : e.error === 'no-speech' ? 'No speech heard. Please try again or type.' : 'Voice input failed. You can type instead.');
      r.onend = () => { setState('idle'); if (text.current.trim()) onText(text.current.trim()); };
      sr.current = r; r.start(); setState('listening');
      return;
    }
    try { rec.current = await startRecording(() => {}); setState('listening'); }
    catch { setError('Microphone is not available or permission was denied. You can type instead.'); }
  }
  async function stop() {
    if (sr.current) { sr.current.stop(); sr.current = null; return; }
    if (!rec.current) return;
    setState('processing');
    try {
      const r = await transcribe(await rec.current.stop(), lang);
      if (r.transcript) onText(r.transcript); else setError('Could not understand the audio. Please try again or type.');
    } catch { setError('Recording failed. Please type instead.'); }
    rec.current = null; setState('idle');
  }
  function cancel() { rec.current?.cancel(); rec.current = null; if (sr.current) { sr.current.onend = null; sr.current.abort(); sr.current = null; } setState('idle'); setLive(''); }
  return { state, secs, live, error, available, toggle: () => (state === 'listening' ? stop() : state === 'idle' ? start() : undefined), cancel };
}

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
/** The big round microphone with waveform, as in the references. Waveform animates only while listening. */
export function MicPanel({ voice, prompt, example, compact }: { voice: ReturnType<typeof useVoice>; prompt: string; example?: string; compact?: boolean }) {
  const t = useTx();
  const on = voice.state === 'listening';
  return (
    <div className={`k-mic-panel${compact ? ' compact' : ''}${on ? ' on' : ''}`}>
      <div className="k-mic-row">
        <Wave on={on} />
        <button type="button" className="k-mic" onClick={voice.toggle} disabled={voice.state === 'processing' || !voice.available} aria-pressed={on} aria-label={on ? t('Stop recording') : prompt}>
          {on ? <span className="k-mic-live"><Icon name="mic" size={compact ? 26 : 34} /><small>{mmss(voice.secs)}</small></span> : <Icon name="mic" size={compact ? 30 : 38} />}
        </button>
        <Wave on={on} />
      </div>
      <strong className="k-mic-prompt" role="status" aria-live="polite">{on ? t('Listening…') : voice.state === 'processing' ? t('Processing…') : prompt}</strong>
      {on && voice.live && <p className="k-mic-live-text">“{voice.live}”</p>}
      {!on && example && <p className="k-mic-example">{example}</p>}
      {on && <div className="k-mic-actions"><button type="button" className="btn btn-soft btn-sm" onClick={voice.cancel}><Icon name="x" size={16} /> {t('Cancel')}</button><button type="button" className="btn btn-danger btn-sm" onClick={voice.toggle}><Icon name="stop" size={14} /> {t('Stop recording')}</button></div>}
      {voice.error && <p className="k-mic-err" role="alert">{voice.error}</p>}
      {!voice.available && <p className="k-mic-err">Voice input isn’t available in this browser — please type below.</p>}
    </div>
  );
}
function Wave({ on }: { on: boolean }) {
  return <span className={`k-wave${on ? ' on' : ''}`} aria-hidden="true">{[8, 14, 22, 30, 18, 26, 12, 20, 10].map((h, i) => <i key={i} style={{ height: h, animationDelay: `${i * 0.08}s` }} />)}</span>;
}

// ---------------- approximate-area map (OpenStreetMap tiles; area centroids only, never home addresses) ----------------
export function AreaMap({ points, center, height = 300, radiusKm }: { points: { id: string; lat: number; lng: number; label: string; sub?: string; href?: string; me?: boolean }[]; center?: { lat: number; lng: number } | null; height?: number; radiusKm?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(360);
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); return () => ro.disconnect(); }, []);
  const all = [...points, ...(center ? [{ ...center, id: '_me', label: '', me: true }] : [])];
  if (!all.length) return null;
  const zoom = Math.min(14, fitZoom(all, w - 60, height - 60, 14));
  const c = center ?? { lat: all.reduce((a, p) => a + p.lat, 0) / all.length, lng: all.reduce((a, p) => a + p.lng, 0) / all.length };
  const cp = project(c.lat, c.lng, zoom);
  const ox = cp.x - w / 2, oy = cp.y - height / 2;
  const tiles: { x: number; y: number; key: string }[] = [];
  for (let tx = Math.floor(ox / 256); tx <= Math.floor((ox + w) / 256); tx++) for (let ty = Math.floor(oy / 256); ty <= Math.floor((oy + height) / 256); ty++) tiles.push({ x: tx, y: ty, key: `${zoom}/${tx}/${ty}` });
  const pos = (p: { lat: number; lng: number }) => { const q = project(p.lat, p.lng, zoom); return { left: q.x - ox, top: q.y - oy }; };
  const metersPerPx = (156543.03392 * Math.cos((c.lat * Math.PI) / 180)) / 2 ** zoom;
  const selP = points.find((p) => p.id === sel);
  return (
    <div className="k-map" ref={ref} style={{ height }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {tiles.map((t) => <img key={t.key} src={`https://tile.openstreetmap.org/${t.key}.png`} alt="" width={256} height={256} loading="lazy" style={{ left: t.x * 256 - ox, top: t.y * 256 - oy }} />)}
      {center && radiusKm && <span className="k-map-radius" style={{ ...pos(center), width: (radiusKm * 2000) / metersPerPx, height: (radiusKm * 2000) / metersPerPx }} />}
      {center && <span className="k-map-me" style={pos(center)} title="Your area" />}
      {points.map((p) => <button key={p.id} className={`k-map-pin${sel === p.id ? ' on' : ''}`} style={pos(p)} onClick={() => setSel(sel === p.id ? null : p.id)} aria-label={`${p.label}${p.sub ? ', ' + p.sub : ''}`}><Icon name="home" size={16} /></button>)}
      {selP && <div className="k-map-pop" style={pos(selP)}><strong>{selP.label}</strong>{selP.sub && <small>{selP.sub}</small>}{selP.href && <Link href={selP.href}>Open</Link>}</div>}
      <span className="k-map-attr">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors · approximate areas only</span>
    </div>
  );
}

// ---------------- household chrome: drawer + bottom nav ----------------
const HMENU: { href: string; icon: IconName; label: string }[] = [
  { href: '/h', icon: 'home', label: 'Home' }, { href: '/h/post', icon: 'plus', label: 'Post a requirement' }, { href: '/h/discover', icon: 'search', label: 'Find workers' },
  { href: '/h/requirements', icon: 'file', label: 'My requirements' }, { href: '/h/bookings', icon: 'calendar', label: 'Bookings & arrangements' }, { href: '/h/payments', icon: 'card', label: 'Payments' },
  { href: '/h/voice', icon: 'mic', label: 'Voice assistant' }, { href: '/h/notifications', icon: 'bell', label: 'Notifications' }, { href: '/reviews', icon: 'star', label: 'Reviews & feedback' },
];
const HMENU2: { href: string; icon: IconName; label: string }[] = [
  { href: '/h/profile', icon: 'user', label: 'Profile & settings' }, { href: '/help', icon: 'help', label: 'Help & support' }, { href: '/help#safety', icon: 'shield', label: 'Trust & safety' },
];
export function HDrawer({ name, onClose, onLogout }: { name: string; onClose: () => void; onLogout: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => { ref.current?.querySelector<HTMLElement>('a,button')?.focus(); const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const link = (m: { href: string; icon: IconName; label: string }) => <Link key={m.href} href={m.href} className={`drawer-link${path === m.href ? ' on' : ''}`} onClick={onClose}><span className="ic"><Icon name={m.icon} size={20} /></span>{m.label}<Icon name="right" size={18} className="chev" /></Link>;
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <nav className="drawer" ref={ref} onClick={(e) => e.stopPropagation()} aria-label="Menu">
        <div className="drawer-head"><Avatar name={name} size={48} /><div><strong>{name}</strong><small>Household account</small></div><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button></div>
        {HMENU.map(link)}
        <p className="drawer-sec">Account &amp; support</p>
        {HMENU2.map(link)}
        <button className="drawer-link k-logout" onClick={onLogout}><span className="ic"><Icon name="logout" size={20} /></span>Log out</button>
      </nav>
    </div>
  );
}
const HNAV: { href: string; icon: IconName; label: string }[] = [
  { href: '/h', icon: 'home', label: 'Home' }, { href: '/h/discover', icon: 'search', label: 'Discover' }, { href: '/h/voice', icon: 'mic', label: 'Voice' },
  { href: '/h/bookings', icon: 'calendar', label: 'Bookings' }, { href: '/h/profile', icon: 'user', label: 'Profile' },
];
export function HNav() {
  const path = usePathname();
  return (
    <nav className="bottom-nav" aria-label="Main">
      {HNAV.map((n) => {
        const active = n.href === '/h' ? path === '/h' : path.startsWith(n.href);
        return n.href === '/h/voice'
          ? <Link key={n.href} href={n.href} className="nav-voice" aria-label="Voice assistant" aria-current={active ? 'page' : undefined}><Icon name="mic" size={30} /></Link>
          : <Link key={n.href} href={n.href} className={`nav-item${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}><Icon name={n.icon} size={24} /><span>{n.label}</span></Link>;
      })}
    </nav>
  );
}

// ---------------- auth/onboarding shell (references: login, sign up, OTP, choose role, set up profile) ----------------
export function AuthShell({ children, onBack, people = false, right }: { children: ReactNode; onBack?: () => void; people?: boolean; right?: ReactNode }) {
  const router = useRouter();
  return (
    <div className={`screen k-auth${people ? ' people' : ''}`}>
      <div className="k-auth-bg" aria-hidden="true"><Image src="/img/auth-bg.webp" alt="" fill priority sizes="(max-width: 480px) 100vw, 480px" /></div>
      <header className="k-auth-top">
        <button className="icon-btn" onClick={onBack ?? (() => router.push('/'))} aria-label="Back"><Icon name="back" /></button>
        <Link href="/" className="brand k-auth-brand" aria-label="KaamSakshi"><Logo size={40} /><span>KaamSakshi</span></Link>
        <span className="k-auth-right">{right}</span>
      </header>
      <main id="main" className="k-auth-body">{children}</main>
    </div>
  );
}

// ---------------- small dictation mic for any text box: speak Telugu, Hindi or English; words are appended, still editable ----------------
const DLANG: ['te' | 'hi' | 'en', string][] = [['te', 'తె'], ['en', 'EN'], ['hi', 'हि']];
export function DictateField({ value, onChange, placeholder, maxLength = 500, label }: { value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number; label: string }) {
  const { lang: appLang } = useStore();
  const [sl, setSl] = useState<'te' | 'hi' | 'en'>(appLang);
  const voice = useVoice((t) => onChange((value ? value.trimEnd() + ' ' : '') + t), sl);
  const on = voice.state === 'listening';
  return (
    <div className="k-dictate">
      <textarea value={value} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} lang={sl} />
      <div className="k-dictate-bar">
        <span className="k-dictate-langs" role="group" aria-label="Speaking language">
          {DLANG.map(([k, l]) => <button type="button" key={k} aria-pressed={sl === k} onClick={() => setSl(k)} disabled={on}>{l}</button>)}
        </span>
        <span className="k-dictate-status" aria-live="polite">{on ? (voice.live ? `“${voice.live.slice(-40)}”` : 'Listening…') : voice.state === 'processing' ? 'Processing…' : voice.error ? voice.error : ''}</span>
        <button type="button" className={`k-dictate-mic${on ? ' on' : ''}`} onClick={voice.toggle} disabled={voice.state === 'processing' || !voice.available} aria-pressed={on} aria-label={on ? 'Stop dictation' : 'Speak your message'}>
          <Icon name={on ? 'stop' : 'mic'} size={18} />
        </button>
      </div>
    </div>
  );
}
