'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Icon, Logo, type IconName } from '@/components/Icon';
import { LangPicker } from '@/components/ui';
import { useStore } from '@/lib/store';
import { useTx } from '@/lib/tx';

const FEATURES: [IconName, string][] = [['mic', 'Talk naturally (voice-first)'], ['calendar', 'Manage work & schedules'], ['shieldcheck', 'Simple, safe & private']];

export default function Landing() {
  const { t } = useStore();
  const tx = useTx();
  const router = useRouter();

  // Returning users: signed-in accounts go straight to their own dashboard; logged-out visitors see this page.
  useEffect(() => {
    fetch('/api/auth/me').then((r) => r.json()).then((r) => {
      if (r.user) router.replace(!r.user.onboarded ? '/onboarding' : r.user.role === 'household' ? '/h' : '/home');
    }).catch(() => {});
  }, [router]);

  return (
    <div className="screen landing">
      <div className="landing-leaves" aria-hidden="true" />
      <main id="main" className="landing-body">
        <div className="landing-top">
          <span style={{ width: 44 }} />
          <div className="brand landing-brand"><Logo size={46} /><span>KaamSakshi</span></div>
          <LangPicker />
        </div>
        <h1 className="landing-title">{tx('Work, People and Homes')} <em>{tx('Connected')}</em>
          <svg className="landing-swash" viewBox="0 0 220 12" aria-hidden="true"><path d="M4 9c50-7 130-9 212-3" stroke="var(--forest-500)" strokeWidth="4" fill="none" strokeLinecap="round" /></svg>
        </h1>
        <p className="landing-tag">{t('tagline')}</p>
        <p className="landing-sub">{tx('A voice-first platform for domestic and care work.')}</p>

        <div className="landing-people">
          <Image src="/img/landing-people.webp" alt="A domestic worker and a household member smiling at each other" fill priority sizes="(max-width: 480px) 100vw, 480px" />
          <span className="landing-node" aria-hidden="true"><Logo size={44} /></span>
          <span className="landing-chip left"><Icon name="user" size={22} /> {tx('Find & manage work')}</span>
          <span className="landing-chip right"><Icon name="home" size={22} /> {tx('Find & hire trusted help')}</span>
        </div>

        <ul className="landing-feats">
          {FEATURES.map(([ic, l]) => <li key={l}><span className="ic"><Icon name={ic} size={24} /></span>{tx(l)}</li>)}
        </ul>

        <div className="landing-actions">
          <Link href="/login?mode=signup" className="btn btn-primary block"><Icon name="phone" size={20} /> {tx('Get Started')}</Link>
          <Link href="/login" className="btn btn-outline block">{tx('Login')}</Link>
          <Link href="/language" className="landing-local">Use the worker diary on this phone only (no account) →</Link>
        </div>
      </main>
      <style>{`
        .landing { min-height: 100dvh; overflow: hidden; background: linear-gradient(180deg, #fdf8ef 0%, var(--cream) 60%, #eef4e4 100%); }
        .landing-leaves { position: absolute; inset: 0 0 auto 0; height: 160px; pointer-events: none; background: url('/img/auth-bg.webp') top center / 100% auto no-repeat; opacity: .9; -webkit-mask-image: linear-gradient(180deg, #000 30%, transparent); mask-image: linear-gradient(180deg, #000 30%, transparent); }
        .landing-body { position: relative; z-index: 1; display: flex; flex-direction: column; min-height: 100dvh; padding: calc(env(safe-area-inset-top,0px) + 12px) 20px calc(20px + var(--safe-b)); animation: enter .4s ease-out both; }
        .landing-top { display: flex; align-items: center; justify-content: space-between; }
        .landing-brand { font-size: 1.9rem; }
        .landing-title { position: relative; margin-top: 18px; text-align: center; font-size: clamp(2rem, 9vw, 2.6rem); line-height: 1.12; }
        html[lang='te'] .landing-title, html[lang='hi'] .landing-title { font-size: clamp(1.7rem, 7.5vw, 2.2rem); line-height: 1.35; }
        .landing-title em { color: var(--forest); font-style: italic; }
        .landing-swash { display: block; width: 170px; height: 12px; margin: 2px auto 0; }
        .landing-tag { margin-top: 10px; text-align: center; font-weight: 700; color: var(--forest-700); }
        .landing-sub { margin-top: 4px; text-align: center; color: var(--ink-2); }
        .landing-people { position: relative; height: 300px; margin: 14px -20px 0; }
        .landing-people img { object-fit: cover; object-position: 50% 30%; -webkit-mask-image: linear-gradient(180deg, transparent 0, #000 12%, #000 72%, transparent 100%); mask-image: linear-gradient(180deg, transparent 0, #000 12%, #000 72%, transparent 100%); }
        .landing-node { position: absolute; left: 50%; top: 46%; transform: translate(-50%, -50%); display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 8px rgba(255,255,255,.5), var(--shadow-lg); }
        .landing-chip { position: absolute; bottom: 22%; display: inline-flex; align-items: center; gap: 8px; max-width: 46%; padding: 8px 14px; border-radius: 999px; background: rgba(238,244,226,.95); color: var(--forest-700); font-weight: 600; font-size: .9rem; box-shadow: var(--shadow); }
        .landing-chip.left { left: 18px; } .landing-chip.right { right: 18px; }
        .landing-feats { list-style: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 0; margin: 4px 0 0; text-align: center; font-size: .9rem; font-weight: 500; }
        .landing-feats li { display: grid; justify-items: center; gap: 6px; padding: 0 4px; }
        .landing-feats li + li { border-left: 1px solid var(--line); }
        .landing-actions { margin-top: auto; padding-top: 18px; display: grid; gap: 10px; }
        .landing-actions .k-or { margin: 2px 0; }
        .landing-local { text-align: center; color: var(--forest); font-weight: 600; font-size: .92rem; padding: 8px; }
      `}</style>
    </div>
  );
}
