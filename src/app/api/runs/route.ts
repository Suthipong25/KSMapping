import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/db/client';
import { loadCarryOver, saveRun } from '@/lib/db/runs';
import { maybeGunzip } from '@/lib/upload/gunzip';
import { prepareRun } from '@/lib/upload/prepare';

export const maxDuration = 60;

const MAX_BYTES = 4 * 1024 * 1024; // Vercel caps a request body at 4.5 MB; the browser gzips files first

export async function POST(request: NextRequest) {
  try {
    const { sb, user } = await requireUser();
    const form = await request.formData();
    const period = String(form.get('period') ?? '');
    if (!/^\d{4}-\d{2}$/.test(period)) return NextResponse.json({ errors: ['เลือกเดือนก่อน'], warnings: [] }, { status: 400 });
    const files = form.getAll('files').filter((f): f is File => f instanceof File);
    if (files.reduce((a, f) => a + f.size, 0) > MAX_BYTES) return NextResponse.json({ errors: ['ไฟล์รวมกันใหญ่เกิน 4 MB (หลังบีบอัด)'], warnings: [] }, { status: 400 });
    let raw: { name: string; bytes: Uint8Array }[];
    try {
      raw = await Promise.all(files.map(async (f) => {
        try {
          return { name: f.name, bytes: maybeGunzip(new Uint8Array(await f.arrayBuffer())) };
        } catch (e) {
          throw new Error(`${f.name}: ${(e as Error).message}`);
        }
      }));
    } catch (e) {
      return NextResponse.json({ errors: [(e as Error).message], warnings: [] }, { status: 400 });
    }

    const carried = await loadCarryOver(sb, period);
    const prepared = await prepareRun(period, raw, carried);
    if (prepared.errors.length || !('result' in prepared)) return NextResponse.json(prepared, { status: 400 });

    const runId = await saveRun(sb, user, { period, windowDays: 7, files: prepared.files, vouchers: prepared.vouchers, statement: prepared.statement, result: prepared.result });
    return NextResponse.json({ runId, warnings: prepared.warnings });
  } catch (e) {
    if (e instanceof Response) return NextResponse.json({ errors: [await e.text()] }, { status: e.status });
    return NextResponse.json({ errors: [(e as Error).message] }, { status: 500 });
  }
}
