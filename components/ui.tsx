'use client';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, Logo, type IconName } from './Icon';
import { useStore } from '@/lib/store';
import { LANGS } from '@/lib/i18n';
import { pendingByHousehold, type PayStatus } from '@/lib/data';
import type { Key } from '@/lib/i18n';

// ---------------- header ----------------
export function AppHeader({ back, right }: { back?: boolean | string; right?: ReactNode }) {
  const router = useRouter();
  const { t, data } = useStore();
  const [menu, setMenu] = useState(false);
  const hasAlerts = pendingByHousehold(data.records).length > 0;
  return (
    <header className="app-header">
      {back ? (
        <button className="icon-btn" onClick={() => (typeof back === 'string' ? router.push(back) : router.back())} aria-label={t('back')}>
          <Icon name="back" />
        </button>
      ) : (
        <button className="icon-btn" onClick={() => setMenu(true)} aria-label={t('menu')} aria-expanded={menu}>
          <Icon name="menu" />
        </button>
      )}
      <Link href="/home" className="brand" aria-label="KaamSakshi home">
        <Logo size={32} />
        <span>KaamSakshi</span>
      </Link>
      <div className="header-right">
        {right ?? (
          <>
            <LangPicker />
            <Link href="/reminders" className="icon-btn bell" aria-label={t('notifications')}>
              <Icon name="bell" />
              {hasAlerts && <span className="dot" />}
            </Link>
          </>
        )}
      </div>
      {menu && <MenuDrawer onClose={() => setMenu(false)} />}
    </header>
  );
}

export function LangPicker() {
  const { lang, setSettings, t } = useStore();
  return (
    <label className="lang-pill">
      <span className="sr-only">{t('language')}</span>
      <select value={lang} onChange={(e) => setSettings({ lang: e.target.value as typeof lang })}>
        {LANGS.map((l) => (
          <option key={l.id} value={l.id}>{l.native}</option>
        ))}
      </select>
      <Icon name="down" size={16} />
    </label>
  );
}

const MENU: { href: string; icon: IconName; k: Key }[] = [
  { href: '/voice', icon: 'mic', k: 'qaLog' },
  { href: '/ask', icon: 'sparkle', k: 'askKS' },
  { href: '/earnings', icon: 'bars', k: 'myEarnings' },
  { href: '/history', icon: 'file', k: 'myHistory' },
  { href: '/passport', icon: 'id', k: 'passport' },
  { href: '/agreements', icon: 'handshake', k: 'agreements' },
  { href: '/reminders', icon: 'bell', k: 'reminders' },
  { href: '/welfare', icon: 'heart', k: 'resources' },
  { href: '/profile', icon: 'user', k: 'myProfile' },
  { href: '/profile#settings', icon: 'settings', k: 'settings' },
  { href: '/profile#privacy', icon: 'shield', k: 'privacy' },
];

function MenuDrawer({ onClose }: { onClose: () => void }) {
  const { t, data, lang } = useStore();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('a,button')?.focus();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <nav className="drawer" ref={ref} onClick={(e) => e.stopPropagation()} aria-label={t('menu')}>
        <div className="drawer-head">
          <Avatar size={48} />
          <div>
            <strong>{data.profile.name[lang] || data.profile.name.en || '—'}</strong>
            <small>{data.profile.area}</small>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t('close')}><Icon name="x" /></button>
        </div>
        {[{ href: '/availability', icon: 'calendar' as IconName, label: 'My availability' }, { href: '/opportunities', icon: 'handshake' as IconName, label: 'Find work' }, { href: '/deals', icon: 'bell' as IconName, label: 'Invitations & arrangements' }, { href: '/profile', icon: 'user' as IconName, label: 'Account & sign out' }].map((m) => (
          <Link key={m.href} href={m.href} className="drawer-link" onClick={onClose}>
            <span className="ic"><Icon name={m.icon} size={20} /></span>
            {m.label}
            <Icon name="right" size={18} className="chev" />
          </Link>
        ))}
        {MENU.map((m) => (
          <Link key={m.href} href={m.href} className="drawer-link" onClick={onClose}>
            <span className="ic"><Icon name={m.icon} size={20} /></span>
            {t(m.k)}
            <Icon name="right" size={18} className="chev" />
          </Link>
        ))}
      </nav>
    </div>
  );
}

// ---------------- bottom navigation ----------------
const NAV: { href: string; icon: IconName; k: Key }[] = [
  { href: '/home', icon: 'home', k: 'navHome' },
  { href: '/earnings', icon: 'bars', k: 'navEarnings' },
  { href: '/voice', icon: 'mic', k: 'navVoice' },
  { href: '/history', icon: 'file', k: 'navHistory' },
  { href: '/profile', icon: 'user', k: 'navProfile' },
];

