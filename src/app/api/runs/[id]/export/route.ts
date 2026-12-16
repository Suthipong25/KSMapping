import type { NextRequest } from 'next/server';
import { requireUser } from '@/lib/db/client';
import { loadRun } from '@/lib/db/runs';
import { buildWorkbook, exportFileName } from '@/lib/excel/export';


export async function GET(_request: NextRequest, ctx: RouteContext<'/api/runs/[id]/export'>) {
  try {
    const { sb } = await requireUser();
    const state = await loadRun(sb, (await ctx.params).id);
    const buf = await buildWorkbook({ period: state.run.period, vouchers: state.vouchers, txns: state.txns, result: state.result });
    return new Response(new Uint8Array(buf), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${exportFileName(state.run.period)}"`,
      },
    });
  } catch (e) {
    if (e instanceof Response) return e;
    return new Response((e as Error).message, { status: 500 });
  }
}
