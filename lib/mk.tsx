'use client';
// Client helpers for the account/marketplace screens: API wrapper, session hook, household shell, voice box, place picker.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { Icon } from '@/components/Icon';
import { HDrawer, HNav, TopBar } from '@/components/kit';
import { Screen } from '@/components/ui';
import { startRecording, transcribe, type Recording } from '@/lib/audio';
import { useStore } from '@/lib/store';
import { nearestLocalities, type Place } from '@/lib/geo';
import { pokePulse, subscribePulse } from '@/lib/pulse';

export interface Me { id: string; role: 'worker' | 'household'; name: string; lang: 'te' | 'hi' | 'en'; env: 'live' | 'demo'; phone_verified: boolean; phone: string | null; onboarded?: boolean; has_password?: boolean }

export class ApiError extends Error { status: number; fields?: string[]; constructor(status: number, code: string, fields?: string[]) { super(code); this.status = status; this.fields = fields; } }

export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  // GETs are safe to repeat: ride out cold starts / network blips instead of showing an error or logging the user out.
  for (let attempt = 0; method === 'GET' && attempt < 2; attempt++) {
    try { const r = await fetch(path, { cache: 'no-store' }); if (r.status < 500) return finish<T>(r, method); } catch { /* retry */ }
    await new Promise((ok) => setTimeout(ok, 400 * 3 ** attempt));
  }
  const res = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  return finish<T>(res, method);
}
async function finish<T>(res: Response, method: string): Promise<T> {
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, j.error ?? 'error', j.fields);
  if (method !== 'GET') pokePulse(); // the other device learns about this within ~2 s; this device refreshes now
  return j as T;
}
export const mk = <T = any,>(p: string, method = 'GET', body?: unknown) => api<T>('/api/market/' + p, method, body);

const MSG: Record<string, string> = {
  unauthorized: 'Please sign in again.', rate_limited: 'Too many tries. Please wait a minute.', wrong_role: 'This is not available for your account type.',
  duplicate_invitation: 'There is already an open conversation for this.', stale: 'This changed on another screen. Reload and try again.', invalid_state: 'That step is no longer possible.',
  invalid_phone: 'Enter a valid 10-digit Indian mobile number.', invalid_login: 'Wrong mobile/email/username or password.', weak_password: 'Use at least 8 characters with a letter and a number.', invalid_email: 'Enter a valid email address.', account_exists: 'An account with these details already exists. Please log in instead.', wrong_current_password: 'Your current password is not correct.', not_allowed: 'This option isn’t available for your account.', invalid_code: 'That code is not valid or has expired. Request a new one.', otp_cooldown: 'Please wait 30 seconds before asking for another code.', sms_not_configured: 'SMS sign-in is not configured on this server.', sms_failed: 'We couldn’t send the SMS to this number. Check the number and try again. (On a Twilio trial, only verified numbers receive codes.)', demo_disabled: 'Demo sign-in is turned off.', invalid_signup: 'Please enter your name and choose an account type.', invalid_ticket: 'Verification expired. Please start again.',
  missing_fields: 'Some details are still missing.', not_found: 'Not found.', records_unavailable: 'Records could not be loaded. Please retry.',
};
export const errText = (e: unknown) => (e instanceof ApiError ? (MSG[e.message] ?? 'Something went wrong. Please retry.') + (e.fields?.length ? ` (${e.fields.join(', ')})` : '') : 'Network problem. Please retry.');

