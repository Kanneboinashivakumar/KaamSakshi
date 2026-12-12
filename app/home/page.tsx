'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { AppHeader, Avatar, Bars, BottomNav, ServiceBanner } from '@/components/ui';
import { Tile } from '@/components/kit';
import { useTx } from '@/lib/tx';
import { subscribePulse } from '@/lib/pulse';
import { useEffect, useState } from 'react';
import { speak, useStore } from '@/lib/store';
import { hhName, fmtDate, type Key } from '@/lib/i18n';
import { inMonth, inr, monthKey, monthlyTrend, pendingByHousehold, prevMonthKey, todayYmd, totals } from '@/lib/data';

export default function Home() {
  const { data, t, lang, account } = useStore();
  const tx = useTx();
  const router = useRouter();
  // Marketplace counts for signed-in workers (ignored in the account-free local diary).
  const [market, setMarket] = useState({ invites: 0, openReqs: 0 });
  useEffect(() => {
    if (!account) return; // phone-only diary: no marketplace
    const load = () => {
    fetch('/api/market/connections').then((r) => (r.ok ? r.json() : null)).then((r) => r && setMarket((m) => ({ ...m, invites: r.connections.filter((c: { status: string; initiated_by: string }) => c.status === 'invited' && c.initiated_by === 'household').length })));
    fetch('/api/market/requirements').then((r) => (r.ok ? r.json() : null)).then((r) => r && setMarket((m) => ({ ...m, openReqs: r.requirements.filter((x: { my_connection: string | null }) => !x.my_connection).length })));
    };
    return subscribePulse(() => load()); // first call loads; later calls fire when the other phone changes something
  }, [account]);
  const today = todayYmd();
  const ym = monthKey(today);
  const month = totals(inMonth(data.records, ym));
  const last = totals(inMonth(data.records, prevMonthKey(ym)));
  const change = last.earned ? Math.round(((month.earned - last.earned) / last.earned) * 100) : null;
  const trend = monthlyTrend(data.records, 6);
  const todayT = totals(data.records.filter((r) => r.date === today));
  const allT = totals(data.records);
  const pending = pendingByHousehold(data.records).reduce((a, b) => a + b.amount, 0);
  const recent = data.records[0];
  const hh = (id: string) => data.households.find((h) => h.id === id);
  const name = data.profile.name[lang] || data.profile.name.en;

  return (
    <div className="screen has-nav home">
      <div className="home-hero" aria-hidden="true">
        <Image src="/img/home-woman-home-background.png" alt="" fill priority sizes="(max-width: 480px) 100vw, 480px" className="home-bg" />
        <div className="home-veil" />
      </div>
      <AppHeader />
      <main id="main" className="screen-body home-body">
        <ServiceBanner />
        <section className="hero-greet">
          <h1>{t('namaste')}{name ? `, ${name} ${t('garu')}`.trimEnd() : ''}! <span aria-hidden="true">👋</span></h1>
          <p>{t('homeSub')}</p>
        </section>

        <section className="mic-zone">
          <span className="wave-bars side" aria-hidden="true">{[14, 26, 40, 22, 34, 18].map((h, i) => <i key={i} style={{ height: h }} />)}</span>
          <button className="hero-mic" onClick={() => router.push('/voice?start=1')} aria-label={`${t('speakNow')} — ${t('tapToSpeak')}`}>
            <span className="halo" aria-hidden="true" />
            <Icon name="mic" size={46} stroke={2.2} />
            <b>{t('speakNow')}</b>
            <small>Tap to speak</small>
          </button>
          <span className="wave-bars side" aria-hidden="true">{[18, 34, 22, 40, 26, 14].map((h, i) => <i key={i} style={{ height: h }} />)}</span>
        </section>

        <div className="example">
          <Icon name="sparkle" size={20} className="green" />
          <p><b className="green">{t('example')}:</b> “{t('exampleText')}”</p>
          <button className="play-btn" onClick={() => speak(t('exampleText'), lang)} aria-label={`${t('listen')}: ${t('example')}`}><Icon name="play" size={16} /></button>
        </div>

        <nav className="k-tiles wk-tiles" aria-label="Quick actions">
          <Tile icon="calendar" label={tx('Log today’s work')} href="/voice" />
          <Tile icon="bars" label={tx('My earnings')} href="/earnings" />
          <Tile icon="file" label={tx('Work history')} href="/history" />
          <Tile icon="briefcase" label={tx('Find work')} sub={lang === 'en' ? undefined : '(Find Work)'} href="/opportunities" badge={market.openReqs ? tx('New') : undefined} />
          <Tile icon="plus" label={tx('My availability')} sub={lang === 'en' ? undefined : '(Availability)'} href="/availability" />
          <Tile icon="users" label={tx('Invitations')} sub={lang === 'en' ? undefined : '(Invitations)'} href="/deals" badge={market.invites ? String(market.invites) : undefined} />
          <Tile icon="handshake" label={tx('My agreements')} href="/agreements" />
          <Tile icon="pin" label={tx('Map & directions')} href="/opportunities?view=map" />
          <Tile icon="book" label={tx('Welfare & support')} href="/welfare" />
        </nav>
        <Link href="/ask" className="list-card mt">
          <span className="ic lg"><Icon name="sparkle" /></span>
          <span className="grow"><span className="title">{tx('Ask KaamSakshi')}</span><span className="meta">{t('askSub')}</span></span>
          <Icon name="right" className="chev" />
        </Link>

        <Link href="/earnings" className="card month-card">
          <div className="month-left">
            <span className="muted-strong">{t('thisMonthEarnings')}</span>
            <span className="big-amount">{inr(month.earned)}</span>
            {change !== null && (
              <span className={change >= 0 ? 'trend-up' : 'trend-down'}><Icon name="trend" size={16} /> <span className="muted">{t('vsLastMonth')}</span> {change >= 0 ? '+' : ''}{change}%</span>
            )}
          </div>
          <div className="month-right">
            <Bars values={trend.map((m) => m.earned)} height={70} />
            <div className="month-stats">
              <span><Icon name="calendar" size={20} className="green" /><b className="num">{month.days}</b><small>{t('workDays')}</small></span>
              <span><Icon name="clock" size={20} className="green" /><b className="num">{month.hours}</b><small>{t('totalHours')}</small></span>
            </div>
          </div>
        </Link>

        {/* ---- below the fold ---- */}
        <div className="stack mt">
          <Link href="/history" className="list-card">
            <span className="ic lg"><Icon name="file" /></span>
            <span className="grow">
              <span className="title">{t('todaySummary')}</span>
              <span className="meta">{todayT.count ? <>{todayT.households} {t('homes')} • {todayT.hours} {t('hoursU')} • <b className="green">{inr(todayT.earned)}</b></> : t('nothingToday')}</span>
            </span>
            {todayT.count > 0 && <span className="pill pill-paid"><Icon name="check" size={14} />{t('logged')}</span>}
            <Icon name="right" className="chev" />
          </Link>

          <Link href="/reminders" className="list-card">
            <span className="ic lg warm"><Icon name="coins" /></span>
            <span className="grow">
              <span className="title">{t('paymentStatus')}</span>
              <span className="meta" style={{ flexDirection: 'column', alignItems: 'flex-start' }}><span>{t('receivedL')}: <b className="green">{inr(month.received)}</b></span><span>{t('pendingL')}: <b className="terra">{inr(pending)}</b></span></span>
            </span>
            {pending > 0 && <span className="pill pill-warm"><Icon name="bell" size={14} />{t('remind')}</span>}
            <Icon name="right" className="chev" />
          </Link>

          {recent && (
            <Link href={`/history/${recent.id}`} className="list-card">
              <span className="ic lg"><Icon name="clock" /></span>
              <span className="grow">
                <span className="title">{t('recentWork')}</span>
                <span className="meta">{hhName(lang, hh(recent.householdId))} • {recent.hours} {t('hoursU')} • <b className="green">{inr(recent.expectedPay)}</b></span>
              </span>
              <small className="muted">{fmtDate(lang, recent.date, { day: 'numeric', month: 'short' })}</small>
              <Icon name="right" className="chev" />
            </Link>
          )}

          <section className="card tint ask-card">
            <div className="row">
              <span className="ic lg" style={{ background: 'var(--ivory)' }}><Icon name="sparkle" /></span>
              <h2>{t('askKS')}</h2>
            </div>
            <div className="chips mt-sm">
              {(['q1', 'q2', 'q3'] as Key[]).map((q) => (
                <Link key={q} href={`/ask?q=${encodeURIComponent(t(q))}`} className="chip q"><Icon name="mic" size={16} />{t(q)}</Link>
              ))}
            </div>
          </section>

          <Link href="/passport" className="list-card">
            <span className="ic lg"><Icon name="id" /></span>
            <span className="grow">
              <span className="title">{t('passport')}</span>
              <span className="meta">{t('passportSub')}</span>
            </span>
            <span className="mini-pass" aria-hidden="true">
              <Avatar size={34} />
              <span><b>KaamSakshi</b><small>{allT.count} {t('records')}</small></span>
            </span>
            <Icon name="right" className="chev" />
          </Link>

          <Link href="/welfare" className="list-card">
            <span className="ic lg"><Icon name="book" /></span>
            <span className="grow">
              <span className="title">{t('resources')}</span>
              <span className="meta">{t('resourcesSub')}</span>
            </span>
            <Icon name="right" className="chev" />
          </Link>
        </div>
      </main>
      <BottomNav />
      <style>{`
        .home-hero { position: absolute; inset: 0 0 auto 0; height: min(640px, 92vh); overflow: hidden; }
        .home-bg { object-fit: cover; object-position: 20% 8%; }
        .home-veil { position: absolute; inset: 0; background:
          radial-gradient(ellipse 60% 40% at 50% 55%, rgba(251,246,236,.82), transparent 70%),
          linear-gradient(90deg, rgba(251,246,236,0) 0%, rgba(251,246,236,0) 30%, rgba(251,246,236,.7) 62%, rgba(251,246,236,.55) 100%),
          linear-gradient(180deg, rgba(251,246,236,.55) 0%, rgba(251,246,236,0) 14%, rgba(251,246,236,.1) 45%, rgba(251,246,236,.9) 75%, var(--cream) 100%); }
        .home-body { padding-top: 0; }
        .hero-greet { margin-left: 38%; min-height: 118px; padding-top: 6px; }
        .hero-greet h1 { font-size: 1.55em; color: var(--ink); text-shadow: 0 0 18px var(--cream), 0 0 6px var(--cream); }
        .hero-greet p { margin-top: 6px; color: var(--ink-2); font-weight: 500; text-shadow: 0 0 10px var(--cream), 0 0 4px var(--cream); }
        .mic-zone { display: flex; align-items: center; justify-content: center; gap: 14px; margin: 14px 0 26px; }
        .wave-bars.side i { background: var(--forest-500); opacity: .55; }
        .hero-mic { position: relative; width: 176px; height: 176px; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; color: #fff;
          background: radial-gradient(circle at 40% 30%, #2f8a55, var(--forest) 55%, var(--forest-700));
          box-shadow: 0 0 0 12px rgba(169,201,154,.45), 0 0 0 26px rgba(211,226,196,.35), 0 18px 40px rgba(29,91,56,.35); transition: transform .15s; }
        .hero-mic:hover { transform: scale(1.02); }
        .hero-mic:active { transform: scale(.97); }
        .hero-mic b { font-size: 1.05em; margin-top: 6px; }
        .hero-mic small { opacity: .9; font-size: .8em; }
        .example { display: flex; align-items: center; gap: 10px; padding: 12px 12px 12px 16px; border-radius: 20px; background: rgba(243,246,236,.92); border: 1px solid var(--sage-200); }
        .example p { flex: 1; font-size: .9em; color: var(--ink-2); }
        .play-btn { flex: none; width: 44px; height: 44px; border-radius: 50%; background: var(--sage-200); color: var(--forest); display: grid; place-items: center; }
        .quick { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 14px; }
        .quick-item { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 104px; padding: 12px 6px; border-radius: 18px; text-align: center; background: var(--sage-100); color: var(--forest); font-size: .82em; font-weight: 600; line-height: 1.3; transition: transform .15s, background .2s; }
        .quick-item span { color: var(--ink); }
        .quick-item:hover { background: var(--sage-200); }
        .quick-item:active { transform: scale(.97); }
        .month-card { display: flex; gap: 14px; margin-top: 14px; align-items: stretch; }
        .month-left { display: flex; flex-direction: column; justify-content: center; gap: 4px; flex: 1.05; border-right: 1px solid var(--line); padding-right: 12px; }
        .muted-strong { font-weight: 600; color: var(--ink-2); }
        .month-left .big-amount { font-size: 2.1em; }
        .month-left .trend-up, .month-left .trend-down { font-size: .82em; }
        .month-right { flex: 1; display: flex; flex-direction: column; justify-content: space-between; }
        .month-right .bars { padding-top: 0; gap: 5px; }
        .month-stats { display: flex; gap: 10px; margin-top: 8px; }
        .month-stats span { display: grid; grid-template-columns: auto 1fr; column-gap: 6px; align-items: center; flex: 1; }
        .month-stats svg { grid-row: span 2; }
        .month-stats small { color: var(--muted); font-size: .72em; line-height: 1.2; }
        .ask-card h2 { font-size: 1.1em; }
        .mini-pass { display: none; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 10px; background: var(--paper); border: 1px solid var(--line); font-size: .7em; line-height: 1.2; }
        .mini-pass b { color: var(--forest); display: block; }
        .mini-pass small { color: var(--muted); }
        @media (min-width: 400px) { .mini-pass { display: flex; } }
        @media (max-width: 370px) { .hero-mic { width: 170px; height: 170px; } .wave-bars.side { display: none; } .hero-greet { margin-left: 34%; } }
      `}</style>
    </div>
  );
}
