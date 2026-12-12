import { clientIp, HttpError, rateLimit, requireUser, sessionCookie } from '@/lib/auth';
import { body, handle } from '@/lib/http';
import { geocode, manualLocalities } from '@/lib/geocode';
import * as M from '@/lib/marketplace';
import { safeUser, type Action, type SearchFilters } from '@/lib/market';
import { answerText } from '@/lib/ask';
import { geminiJson, status as aiStatus } from '@/lib/server';
import { extractAvailability, extractRequirement, extractSearch, extractTerms } from '@/lib/market-extract';

type P = { params: Promise<{ path: string[] }> };
const ACTIONS: Action[] = ['accept', 'decline', 'withdraw', 'message', 'propose', 'confirm', 'complete', 'cancel'];
const num = (v: string | null) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

export async function GET(req: Request, { params }: P) {
  return handle(async () => {
    const [a, id] = (await params).path;
    const u = await requireUser(req);
    const q = new URL(req.url).searchParams;
    switch (a) {
      case 'pulse': return new Response(JSON.stringify(await M.pulse(u)), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
      case 'me': return { user: safeUser(u), profile: await M.getMyProfile(u) };
      case 'export': return M.exportAccount(u);
      case 'workers': {
        if (u.role !== 'household') throw new HttpError(403, 'wrong_role');
        rateLimit('search:' + u.id, 120, 60_000);
        if (id) return M.workerDetail(u, id);
        const f: SearchFilters = { service: (q.get('service') ?? '') as SearchFilters['service'], lang: (q.get('lang') ?? '') as SearchFilters['lang'], day: num(q.get('day')), maxKm: num(q.get('maxKm')), maxPay: num(q.get('maxPay')), time: (q.get('time') ?? '') as SearchFilters['time'], q: q.get('q')?.slice(0, 60) ?? '', sort: (q.get('sort') ?? 'distance') as SearchFilters['sort'] };
        return { workers: await M.searchWorkers(u, f) };
      }
      case 'requirements':
        return u.role === 'household' ? { requirements: await M.myRequirements(u) } : { requirements: await M.browseRequirements(u, { service: q.get('service') ?? '' }) };
      case 'availability':
        if (u.role !== 'worker') throw new HttpError(403, 'wrong_role');
        return { availability: await M.myAvailability(u) };
      case 'connections':
        return id ? M.connectionDetail(u, id) : { connections: await M.listConnections(u) };
      case 'notifications': return { notifications: await M.listNotifications(u) };
      case 'reviews': return M.myReviews(u);
      case 'summary':
        if (u.role !== 'household') throw new HttpError(403, 'wrong_role');
        return M.householdSummary(u);
      case 'geocode':
        rateLimit('geo:' + clientIp(req), 30, 60_000);
        try { return await geocode(q.get('q') ?? ''); }
        catch (e) { if (e instanceof HttpError && e.code === 'geocode_failed') return Response.json({ error: 'geocode_failed', manual: manualLocalities() }, { status: 503 }); throw e; }
      case 'localities': return { localities: manualLocalities() };
    }
    throw new HttpError(404, 'not_found');
  });
}

export async function POST(req: Request, { params }: P) {
  return handle(async () => {
    const [a, id, sub, subId, subAct] = (await params).path;
    const u = await requireUser(req);
    rateLimit('write:' + u.id, 120, 60_000);
    const b = await body(req);
    switch (a) {
      case 'requirements':
        if (u.role !== 'household') throw new HttpError(403, 'wrong_role');
        return M.createRequirement(u, b);
      case 'availability':
        if (u.role !== 'worker') throw new HttpError(403, 'wrong_role');
        return { availability: await M.createAvailability(u, b) };
      case 'connections': {
        if (!id) return { connection: await M.createConnection(u, b) };
        if (sub === 'action') {
          const action = b.action as Action;
          if (!ACTIONS.includes(action)) throw new HttpError(400, 'unknown_action');
          return { connection: await M.act(u, id, action, b) };
        }
        if (sub === 'payments' && !subId) return { payment: await M.recordPayment(u, id, b) };
        if (sub === 'payments' && subAct === 'ack') return M.acknowledgePayment(u, id, subId);
        if (sub === 'work' && subAct === 'ack') return M.acknowledgeWork(u, id, subId);
        if (sub === 'review') return { review: await M.createReview(u, id, b) };
        break;
      }
      case 'translate': { // read-aloud helper: chat message → the listener's language (Gemini). Never changes the stored message.
        rateLimit('tr:' + u.id, 60, 60_000);
        const text = typeof b.text === 'string' ? b.text.slice(0, 1000) : '';
        const lang = b.lang === 'te' || b.lang === 'hi' ? b.lang : 'en';
        if (!text.trim()) throw new HttpError(400, 'empty_text');
        if (!aiStatus().llm) return { text, translated: false };
        try {
          const name = { te: 'Telugu', hi: 'Hindi', en: 'English' }[lang];
          const { data } = await geminiJson<{ text: string }>(`Translate the user's chat message into simple, natural spoken ${name} (${name} script). Keep names, numbers, ₹ amounts, days and times exactly. If it is already in ${name}, return it unchanged. Output only the translation.`, text, { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] });
          return { text: typeof data?.text === 'string' && data.text.trim() ? data.text.trim().slice(0, 1500) : text, translated: true };
        } catch { return { text, translated: false }; }
      }
      case 'ask': { // grounded Q&A over the signed-in account's own records; totals are computed, never generated
        rateLimit('ask:' + u.id, 60, 60_000);
        const text = typeof b.text === 'string' ? b.text.slice(0, 500) : '';
        if (!text.trim()) throw new HttpError(400, 'empty_text');
        const lang = b.lang === 'te' || b.lang === 'hi' ? b.lang : 'en';
        return answerText(text, await M.askData(u), lang, u.role);
      }
      case 'extract': { // deterministic transcript → editable draft; nothing is saved or confirmed here
        rateLimit('extract:' + u.id, 60, 60_000);
        const text = typeof b.text === 'string' ? b.text.slice(0, 1500) : '';
        if (!text.trim()) throw new HttpError(400, 'empty_text');
        const draft = id === 'availability' ? extractAvailability(text) : id === 'requirement' ? extractRequirement(text) : id === 'search' ? extractSearch(text) : id === 'terms' ? extractTerms(text) : null;
        if (!draft) throw new HttpError(404, 'not_found');
        return { draft };
      }
      case 'notifications':
        await M.markNotificationsRead(u);
        return { ok: true };
      case 'reports': return M.report(u, b);
      case 'reviews':
        if (id && sub === 'respond') return { review: await M.respondReview(u, id, b) };
        break;
    }
    throw new HttpError(404, 'not_found');
  });
}

