import { checkOrigin, HttpError, rateLimit, requireUser } from '@/lib/auth';
import { handle } from '@/lib/http';
import { resetSpace, spaceOf } from '@/lib/demo-seed';

// Seeding a space writes ~120 rows; give it room on serverless hosts.
export const maxDuration = 60;

/** Resets ONLY the signed-in prepared account's own space to its starting story. Real accounts can't call this. */
export async function POST(req: Request) {
  return handle(async () => {
    checkOrigin(req);
    const u = await requireUser(req);
    const k = spaceOf(u.env);
    if (!k) throw new HttpError(403, 'not_allowed');
    rateLimit('space-reset:' + k, 3, 60_000);
    await resetSpace(k);
    return { ok: true };
  });
}