/** Signed-in account; redirects to /login when there is none (or the wrong role for this screen). */
export function useMe(role?: Me['role'], opts: { allowIncomplete?: boolean } = {}) {
  const [me, setMe] = useState<Me | null>(null);
  const router = useRouter();
  useEffect(() => {
    let live = true, t: ReturnType<typeof setTimeout>;
    const check = () => api<{ user: Me | null }>('/api/auth/me').then((r) => {
      if (!live) return;
      if (!r.user) router.replace('/login');
      else if (!r.user.onboarded && !opts.allowIncomplete) router.replace('/onboarding');
      else if (role && r.user.role !== role) router.replace(r.user.role === 'household' ? '/h' : '/home');
      else setMe(r.user);
    }).catch((e) => {
      if (!live) return;
      if (e instanceof ApiError && e.status === 401) router.replace('/login');
      else t = setTimeout(check, 2000); // server/network hiccup — not a sign-out
    });
    check();
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, router]);
  return me;
}

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setError('');
    fn().then((d) => { if (live) { setData(d); setError(''); } }).catch((e) => {
      // A failed background refresh keeps the last good data on screen; only a first load shows the error.
      if (live) setData((d) => { if (d == null) setError(errText(e)); return d; });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  // Live: refetch quietly whenever the account's change stamp moves (another device acted). Old data stays on screen meanwhile.
  useEffect(() => subscribePulse((_p, prev) => { if (prev) setN((x) => x + 1); }), []);
  return { data, error, setData, reload: useCallback(() => setN((x) => x + 1), []), loading: !data && !error };
}

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const SERVICE_LABEL: Record<string, string> = { cooking: 'Cooking', cleaning: 'Cleaning', eldercare: 'Elder care', childcare: 'Child care', gardening: 'Gardening', washing: 'Washing', other: 'Other' };
export const inrf = (n: number | null | undefined) => (n == null ? '—' : '₹' + n.toLocaleString('en-IN'));
export const UNIT: Record<string, string> = { month: '/month', day: '/day', hour: '/hour', visit: '/visit' };
export const reqPay = (r: { budget_min: number | null; budget_max: number | null }) => `${inrf(r.budget_min)}${r.budget_max && r.budget_max !== r.budget_min ? ` – ${inrf(r.budget_max)}` : ''}`;
export const hm = (t: string | null) => (t ? t.slice(0, 5) : '—');

// ---------------- UI bits ----------------
export function Notice({ kind = 'info', children }: { kind?: 'info' | 'error'; children: ReactNode }) {
  return <div role={kind === 'error' ? 'alert' : 'status'} className={`card ${kind === 'error' ? 'warm' : 'tint'}`} style={{ marginBottom: 12 }}>{children}</div>;
}
export function Empty({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return <div className="card tint" style={{ textAlign: 'center', padding: 24 }}><strong>{title}</strong>{sub && <p className="muted mt-sm">{sub}</p>}{action && <div className="mt">{action}</div>}</div>;
}
export function Skeleton({ n = 3 }: { n?: number }) {
  return <div aria-busy="true" aria-label="Loading">{Array.from({ length: n }, (_, i) => <div key={i} className="card" style={{ height: 76, opacity: 0.55 }} />)}</div>;
}
export const StatusChip = ({ s }: { s: string }) => <span className={`pill ${['confirmed', 'active', 'completed', 'accepted'].includes(s) ? 'pill-paid' : ['declined', 'withdrawn', 'expired', 'cancelled'].includes(s) ? 'pill-neutral' : 'pill-partial'}`}>{s.replace('_', ' ')}</span>;

/** Verification signals are shown separately, exactly as recorded — never merged into one "verified" badge. */
export function Signals({ v, compact }: { v: { phone_verified: boolean; identity_checked: boolean; background_checked: boolean; reference_provided: boolean }; compact?: boolean }) {
  const items: [string, boolean][] = [['Phone verified', v.phone_verified], ['Identity checked', v.identity_checked], ['Background checked', v.background_checked], ['Reference provided', v.reference_provided]];
  const yes = items.filter(([, on]) => on), no = items.filter(([, on]) => !on).map(([l]) => l.replace(/ (verified|checked|provided)$/, '').toLowerCase());
  return (
    <div className="chips" style={{ alignItems: 'center' }}>
      {yes.map(([l]) => <span key={l} className="k-pill green"><Icon name="check" size={13} stroke={3} /> {l}</span>)}
      {!compact && no.length > 0 && <span className="muted k-small">Not checked by KaamSakshi: {no.join(', ')}</span>}
      {compact && !yes.length && <span className="muted k-small">No checks yet</span>}
    </div>
  );
}

// ---------------- household shell: top bar + drawer + bottom nav (references: household dashboard) ----------------
export function HScreen({ children, back, me, bg = true }: { children: ReactNode; back?: boolean | string; me?: Me | null; bg?: boolean }) {
  const [menu, setMenu] = useState(false);
  const [unread, setUnread] = useState(false);
  const router = useRouter();
  useEffect(() => subscribePulse((p) => setUnread(p.unread > 0)), []);
  const logout = async () => { await api('/api/auth/logout', 'POST', {}).catch(() => {}); router.replace('/'); };
  return (
    <div className="k-screen has-nav">
      {bg && <div className="k-bg" aria-hidden="true"><Image src="/img/hh-page-bg.webp" alt="" fill priority sizes="480px" /></div>}
      <TopBar back={back} onMenu={() => setMenu(true)} role="household" name={me?.name} profileHref="/h/profile" bellHref="/h/notifications" bellDot={unread} />
      <main id="main" className="k-body">{children}</main>
      <HNav />
      {menu && <HDrawer name={me?.name ?? 'Household'} onClose={() => setMenu(false)} onLogout={logout} />}
    </div>
  );
}
/** Role-appropriate shell: workers keep their existing screens and navigation. */
export function RoleScreen({ role, children, back, me }: { role: Me['role']; children: ReactNode; back?: boolean | string; me?: Me | null }) {
  return role === 'household' ? <HScreen back={back} me={me}>{children}</HScreen> : <Screen back={back ?? '/home'}>{children}</Screen>;
}

// ---------------- voice box: record or type; transcript always visible and editable ----------------
export function VoiceBox({ onText, busy, placeholder, label = 'Speak or type' }: { onText: (text: string, via: 'voice' | 'text') => void; busy?: boolean; placeholder: string; label?: string }) {
  const { lang } = useStore();
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'listening' | 'processing'>('idle');
  const [msg, setMsg] = useState('');
  const [via, setVia] = useState<'voice' | 'text'>('text');
  const rec = useRef<Recording | null>(null);
  useEffect(() => () => rec.current?.cancel(), []);

  async function toggle() {
    setMsg('');
    if (state === 'listening') {
      setState('processing');
      try {
        const wav = await rec.current!.stop();
        const r = await transcribe(wav, lang);
        if (r.transcript) { setText(r.transcript); setVia('voice'); setMsg(r.demo ? 'Voice AI not configured — please check the text below or type your own.' : 'Check the text below, fix anything, then continue.'); }
        else setMsg('Could not understand the audio. Please type instead.');
      } catch { setMsg('Recording failed. Please type instead.'); }
      setState('idle');
      return;
    }
    try { rec.current = await startRecording(() => {}); setState('listening'); }
    catch { setMsg('Microphone is not available or permission was denied. You can type instead.'); }
  }
  return (
    <div className="card">
      <label className="field" style={{ marginBottom: 8 }}>
        <span>{label}</span>
        <textarea value={text} onChange={(e) => { setText(e.target.value); setVia('text'); }} placeholder={placeholder} lang={lang} />
      </label>
      <div className="btn-row">
        <button type="button" className={`btn ${state === 'listening' ? 'btn-danger' : 'btn-soft'}`} onClick={toggle} disabled={state === 'processing'} aria-pressed={state === 'listening'}>
          <Icon name="mic" size={18} /> {state === 'listening' ? 'Stop' : state === 'processing' ? 'Processing…' : 'Speak'}
        </button>
        <button type="button" className="btn btn-primary" disabled={!text.trim() || busy || state !== 'idle'} onClick={() => onText(text.trim(), via)}>Continue <Icon name="arrow" size={18} /></button>
      </div>
      <p className="muted mt-sm" role="status" aria-live="polite">{state === 'listening' ? 'Listening… tap Stop when you finish.' : msg || 'The microphone starts only when you tap Speak.'}</p>
    </div>
  );
}

// ---------------- place picker: geocode → confirm a candidate; manual list when geocoding fails ----------------
export function PlacePicker({ value, onChange, initialText = '', label = 'Area / locality' }: { value: Place | null; onChange: (p: Place | null) => void; initialText?: string; label?: string }) {
  const [q, setQ] = useState(initialText);
  const [cands, setCands] = useState<(Place & { approximate?: boolean })[] | null>(null);
  const [manual, setManual] = useState<Place[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setQ(initialText); }, [initialText]);
  // 📍 One-time location read, only after the tap. Matched to the nearest known area ON the device; only the area is used.
  const [near, setNear] = useState<{ place: Place; km: number }[] | null>(null);
  const [locating, setLocating] = useState(false);
  function locate() {
    setErr(''); setCands(null); setManual(null); setNear(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) { setErr('Location isn’t available in this browser. Type your area instead.'); return; }
    if (!window.isSecureContext) { setErr('Location needs a secure (https) page. Type your area instead.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition((pos) => {
      setLocating(false);
      const hits = nearestLocalities(pos.coords.latitude, pos.coords.longitude);
      if (!hits.length) { setErr('We couldn’t match your location to a Hyderabad area we cover. Type your area or pick it from the list.'); void mk<{ localities: Place[] }>('localities').then((r) => setManual(r.localities)).catch(() => {}); return; }
      setNear(hits.map(({ loc, km }) => ({ km, place: { name: loc.name, lat: loc.lat, lng: loc.lng, display: loc.display, source: 'Detected near you (approximate area)' } })));
    }, (e) => {
      setLocating(false);
      setErr(e.code === e.PERMISSION_DENIED ? 'Location permission was denied. You can type your area instead.' : 'We couldn’t get your location. Check that location is on, or type your area.');
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 120000 });
  }
  async function find() {
    setBusy(true); setErr(''); setCands(null); setManual(null); setNear(null);
    try { const r = await mk<{ candidates: Place[]; ambiguous: boolean }>('geocode?q=' + encodeURIComponent(q)); setCands(r.candidates); if (!r.candidates.length) throw new Error('none'); }
    catch (e) {
      setErr(e instanceof ApiError && e.status === 503 ? 'Place lookup is unavailable right now. Pick your area from the list.' : 'We could not find that place in Hyderabad. Pick your area from the list.');
      try { setManual((await mk<{ localities: Place[] }>('localities')).localities); } catch { /* ignore */ }
    }
    setBusy(false);
  }
  const list = manual ?? cands;
  return (
    <fieldset className="field" style={{ border: 0, padding: 0 }}>
      <legend style={{ fontWeight: 600, marginBottom: 6 }}>{label}</legend>
      {value ? (
        <div className="card tint row between" style={{ padding: '10px 12px' }}>
          <span style={{ minWidth: 0 }}><strong><Icon name="pin" size={16} /> {value.name}</strong><br /><small className="muted">{value.source?.startsWith('Detected') ? 'Detected near you · approximate area' : 'Hyderabad · approximate area'}</small></span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>Change</button>
        </div>
      ) : (
        <>
          <div className="row">
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. LB Nagar, Kukatpally" aria-label={label} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void find(); } }} />
            <button type="button" className="btn btn-soft" onClick={find} disabled={!q.trim() || busy}>{busy ? '…' : 'Find'}</button>
          </div>
          <button type="button" className="btn btn-ghost btn-sm mt-sm" onClick={locate} disabled={locating} style={{ paddingLeft: 0 }}>
            <Icon name="locate" size={16} /> {locating ? 'Finding your area…' : 'Use my current location'}
          </button>
          {near && (
            <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0', display: 'grid', gap: 6 }}>
              <li className="muted">Is this your area? Tap to confirm:</li>
              {near.map(({ place, km }, i) => (
                <li key={place.name}><button type="button" className={`chip q${i === 0 ? ' on' : ''}`} onClick={() => onChange(place)}><Icon name="pin" size={16} /> {place.name} <small style={{ opacity: 0.8 }}>· about {km < 1 ? 'under 1' : km.toFixed(1)} km away</small></button></li>
              ))}
              <li className="muted k-small">Only the area is saved — never your exact location.</li>
            </ul>
          )}
          {err && <p role="alert" className="muted mt-sm">{err}</p>}
          {list && list.length > 0 && (
            <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'grid', gap: 6 }}>
              <li className="muted">Tap the correct place to confirm it:</li>
              {list.slice(0, manual ? 40 : 5).map((c) => (
                <li key={`${c.lat},${c.lng},${c.name}`}><button type="button" className="chip q" onClick={() => onChange({ name: c.name, lat: c.lat, lng: c.lng, display: c.display, source: c.source })}>{c.display ?? c.name}</button></li>
              ))}
            </ul>
          )}
        </>
      )}
    </fieldset>
  );
}

