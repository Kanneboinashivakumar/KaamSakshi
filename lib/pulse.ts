'use client';
// One shared poller per tab: asks the server "did anything change for me?" every 1 s while the tab is visible,
// and immediately when the tab regains focus. Screens subscribe and refetch only when the stamp changes.
export interface Pulse { stamp: string; unread: number; ledgerRev: number | null; latest: { id: string; kind: string; params: Record<string, string | number>; link: string | null; read_at: string | null; created_at: string } | null }
type Listener = (p: Pulse, prev: Pulse | null) => void;

// ponytail: 1 s polling while visible (~3.6k tiny requests/hour/phone; fine for demos). Move to Supabase Realtime for scale.
const INTERVAL = 1000;
const listeners = new Set<Listener>();
let last: Pulse | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let inflight = false;
let stopped = false; // signed out → stop asking

async function tick() {
  if (inflight || stopped || typeof document === 'undefined' || document.hidden) return;
  inflight = true;
  try {
    const res = await fetch('/api/market/pulse', { cache: 'no-store' });
    if (res.status === 401) { stopped = true; return; }
    if (!res.ok) return;
    const p = (await res.json()) as Pulse;
    const prev = last;
    last = p;
    if (!prev || prev.stamp !== p.stamp) listeners.forEach((l) => l(p, prev));
  } catch { /* offline: try again next tick */ } finally { inflight = false; }
}
const onVisible = () => { void tick(); };

/** Subscribe to change events. The first event (prev = null) is the initial state. Returns an unsubscribe function. */
export function subscribePulse(fn: Listener) {
  listeners.add(fn);
  if (last) fn(last, null);
  if (!timer) {
    stopped = false;
    timer = setInterval(tick, INTERVAL);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    void tick();
  }
  return () => {
    listeners.delete(fn);
    if (!listeners.size && timer) { clearInterval(timer); timer = null; document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', onVisible); }
  };
}
/** Check right away (e.g. after this device changed something). */
export const pokePulse = () => { stopped = false; void tick(); };
