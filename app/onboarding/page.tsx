'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { AuthShell, IconField, SERVICE_ICON, Stepper, Tile } from '@/components/kit';
import { mk, Notice, PlacePicker, SERVICE_LABEL, useBusy, useLoad, useMe } from '@/lib/mk';
import { useStore } from '@/lib/store';
import { useTx } from '@/lib/tx';
import type { Place } from '@/lib/geo';

const LANGS: [string, string][] = [['te', 'తెలుగు'], ['hi', 'हिन्दी'], ['en', 'English']];
const toggle = (a: string[], v: string) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);

export default function Onboarding() {
  const me = useMe(undefined, { allowIncomplete: true });
  const prof = useLoad(() => mk<{ profile: any }>('me'), []);
  const router = useRouter();
  const { setSettings } = useStore();
  const tx = useTx();
  const [name, setName] = useState('');
  const [lang, setLang] = useState('te');
  const [services, setServices] = useState<string[]>([]);
  const [spoken, setSpoken] = useState<string[]>(['te']);
  const [years, setYears] = useState('');
  const [loc, setLoc] = useState<Place | null>(null);
  const [payMin, setPayMin] = useState('');
  const [payMax, setPayMax] = useState('');
  const [unit, setUnit] = useState('month');
  const [discoverable, setDiscoverable] = useState(true);
  const [homeType, setHomeType] = useState('');
  const [members, setMembers] = useState('');
  const { busy, error, run } = useBusy();
  useEffect(() => { if (me) { setName(me.name); setLang(me.lang); } }, [me]);
  useEffect(() => { const p = prof.data?.profile; if (p?.locality) setLoc(p.locality); }, [prof.data]);
  if (!me) return null;
  const worker = me.role === 'worker';
  const missing = !name.trim() ? 'your name' : !loc ? 'your locality' : worker && !services.length ? 'at least one service' : '';

  const finish = () => run(async () => {
    const profile = worker
      ? { skills: services, languages: spoken, experience_years: years ? Number(years) : null, locality: loc, pay_min: payMin ? Number(payMin) : null, pay_max: payMax ? Number(payMax) : payMin ? Number(payMin) : null, pay_unit: unit, consent: { discoverable, show_experience: true, show_languages: true, show_pay: !!payMin } }
      : { locality: loc, home_type: homeType || null, members: members ? Number(members) : null, about: services.length ? `Looking for: ${services.map((s) => SERVICE_LABEL[s]).join(', ')}.` : '' };
    await mk('me', 'PATCH', { name, lang, profile });
    setSettings({ lang: lang as 'te' | 'hi' | 'en', onboarded: true });
    router.replace(worker ? '/home' : '/h');
  });

  return (
    <AuthShell onBack={() => router.push('/login?switch=1')}>
      <Stepper steps={[tx('Create Account'), tx('Choose Role'), tx('Set Up Profile')]} current={2} />
      <h1>{worker ? 'Set up your worker profile' : 'Set up your household profile'}</h1>
      <p className="k-lead">{worker ? 'This helps households find you. You decide what is shared and can change it anytime.' : 'Help us find the right workers for your needs.'}</p>

      <div className="k-section tint" style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <span className="k-hero-art" style={{ width: 72, height: 72, borderRadius: 22 }} aria-hidden="true"><Icon name={worker ? 'briefcase' : 'home'} size={38} /></span>
        <div><h2 style={{ color: 'var(--forest-700)' }}>{worker ? 'Worker account' : 'Household account'}</h2><p className="muted">{worker ? 'Find work, set availability, track earnings and build your work identity.' : 'Find, hire and manage trusted help for your home and family.'}</p></div>
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      <form className="k-fields mt" onSubmit={(e) => { e.preventDefault(); if (!missing) void finish(); }}>
        <IconField icon="user" label={worker ? 'Your name' : 'Household name'} required><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={worker ? 'e.g. Lakshmi' : 'e.g. Sharma Family'} autoComplete="name" /></IconField>
        <div className="k-field"><span className="k-field-ic"><Icon name="pin" size={20} /></span><div className="k-field-body"><PlacePicker value={loc} onChange={setLoc} label={worker ? 'Preferred work area *' : 'Your locality / area *'} /></div></div>
        {!worker && (
          <>
            <IconField icon="home" label="Home type" group><span className="k-seg">{[['apartment', 'Apartment'], ['independent', 'Independent house'], ['other', 'Other']].map(([k, l]) => <button type="button" key={k} aria-pressed={homeType === k} onClick={() => setHomeType(homeType === k ? '' : k)}>{homeType === k && '✓ '}{l}</button>)}</span></IconField>
            <IconField icon="users" label="Number of family members"><select value={members} onChange={(e) => setMembers(e.target.value)}><option value="">Select</option>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}{n === 8 ? '+' : ''}</option>)}</select></IconField>
          </>
        )}
        <IconField icon="globe" label="Preferred language" group><span className="k-seg">{LANGS.map(([k, l]) => <button type="button" key={k} aria-pressed={lang === k} onClick={() => { setLang(k); setSettings({ lang: k as 'te' | 'hi' | 'en' }); }}>{lang === k && '✓ '}{l}</button>)}</span></IconField>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="k-field-label" style={{ marginBottom: 8 }}>{worker ? 'Services you offer *' : 'Services you need (optional)'}</legend>
          <div className="k-tiles">{Object.keys(SERVICE_LABEL).map((k) => <Tile key={k} icon={SERVICE_ICON[k]} label={tx(SERVICE_LABEL[k])} active={services.includes(k)} onClick={() => setServices(toggle(services, k))} />)}</div>
        </fieldset>
        {worker && (
          <>
            <IconField icon="globe" label="Languages you speak" group><span className="k-seg">{LANGS.map(([k, l]) => <button type="button" key={k} aria-pressed={spoken.includes(k)} onClick={() => setSpoken(toggle(spoken, k))}>{spoken.includes(k) && '✓ '}{l}</button>)}</span></IconField>
            <IconField icon="briefcase" label="Years of experience"><input inputMode="numeric" value={years} onChange={(e) => setYears(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="e.g. 5" /></IconField>
            <IconField icon="rupee" label={tx('Expected pay (optional)')}>
              <span style={{ display: 'flex', gap: 6 }}>
                <input inputMode="numeric" aria-label="From" value={payMin} onChange={(e) => setPayMin(e.target.value.replace(/\D/g, ''))} placeholder="From ₹" />
                <input inputMode="numeric" aria-label="Up to" value={payMax} onChange={(e) => setPayMax(e.target.value.replace(/\D/g, ''))} placeholder="Up to ₹" />
                <select aria-label="Per" value={unit} onChange={(e) => setUnit(e.target.value)} style={{ maxWidth: 110 }}><option value="month">/month</option><option value="day">/day</option><option value="hour">/hour</option><option value="visit">/visit</option></select>
              </span>
            </IconField>
            <label className="k-note" style={{ cursor: 'pointer' }}><input type="checkbox" checked={discoverable} onChange={(e) => setDiscoverable(e.target.checked)} style={{ width: 22, height: 22, flex: 'none' }} /><span>Let households find me in search. They see my first name, area, skills and what I allow — never my phone number or address.</span></label>
            <p className="muted k-small">Profile photos aren’t collected in this prototype; your initials are shown instead.</p>
          </>
        )}
        {missing && <p className="muted k-small" role="status">Still needed: {missing}.</p>}
        <button className="btn btn-primary block" disabled={busy || !!missing}>{busy ? 'Saving…' : tx('Continue')} <Icon name="arrow" /></button>
      </form>
    </AuthShell>
  );
}
