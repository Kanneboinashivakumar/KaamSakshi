'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { emptyData, seedData, uid, type AppData, type Agreement, type Household, type Lang, type Reminder, type Settings, type WorkRecord, type Profile } from './data';
import { tr, type Key } from './i18n';
import { subscribePulse } from './pulse';
import { installTabSession } from './tabsession';

/** GET JSON, retrying network errors / 5xx (cold starts) so a blip doesn't look like "no account". 4xx → null. */
async function getJson(url: string): Promise<any> {
  for (let i = 0; ; i++) {
    try { const r = await fetch(url, { cache: 'no-store' }); if (r.status < 500) return r.ok ? r.json() : null; } catch { /* retry */ }
    if (i === 3) throw new Error('unreachable');
    await new Promise((ok) => setTimeout(ok, 500 * 2 ** i));
  }
}

if (typeof window !== 'undefined') installTabSession(); // before any request is made

const KEY = 'kaamsakshi:v1';
type Services = { stt: boolean; tts: boolean; llm: boolean } | null;

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as AppData;
      if (d.version === 1 && Array.isArray(d.records)) return d;
    }
  } catch { /* corrupted storage → reseed */ }
  return seedData();
}

interface Ctx {
  data: AppData;
  lang: Lang;
  t: (k: Key) => string;
  services: Services;
  /** Set when a signed-in worker's ledger is loaded from (and saved to) their account instead of this phone. */
  account: { name: string; env: string } | null;
  /** True once we know whether this phone is signed in (so screens don't answer from the wrong data). */
  accountChecked: boolean;
  update: (fn: (d: AppData) => AppData) => void;
  setSettings: (s: Partial<Settings>) => void;
  setProfile: (p: Partial<Profile>) => void;
  upsertHousehold: (name: string) => string;
  saveRecord: (r: WorkRecord) => void;
  deleteRecord: (id: string) => void;
  saveAgreement: (a: Agreement) => void;
  saveReminder: (r: Reminder) => void;
  deleteReminder: (id: string) => void;
  resetDemo: () => void;
  clearAll: () => void;
}

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [services, setServices] = useState<Services>(null);
  const [account, setAccount] = useState<{ name: string; env: string } | null>(null);
  const [accountChecked, setAccountChecked] = useState(false);
  const [saveRetry, setSaveRetry] = useState(0);
  const rev = useRef<number | null>(null);
  const skipSave = useRef(false);
  const dirty = useRef(false); // a local edit not yet saved to the account

  useEffect(() => {
    setData(load());
    fetch('/api/status').then((r) => r.json()).then(setServices).catch(() => setServices({ stt: false, tts: false, llm: false }));
    // Signed-in workers use their account ledger (shared with arrangements, payments and Ask); the phone-only diary stays untouched.
    getJson('/api/auth/me').then(async (me) => {
      if (me?.user?.role !== 'worker') return;
      const l = await getJson('/api/ledger');
      if (!l?.data) return;
      rev.current = l.rev; skipSave.current = true;
      setAccount({ name: me.user.name, env: me.user.env });
      setData((cur) => ({ ...l.data, settings: { ...l.data.settings, lang: cur?.settings.lang ?? l.data.settings.lang, textSize: cur?.settings.textSize ?? 'normal', highContrast: cur?.settings.highContrast ?? false } }));
    }).catch(() => {}).finally(() => setAccountChecked(true));
  }, []);

  // Account mode: pick up server-side ledger changes made from another device (e.g. a payment the household recorded and she acknowledged).
  useEffect(() => {
    if (!account) return;
    return subscribePulse((p) => {
      if (p.ledgerRev == null || rev.current == null || p.ledgerRev <= rev.current || dirty.current) return;
      getJson('/api/ledger').then((l) => {
        if (!l?.data || dirty.current) return;
        rev.current = l.rev; skipSave.current = true;
        setData((cur) => ({ ...l.data, settings: cur?.settings ?? l.data.settings }));
      }).catch(() => {});
    });
  }, [account]);

  // Account mode: save changes back to the server (debounced). Conflicts are merged by record id on the server.
  useEffect(() => {
    if (!data || rev.current == null) return;
    if (skipSave.current) { skipSave.current = false; return; }
    dirty.current = true;
    const t = setTimeout(() => {
      fetch('/api/ledger', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data, rev: rev.current }) })
        .then((r) => (r.ok ? r.json() : r.status >= 500 ? Promise.reject() : null)).then((r) => { if (!r) return; rev.current = r.rev; dirty.current = false; if (r.merged) { skipSave.current = true; setData(r.data); } })
        .catch(() => setTimeout(() => setSaveRetry((n) => n + 1), 3000)); // network/server blip: keep the edit and try again
    }, 800);
    return () => clearTimeout(t);
  }, [data, saveRetry]);

  useEffect(() => {
    if (!data) return;
    if (rev.current == null) localStorage.setItem(KEY, JSON.stringify(data));
    const root = document.documentElement;
    root.lang = data.settings.lang;
    root.dataset.text = data.settings.textSize;
    root.dataset.contrast = data.settings.highContrast ? 'high' : 'normal';
  }, [data]);

  const update = useCallback((fn: (d: AppData) => AppData) => setData((d) => (d ? fn(d) : d)), []);

  const value = useMemo<Ctx | null>(() => {
    if (!data) return null;
    const lang = data.settings.lang;
    return {
      data,
      lang,
      services,
      account,
      accountChecked,
      t: (k) => tr(lang, k),
      update,
      setSettings: (s) => update((d) => ({ ...d, settings: { ...d.settings, ...s } })),
      setProfile: (p) => update((d) => ({ ...d, profile: { ...d.profile, ...p } })),
      upsertHousehold: (name) => {
        const n = name.trim();
        const found = data.households.find((h) => Object.values(h.names).some((x) => x.toLowerCase() === n.toLowerCase()));
        if (found) return found.id;
        const h: Household = { id: 'h-' + uid(), names: { te: n, hi: n, en: n } };
        update((d) => ({ ...d, households: [...d.households, h] }));
        return h.id;
      },
      saveRecord: (r) => update((d) => ({ ...d, records: [r, ...d.records.filter((x) => x.id !== r.id)].sort((a, b) => b.date.localeCompare(a.date)) })),
      deleteRecord: (id) => update((d) => ({ ...d, records: d.records.filter((x) => x.id !== id) })),
      saveAgreement: (a) => update((d) => ({ ...d, agreements: [a, ...d.agreements.filter((x) => x.id !== a.id)] })),
      saveReminder: (r) => update((d) => ({ ...d, reminders: [r, ...d.reminders.filter((x) => x.id !== r.id)] })),
      deleteReminder: (id) => update((d) => ({ ...d, reminders: d.reminders.filter((x) => x.id !== id) })),
      // Phone-only controls: never applied to a signed-in account's ledger (account deletion is a separate, explicit action).
      resetDemo: () => rev.current == null && update((d) => ({ ...seedData(), settings: { ...d.settings } })),
      clearAll: () => rev.current == null && update((d) => emptyData({ ...d.settings }, { ...d.profile, name: { te: '', hi: '', en: '' }, phone: '', area: '' })),
    };
  }, [data, services, account, accountChecked, update]);

  if (!value) return <div className="splash" aria-busy="true" aria-label="Loading KaamSakshi"><span className="splash-logo" /></div>;
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('useStore outside provider');
  return c;
}

// ---------- speech output: Gnani TTS via server, browser speechSynthesis fallback ----------
let current: HTMLAudioElement | null = null;
export async function speak(text: string, lang: Lang) {
  stopSpeaking();
  try {
    const res = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang }) });
    if (!res.ok) throw new Error('tts unavailable');
    const url = URL.createObjectURL(await res.blob());
    current = new Audio(url);
    current.onended = () => URL.revokeObjectURL(url);
    await current.play();
    return 'gnani';
  } catch {
    if (typeof speechSynthesis === 'undefined') return 'none';
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'te' ? 'te-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
    speechSynthesis.speak(u);
    return 'browser';
  }
}
export function stopSpeaking() {
  current?.pause();
  current = null;
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}
