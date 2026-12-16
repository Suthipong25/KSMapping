import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/db/client';
import { loadRun, saveResult } from '@/lib/db/runs';
import { applyManualMatch, removeMatch } from '@/lib/match/manual';


async function handle(run: () => Promise<Response>) {
  try {
    return await run();
  } catch (e) {
    if (e instanceof Response) return NextResponse.json({ error: await e.text() }, { status: e.status });
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

/** Manual match: { voucherKeys: string[], bankSeqs: number[] } */
export async function POST(request: NextRequest, ctx: RouteContext<'/api/runs/[id]/matches'>) {
  return handle(async () => {
    const { sb, user } = await requireUser();
    const body = await request.json().catch(() => null);
    const voucherKeys = Array.isArray(body?.voucherKeys) ? body.voucherKeys.filter((k: unknown) => typeof k === 'string') : [];
    const bankSeqs = Array.isArray(body?.bankSeqs) ? body.bankSeqs.filter((s: unknown) => Number.isInteger(s)) : [];
    const state = await loadRun(sb, (await ctx.params).id);
    const next = applyManualMatch({ period: state.run.period, vouchers: state.vouchers, txns: state.txns, result: state.result }, { voucherKeys, bankSeqs }, user.email);
    await saveResult(sb, state, next, user);
    return NextResponse.json({ ok: true });
  });
}

/** Unmatch: ?matchId=<uuid> */
export async function DELETE(request: NextRequest, ctx: RouteContext<'/api/runs/[id]/matches'>) {
  return handle(async () => {
    const { sb, user } = await requireUser();
    const state = await loadRun(sb, (await ctx.params).id);
    const index = (state.result.matches as { id?: string }[]).findIndex((m) => m.id === request.nextUrl.searchParams.get('matchId'));
    const next = removeMatch({ period: state.run.period, vouchers: state.vouchers, txns: state.txns, result: state.result }, index);
    await saveResult(sb, state, next, user);
    return NextResponse.json({ ok: true });
  });
}
