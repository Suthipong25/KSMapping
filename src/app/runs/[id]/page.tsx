import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { supabaseServer } from '@/lib/db/client';
import { DbError } from '@/lib/db/fetch-all';
import { loadRun } from '@/lib/db/runs';
import { ResultsView, type ViewData } from './ResultsView';

export default async function RunPage(props: PageProps<'/runs/[id]'>) {
  const { id } = await props.params;
  const sb = await supabaseServer();
  // only "no such run" is a 404 (no row, or not a uuid); other errors go to the error page
  const state = await loadRun(sb, id).catch((e) => {
    if (e instanceof DbError && (e.code === 'PGRST116' || e.code === '22P02')) notFound();
    throw e;
  });
  const data: ViewData = {
    runId: state.run.id,
    period: state.run.period,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- lines are not needed on the client
    vouchers: state.vouchers.map(({ lines, ...v }) => v),
    txns: state.txns,
    result: state.result as ViewData['result'],
  };
  return (
    <>
      <AppHeader title={`รอบ ${state.run.period}`}>
        <a href={`/api/runs/${id}/export`} className="btn-ghost">ดาวน์โหลด Excel</a>
        <Link href="/runs/new" className="btn-ghost">รอบใหม่</Link>
      </AppHeader>
      <ResultsView data={data} />
    </>
  );
}
