import Link from 'next/link';
import { AppHeader } from '@/components/AppHeader';
import { supabaseServer } from '@/lib/db/client';
import { listRuns } from '@/lib/db/runs';

const fmt = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });

export default async function RunsPage() {
  const runs = await listRuns(await supabaseServer());
  return (
    <>
      <AppHeader title="รอบกระทบยอด">
        <Link href="/runs/new" className="btn-primary">รอบใหม่</Link>
      </AppHeader>
      <main className="mx-auto max-w-4xl px-4 py-8">
        {runs.length === 0 ? (
          <div className="rounded-lg bg-surface px-6 py-12 text-center">
            <p className="font-medium">ยังไม่มีรอบกระทบยอด</p>
            <p className="mt-1 text-muted">อัปโหลด CSV สมุดรายวันกับ PDF Statement ของเดือนที่ต้องการเพื่อเริ่ม</p>
            <Link href="/runs/new" className="btn-primary mt-4 inline-block">เริ่มรอบแรก</Link>
          </div>
        ) : (
          <table className="w-full overflow-hidden rounded-lg bg-surface">
            <thead className="text-left text-sm text-muted">
              <tr><th className="px-4 py-2 font-normal">เดือน</th><th className="px-4 py-2 font-normal">สร้างเมื่อ</th><th className="px-4 py-2 text-right font-normal">จับได้</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {runs.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium">{r.period}</td>
                  <td className="px-4 py-3 text-muted">{fmt.format(new Date(r.createdAt))}</td>
                  <td className="num px-4 py-3"><span className={r.matched === r.total ? 'text-ok' : ''}>{r.matched}</span> / {r.total}</td>
                  <td className="px-4 py-3 text-right"><Link href={`/runs/${r.id}`} className="text-split underline">เปิด</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </main>
    </>
  );
}
