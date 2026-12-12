'use client';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Icon, Logo } from '@/components/Icon';
import { speak, useStore } from '@/lib/store';
import { LANGS } from '@/lib/i18n';

export default function LanguagePage() {
  const { lang, t, setSettings } = useStore();
  const router = useRouter();
  return (
    <div className="screen lang-screen">
      <Image src="/img/home-woman-home-background.png" alt="" fill sizes="480px" className="lang-bg" />
      <div className="lang-veil" aria-hidden="true" />
      <main id="main" className="lang-body">
        <button className="icon-btn" onClick={() => router.push('/')} aria-label={t('back')}><Icon name="back" /></button>
        <div className="brand center"><Logo size={40} /><span>KaamSakshi</span></div>
        <h1 className="center lang-title">{t('chooseLang')}</h1>
        <p className="center muted">{t('changeLater')}</p>
        <div role="radiogroup" aria-label={t('chooseLang')} className="lang-list">
          {LANGS.map((l) => {
            const on = l.id === lang;
            return (
              <button key={l.id} role="radio" aria-checked={on} className={`lang-opt${on ? ' on' : ''}`} onClick={() => setSettings({ lang: l.id })}>
                <span className="glyph">{l.glyph}</span>
                <span className="grow"><b>{l.native}</b><small>{l.english}</small></span>
                <span className="radio">{on && <Icon name="check" size={18} stroke={3} />}</span>
              </button>
            );
          })}
        </div>
        <button className="hear" onClick={() => speak(t('sample'), lang)}>
          <span className="ic"><Icon name="volume" /></span>
          <span className="grow"><b>{t('tapToHear')}</b><small>{t('howSounds')}</small></span>
          <span className="play"><Icon name="play" size={18} /></span>
        </button>
        <button className="btn btn-primary block lang-cta" onClick={() => { setSettings({ onboarded: true }); router.push('/home'); }}>
          {t('continue')} <Icon name="arrow" />
        </button>
      </main>
      <style>{`
        .lang-screen { min-height: 100dvh; overflow: hidden; }
        .lang-bg { object-fit: cover; object-position: 100% 20%; opacity: .35; filter: blur(2px) saturate(.9); }
        .lang-veil { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 40%, rgba(251,246,236,.97) 45%, rgba(251,246,236,.75) 100%); }
        .lang-body { position: relative; z-index: 1; min-height: 100dvh; display: flex; flex-direction: column; padding: calc(env(safe-area-inset-top,0px) + 12px) 22px calc(24px + var(--safe-b)); animation: enter .3s ease-out both; }
        .center { text-align: center; justify-content: center; }
        .lang-title { margin: 22px 0 8px; font-size: 2rem; }
        .lang-list { display: grid; gap: 14px; margin: 28px 0 20px; }
        .lang-opt { display: flex; align-items: center; gap: 16px; padding: 16px 18px; min-height: 84px; border-radius: 20px; background: var(--ivory); border: 1.5px solid var(--line); box-shadow: var(--shadow); text-align: left; transition: border-color .2s, background .2s; }
        .lang-opt.on { background: var(--sage-50); border-color: var(--forest); }
        .lang-opt .glyph { width: 54px; height: 54px; border-radius: 14px; display: grid; place-items: center; font-size: 1.6rem; font-weight: 700; background: var(--ivory); border: 1px solid var(--line); }
        .lang-opt.on .glyph { background: var(--forest); color: #fff; border-color: var(--forest); }
        .lang-opt b { display: block; font-size: 1.25em; }
        .lang-opt small { color: var(--muted); font-size: .95em; }
        .grow { flex: 1; }
        .radio { width: 30px; height: 30px; border-radius: 50%; border: 2px solid #9aa39b; display: grid; place-items: center; color: #fff; }
        .lang-opt.on .radio { background: var(--forest); border-color: var(--forest); }
        .hear { display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-radius: 18px; background: var(--sage-50); text-align: left; border: 1px solid var(--sage-200); }
        .hear small { display: block; color: var(--ink-2); }
        .hear .play { width: 44px; height: 44px; border-radius: 50%; border: 2px solid var(--forest); color: var(--forest); display: grid; place-items: center; }
        .lang-cta { margin-top: auto; } .hear { margin-bottom: 24px; }
      `}</style>
    </div>
  );
}