export function BottomNav() {
  const path = usePathname();
  const { t } = useStore();
  return (
    <nav className="bottom-nav" aria-label="Main">
      {NAV.map((n) => {
        const active = path === n.href || (n.href !== '/home' && path.startsWith(n.href));
        if (n.href === '/voice')
          return (
            <Link key={n.href} href="/voice" className="nav-voice" aria-label={t('navVoice')} aria-current={active ? 'page' : undefined}>
              <Icon name="mic" size={30} />
            </Link>
          );
        return (
          <Link key={n.href} href={n.href} className={`nav-item${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}>
            <Icon name={n.icon} size={24} />
            <span>{t(n.k)}</span>
          </Link>
        );
      })}
    </nav>
  );
}

// ---------------- page shell ----------------
export function Screen({ children, back, nav = true, className = '', right }: { children: ReactNode; back?: boolean | string; nav?: boolean; className?: string; right?: ReactNode }) {
  return (
    <div className={`screen ${nav ? 'has-nav' : ''} ${className}`}>
      <div className="leaf-top" aria-hidden="true" />
      <AppHeader back={back} right={right} />
      <main id="main" className="screen-body">{children}</main>
      {nav && <BottomNav />}
    </div>
  );
}

export function PageTitle({ title, sub, art }: { title: string; sub?: string; art?: IconName }) {
  return (
    <div className="page-title">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {art && <div className="title-art" aria-hidden="true"><Icon name={art} size={40} stroke={1.6} /></div>}
    </div>
  );
}

// ---------------- small pieces ----------------
export function StatusPill({ status }: { status: PayStatus }) {
  const { t } = useStore();
  const icon: IconName = status === 'paid' ? 'check' : 'hourglass';
  return (
    <span className={`pill pill-${status}`}>
      <Icon name={icon} size={14} />
      {t(status)}
    </span>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={checked} aria-label={label} className={`toggle${checked ? ' on' : ''}`} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} role="tab" aria-selected={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Bars({ values, labels, highlightLast = true, height = 120, format }: { values: number[]; labels?: string[]; highlightLast?: boolean; height?: number; format?: (n: number) => string }) {
  const max = Math.max(1, ...values);
  return (
    <div className="bars" style={{ height }} role="img" aria-label={values.map((v, i) => `${labels?.[i] ?? i + 1}: ${format ? format(v) : v}`).join(', ')}>
      {values.map((v, i) => (
        <div key={i} className="bar-col">
          {format && i === values.length - 1 && <span className="bar-tip">{format(v)}</span>}
          <div className={`bar${highlightLast && i === values.length - 1 ? ' hi' : ''}`} style={{ height: `${Math.max(4, (v / max) * 100)}%`, animationDelay: `${i * 40}ms` }} />
          {labels && <span className="bar-label">{labels[i]}</span>}
        </div>
      ))}
    </div>
  );
}

export function Donut({ parts, center }: { parts: { value: number; color: string }[]; center: ReactNode }) {
  const total = parts.reduce((a, b) => a + b.value, 0) || 1;
  let acc = 0;
  const r = 40, c = 2 * Math.PI * r;
  return (
    <div className="donut">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--sage-100)" strokeWidth="14" />
        {parts.map((p, i) => {
          const len = (p.value / total) * c;
          const el = <circle key={i} cx="50" cy="50" r={r} fill="none" stroke={p.color} strokeWidth="14" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} transform="rotate(-90 50 50)" />;
          acc += len;
          return el;
        })}
      </svg>
      <div className="donut-center">{center}</div>
    </div>
  );
}

export function ServiceBanner() {
  const { services, t } = useStore();
  if (!services || (services.stt && services.llm)) return null;
  return <p className="service-banner" role="status"><Icon name="info" size={16} /> {t('demoMode')}</p>;
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useStore();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t('close')} autoFocus><Icon name="x" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Row({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <div className="kv-row">
      <span className="ic"><Icon name={icon} size={20} /></span>
      <span className="kv-label">{label}</span>
      <span className="kv-value">{children}</span>
    </div>
  );
}

/** Worker portrait cropped from the home background (fictional demo persona). */
export function Avatar({ size = 64 }: { size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      <Image src="/img/home-woman-home-background.png" alt="" width={size * 3} height={Math.round(size * 3 * 1.413)} sizes={`${size * 3}px`} />
    </span>
  );
}
