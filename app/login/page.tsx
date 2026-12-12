'use client';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { AuthShell, Stepper, Tabs } from '@/components/kit';
import { LangPicker } from '@/components/ui';
import { api, Notice, useBusy, type Me } from '@/lib/mk';
import { useTx } from '@/lib/tx';
import { setTabSession } from '@/lib/tabsession';

interface Info { user: (Me & { onboarded?: boolean }) | null; demoMode: boolean; sms: boolean; passwordLogin?: boolean }
const go = (u: Me) => (!u.onboarded ? '/onboarding' : u.role === 'household' ? '/h' : '/home');

function Login() {
  const router = useRouter();
  const sp = useSearchParams();
  const tx = useTx();
  const [info, setInfo] = useState<Info | null>(null);
  const [tab, setTab] = useState<'login' | 'signup'>(sp.get('mode') === 'signup' ? 'signup' : 'login');
  const [step, setStep] = useState<'form' | 'code' | 'role'>('form');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [devCode, setDevCode] = useState('');
  const [ticket, setTicket] = useState('');
  const [role, setRole] = useState<'worker' | 'household' | null>(null);
  const [left, setLeft] = useState(0);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const { busy, error, run, setError } = useBusy();

  useEffect(() => {
    // No auto-redirect: a signed-in browser can still sign in with another account in this tab (per-tab sessions).
    api<Info>('/api/auth/me').then(setInfo).catch(() => setError('Could not reach the server. Please retry.'));
  }, [setError]);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);

  const digits = phone.replace(/\D/g, '');
  const otp = code.join('');
  const [method, setMethod] = useState<'otp' | 'password'>(sp.get('method') === 'otp' ? 'otp' : 'password');
  const [signupMethod, setSignupMethod] = useState<'phone_pw' | 'email_pw' | 'otp'>('phone_pw');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const pwOk = password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const passwordLogin = () => run(async () => { const r = await api<{ user: Me; token?: string }>('/api/auth/password', 'POST', { username, password }); setTabSession(r.token); router.replace(go(r.user)); });
  // Password sign-up: details first, then the role step creates the account.
  const register = () => run(async () => {
    const r = await api<{ token?: string }>('/api/auth/register', 'POST', { method: signupMethod === 'email_pw' ? 'email' : 'phone', phone: digits, email: email.trim(), password, name, role, lang: info?.user?.lang });
    setTabSession(r.token); router.replace('/onboarding');
  });
  const request = () => run(async () => {
    const r = await api<{ cooldownSec: number; devCode?: string }>('/api/auth/otp-request', 'POST', { phone: digits });
    setDevCode(r.devCode ?? ''); setLeft(r.cooldownSec); setStep('code'); setCode(['', '', '', '', '', '']);
    setTimeout(() => boxes.current[0]?.focus(), 50);
  });
  const verify = () => run(async () => {
    const r = await api<{ user?: Me; needsSignup?: boolean; ticket?: string; token?: string }>('/api/auth/otp-verify', 'POST', { phone: digits, code: otp });
    if (r.user) { setTabSession(r.token); router.replace(go(r.user)); } else { setTicket(r.ticket!); setStep('role'); }
  });
  const signup = () => run(async () => { const r = await api<{ token?: string }>('/api/auth/signup', 'POST', { phone: digits, ticket, name, role }); setTabSession(r.token); router.replace('/onboarding'); });
  const setDigit = (i: number, v: string) => {
    const d = v.replace(/\D/g, '');
    if (d.length > 1) { const all = d.slice(0, 6).split(''); setCode([...all, ...Array(6 - all.length).fill('')]); boxes.current[Math.min(5, all.length)]?.focus(); return; }
    const next = [...code]; next[i] = d; setCode(next);
    if (d && i < 5) boxes.current[i + 1]?.focus();
  };
  const back = step === 'form' ? undefined : () => setStep(step === 'role' && signupMethod === 'otp' ? 'code' : 'form');
  const steps = [tx('Create Account'), tx('Choose Role'), tx('Set Up Profile')];

  // ---------- OTP ----------
  if (step === 'code') return (
    <AuthShell onBack={back}>
      <Stepper steps={steps} current={0} />
      <h1>{tx('Verify OTP')}</h1>
      <p className="k-lead">Enter the 6-digit code sent to +91 {digits.slice(0, 5)} {digits.slice(5)}</p>
      <div className="k-otp-art" aria-hidden="true"><span className="phone" /><span className="msg">******</span><span className="lock"><Icon name="lock" size={26} /></span></div>
      {devCode && <Notice>{info?.sms ? 'We couldn’t deliver an SMS to this number, so this evaluation build shows the code here instead' : 'No SMS is sent in this evaluation build'}. Your code is <strong>{devCode}</strong>. Accounts created this way are not marked “phone verified”.</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      <form onSubmit={(e) => { e.preventDefault(); if (otp.length === 6) void verify(); }}>
        <div className="k-otp" role="group" aria-label="6-digit code">
          {code.map((c, i) => <input key={i} ref={(el) => { boxes.current[i] = el; }} value={c} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={6} aria-label={`Digit ${i + 1}`} onChange={(e) => setDigit(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Backspace' && !c && i > 0) boxes.current[i - 1]?.focus(); }} />)}
        </div>
        <button className="btn btn-primary block mt" disabled={busy || otp.length !== 6}>{busy ? '…' : tx('Verify OTP')} <Icon name="arrow" /></button>
      </form>
      <div className="btn-row mt-sm">
        <button className="btn btn-ghost" disabled={left > 0 || busy} onClick={request}>{left > 0 ? `Resend in ${left}s` : 'Resend code'}</button>
        <button className="btn btn-ghost" onClick={() => setStep('form')}>Change number</button>
      </div>
      <p className="muted k-small" style={{ textAlign: 'center' }}>Codes expire in 5 minutes. After 5 wrong tries, request a new code.</p>
    </AuthShell>
  );

  // ---------- choose role (new accounts) ----------
  if (step === 'role') return (
    <AuthShell onBack={back}>
      <Stepper steps={steps} current={1} />
      <h1>{tx('Choose your experience')}</h1>
      <p className="k-lead">Tell us how you want to use KaamSakshi. Your account type is never switched silently.</p>
      {error && <Notice kind="error">{error}</Notice>}
      {(tab === 'login' || !name.trim()) && (
        <label className="k-input mt"><Icon name="user" /><span className="sr-only">{tx('Full name')}</span><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={tx('Full name')} autoComplete="name" /></label>
      )}
      {([
        ['household', 'I’m a Household', 'Find, hire and manage trusted help for your home and family.', '/img/role-household.webp', [['search', 'Find workers'], ['calendar', 'Book & schedule'], ['shieldcheck', 'Clear terms']]],
        ['worker', 'I’m a Worker', 'Find work, set your availability, track earnings and build your work identity.', '/img/role-worker.webp', [['calendar', 'Share availability'], ['rupee', 'Track earnings'], ['bars', 'Grow your work']]],
      ] as const).map(([r, title, d, img, feats]) => (
        <button key={r} type="button" className="k-role-card" aria-pressed={role === r} onClick={() => setRole(r)}>
          <span className="photo"><Image src={img} alt="" fill sizes="260px" /></span>
          {role === r && <span className="tick"><Icon name="check" size={18} stroke={3} /></span>}
          <span className="txt">
            <span className="ttl"><span className="ic"><Icon name={r === 'household' ? 'home' : 'briefcase'} size={26} /></span>{tx(title)}</span>
            <span className="muted">{tx(d)}</span>
            <span className="feats">{feats.map(([ic, l]) => <span key={l}><Icon name={ic} size={20} />{l}</span>)}</span>
          </span>
        </button>
      ))}
      <button className="btn btn-primary block mt" disabled={busy || !role || !name.trim()} onClick={tab === 'signup' && signupMethod !== 'otp' ? register : signup}>{busy ? '…' : tx('Continue')} <Icon name="arrow" /></button>
    </AuthShell>
  );

  // ---------- login / sign up ----------
  return (
    <AuthShell people right={<LangPicker />}>
      <h1>{tab === 'login' ? tx('Welcome back!') : tx('Create your KaamSakshi account')}</h1>
      <p className="k-lead">{tab === 'login' ? 'Login to continue to your KaamSakshi account.' : 'Join the platform that connects workers and households for trusted, dignified work.'}</p>
      {info?.user && (
        <div className="k-note mt" style={{ alignItems: 'center' }}>
          <Icon name="user" size={18} />
          <span style={{ flex: 1 }} className="k-small">Signed in as <strong>{info.user.name}</strong>. Sign in below to use another account <strong>in this tab only</strong>.</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => router.replace(go(info.user!))}>Continue</button>
        </div>
      )}
      <div className="mt"><Tabs label="Login or sign up" value={tab} onChange={setTab} items={[{ id: 'login', label: tx('Login') }, { id: 'signup', label: tx('Sign Up') }]} /></div>
      {error && <Notice kind="error">{error}</Notice>}
      {tab === 'login' ? (
        <div className="k-seg" role="group" aria-label="Sign-in method" style={{ marginBottom: 12, justifyContent: 'center' }}>
          <button type="button" aria-pressed={method === 'password'} onClick={() => setMethod('password')}><Icon name="lock" size={14} /> Password</button>
          <button type="button" aria-pressed={method === 'otp'} onClick={() => setMethod('otp')}><Icon name="phone" size={14} /> Mobile OTP</button>
        </div>
      ) : (
        <div className="k-seg" role="group" aria-label="Sign-up method" style={{ marginBottom: 12, justifyContent: 'center' }}>
          <button type="button" aria-pressed={signupMethod === 'phone_pw'} onClick={() => setSignupMethod('phone_pw')}><Icon name="phone" size={14} /> Mobile + password</button>
          <button type="button" aria-pressed={signupMethod === 'email_pw'} onClick={() => setSignupMethod('email_pw')}><Icon name="chat" size={14} /> Email + password</button>
          <button type="button" aria-pressed={signupMethod === 'otp'} onClick={() => setSignupMethod('otp')}><Icon name="key" size={14} /> Mobile OTP</button>
        </div>
      )}
      {tab === 'login' && method === 'password' ? (
        <form onSubmit={(e) => { e.preventDefault(); if (username.trim() && password) void passwordLogin(); }} style={{ display: 'grid', gap: 12 }}>
          <label className="k-input"><Icon name="user" /><span className="sr-only">Mobile number, email or username</span><input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Mobile number, email or username" autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
          <label className="k-input"><Icon name="lock" /><span className="sr-only">Password</span><input type={showPw ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" autoComplete="current-password" /><button type="button" className="icon-btn" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Hide password' : 'Show password'}><Icon name="eye" size={18} /></button></label>
          <button className="btn btn-primary block" disabled={busy || !username.trim() || !password}>{busy ? '…' : tx('Login')} <Icon name="arrow" /></button>
          <p className="muted k-small" style={{ textAlign: 'center' }}>Signed up with a mobile code? Log in with <button type="button" className="k-link" onClick={() => setMethod('otp')}>Mobile OTP</button>, then set a password in Profile.</p>
        </form>
      ) : tab === 'signup' && signupMethod !== 'otp' ? (
        <form onSubmit={(e) => { e.preventDefault(); if (name.trim() && pwOk && (signupMethod === 'email_pw' ? emailOk : digits.length === 10)) setStep('role'); }} style={{ display: 'grid', gap: 12 }}>
          <label className="k-input"><Icon name="user" /><span className="sr-only">{tx('Full name')}</span><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={tx('Full name')} autoComplete="name" /></label>
          {signupMethod === 'email_pw'
            ? <label className="k-input"><Icon name="chat" /><span className="sr-only">Email</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" autoComplete="email" autoCapitalize="none" /></label>
            : <label className="k-phone"><Icon name="phone" /><span className="cc">+91</span><span className="sr-only">{tx('Enter your mobile number')}</span><input inputMode="numeric" autoComplete="tel-national" maxLength={11} value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, ''))} placeholder="98765 43210" /></label>}
          <label className="k-input"><Icon name="lock" /><span className="sr-only">Create password</span><input type={showPw ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Create password" autoComplete="new-password" /><button type="button" className="icon-btn" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Hide password' : 'Show password'}><Icon name="eye" size={18} /></button></label>
          <p className={`k-small ${password && !pwOk ? 'terra' : 'muted'}`} style={{ marginTop: -4 }}><Icon name="info" size={14} /> At least 8 characters, with a letter and a number.</p>
          <div className="k-note"><Icon name="shieldcheck" size={20} /><span>Your {signupMethod === 'email_pw' ? 'email' : 'number'} is private and never shown to workers or households.</span></div>
          <button className="btn btn-primary block" disabled={busy || !name.trim() || !pwOk || (signupMethod === 'email_pw' ? !emailOk : digits.length !== 10)}>{tx('Continue')} <Icon name="arrow" /></button>
        </form>
      ) : (
      <form onSubmit={(e) => { e.preventDefault(); if (digits.length === 10) void request(); }} style={{ display: 'grid', gap: 12 }}>
        {tab === 'signup' && <label className="k-input"><Icon name="user" /><span className="sr-only">{tx('Full name')}</span><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={tx('Full name')} autoComplete="name" /></label>}
        <label className="k-phone"><Icon name="phone" /><span className="cc">+91</span><span className="sr-only">{tx('Enter your mobile number')}</span><input inputMode="numeric" autoComplete="tel-national" maxLength={11} value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, ''))} placeholder="98765 43210" /></label>
        <div className="k-note"><Icon name="shieldcheck" size={20} /><span>{tx('Your number is kept private and secure.')} It is never shown to workers or households.</span></div>
        <button className="btn btn-primary block" disabled={busy || digits.length !== 10 || (tab === 'signup' && !name.trim())}>{busy ? '…' : tx('Send OTP')} <Icon name="arrow" /></button>
        {info && !info.sms && !info.demoMode && <p className="muted k-small">SMS sign-in is not configured on this server yet.</p>}
      </form>
      )}

    </AuthShell>
  );
}

export default function Page() { return <Suspense><Login /></Suspense>; }