export function useBusy() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true); setError('');
    try { return await fn(); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return { busy, error, run, setError };
}

/** Prepared evaluation accounts only: an honest note + reset of this table's own space. */
export function SpaceNote({ env }: { env: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'err'>('idle');
  if (!/^w\d$/.test(env)) return null;
  const reset = async () => {
    if (!confirm('Reset this space to its starting records? Everything done in this space so far will be cleared.')) return;
    setState('busy');
    try { await api('/api/demo', 'POST', {}); setState('done'); setTimeout(() => window.location.reload(), 600); } catch { setState('err'); }
  };
  return (
    <div className="k-note mt" style={{ alignItems: 'center' }}>
      <Icon name="info" size={18} />
      <span style={{ flex: 1 }} className="k-small">Sample account · the people and records in this space are fictional.{state === 'err' && ' Reset failed, try again.'}{state === 'done' && ' Reset done.'}</span>
      <button type="button" className="btn btn-soft btn-sm" onClick={reset} disabled={state === 'busy'}><Icon name="refresh" size={14} /> {state === 'busy' ? 'Resetting…' : 'Reset space'}</button>
    </div>
  );
}

/** Add or change a password for a real account (e.g. one first created with a mobile code). */
export function SetPasswordCard({ env, hasPassword }: { env: string; hasPassword?: boolean }) {
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [done, setDone] = useState(false);
  const { busy, error, run } = useBusy();
  if (env !== 'live') return null;
  const ok = pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
  const save = () => run(async () => { await api('/api/auth/set-password', 'POST', { password: pw, current: cur }); setDone(true); setPw(''); setCur(''); });
  if (!open) return <button type="button" className="btn btn-outline block mt" onClick={() => setOpen(true)}><Icon name="lock" size={18} /> {hasPassword ? 'Change password' : 'Set a password'}</button>;
  return (
    <form className="k-section" onSubmit={(e) => { e.preventDefault(); if (ok) void save(); }} style={{ display: 'grid', gap: 10 }}>
      <strong className="row" style={{ gap: 8 }}><Icon name="lock" size={18} /> {hasPassword ? 'Change password' : 'Set a password'}</strong>
      <p className="muted k-small">Then you can log in with your mobile number or email and this password — no code needed.</p>
      {done && <Notice>Password saved. You can now log in with it.</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      {hasPassword && <input className="input" type="password" value={cur} onChange={(e) => setCur(e.target.value)} placeholder="Current password" autoComplete="current-password" aria-label="Current password" />}
      <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" autoComplete="new-password" aria-label="New password" />
      <p className={`k-small ${pw && !ok ? 'terra' : 'muted'}`}>At least 8 characters, with a letter and a number.</p>
      <div className="btn-row"><button type="button" className="btn btn-soft" onClick={() => setOpen(false)}>Close</button><button className="btn btn-primary" disabled={busy || !ok}>{busy ? 'Saving…' : 'Save password'}</button></div>
    </form>
  );
}