export async function PATCH(req: Request, { params }: P) {
  return handle(async () => {
    const [a, id] = (await params).path;
    const u = await requireUser(req);
    const b = await body(req);
    switch (a) {
      case 'me': {
        const user = await M.updateAccount(u, b);
        const profile = b.profile && typeof b.profile === 'object' ? (u.role === 'worker' ? await M.updateWorkerProfile(u, b.profile as Record<string, unknown>) : await M.updateHouseholdProfile(u, b.profile as Record<string, unknown>)) : await M.getMyProfile(u);
        return { user: safeUser(user), profile };
      }
      case 'requirements':
        if (u.role !== 'household') throw new HttpError(403, 'wrong_role');
        return { requirement: await M.setRequirementStatus(u, id, b.status) };
      case 'availability':
        if (u.role !== 'worker') throw new HttpError(403, 'wrong_role');
        return { availability: await M.setAvailabilityStatus(u, id, b.status) };
    }
    throw new HttpError(404, 'not_found');
  });
}

export async function DELETE(req: Request, { params }: P) {
  return handle(async () => {
    const [a] = (await params).path;
    if (a !== 'me') throw new HttpError(404, 'not_found');
    const u = await requireUser(req);
    await M.deleteAccount(u);
    return new Response('{"ok":true}', { headers: { 'Content-Type': 'application/json', 'Set-Cookie': sessionCookie(req, null) } });
  });
}
