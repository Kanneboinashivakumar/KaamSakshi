'use client';
// Per-tab sign-in: after a login, this tab stores its own session token (sessionStorage is per tab) and adds it to every
// same-origin /api/ request. Another tab signing in with a different account no longer replaces this tab's account.
const KEY = 'ks:tab-session';
let installed = false;

export const setTabSession = (token: string | null | undefined) => { try { if (token) sessionStorage.setItem(KEY, token); else sessionStorage.removeItem(KEY); } catch { /* private mode */ } };

export function installTabSession() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const orig = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    let token: string | null = null;
    try { token = sessionStorage.getItem(KEY); } catch { /* ignore */ }
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const sameOriginApi = url.startsWith('/api/') || url.startsWith(window.location.origin + '/api/');
    if (!token || !sameOriginApi) return orig(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (!headers.has('x-ks-session')) headers.set('x-ks-session', token);
    return orig(input, { ...init, headers }).then((res) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      // Forget this tab's login after logout / account deletion, or once the server says it's no longer valid.
      if (url.includes('/api/auth/logout') || (method === 'DELETE' && url.includes('/api/market/me')) || res.status === 401) setTabSession(null);
      return res;
    });
  };
}
