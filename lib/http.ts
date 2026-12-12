// Route-handler helpers: uniform JSON errors (codes only — no stack traces, no PII in responses or logs).
import { DbError } from './db.ts';
import { checkOrigin, clientIp, HttpError, rateLimit } from './auth.ts';

export async function handle(fn: () => Promise<Response | unknown>): Promise<Response> {
  try {
    const r = await fn();
    return r instanceof Response ? r : Response.json(r ?? { ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof HttpError) {
      const extra = e as HttpError & { fields?: string[]; id?: string };
      return Response.json({ error: e.code, ...(extra.fields ? { fields: extra.fields } : {}), ...(extra.id ? { id: extra.id } : {}) }, { status: e.status });
    }
    if (e instanceof DbError) {
      console.error('db error:', e.code); // message may contain query details — log only the code
      return Response.json({ error: e.code === 'conflict' ? 'conflict' : 'records_unavailable' }, { status: e.code === 'conflict' ? 409 : 503 });
    }
    console.error('unhandled:', (e as Error)?.name);
    return Response.json({ error: 'server_error' }, { status: 500 });
  }
}

export async function body(req: Request, max = 200_000): Promise<Record<string, unknown>> {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > max) throw new HttpError(413, 'too_large');
  const text = await req.text();
  if (text.length > max) throw new HttpError(413, 'too_large');
  try { const j = JSON.parse(text || '{}'); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch { /* fallthrough */ }
  throw new HttpError(400, 'invalid_json');
}

/**
 * Guard for the public (no-login) AI & speech routes, which cost money per call:
 * only our own pages may call them (Origin check), each IP gets a per-minute budget, and oversized bodies are refused.
 */
export function guardPublic(req: Request, name: string, perMinute: number, maxBytes: number) {
  checkOrigin(req);
  const len = Number(req.headers.get('content-length') || 0);
  if (len > maxBytes) throw new HttpError(413, 'too_large');
  rateLimit(`${name}:${clientIp(req)}`, perMinute, 60_000);
}
