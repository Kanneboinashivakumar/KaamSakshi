import { requireUser } from '@/lib/auth';
import { body, handle } from '@/lib/http';
import { getLedger, putLedger } from '@/lib/marketplace';

/** The signed-in account's own ledger (work records, households, agreements, reminders, settings). */
export async function GET(req: Request) {
  return handle(async () => getLedger(await requireUser(req)));
}

export async function PUT(req: Request) {
  return handle(async () => {
    const u = await requireUser(req);
    const b = await body(req, 3_000_000);
    return putLedger(u, b.data, Number(b.rev));
  });
}
