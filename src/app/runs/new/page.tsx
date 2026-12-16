import { connection } from 'next/server';
import { AppHeader } from '@/components/AppHeader';
import { UploadForm } from './UploadForm';

export default async function NewRunPage() {
  await connection(); // default month is today's, not build day's
  const now = new Date();
  const lastMonth = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1, 1)).toISOString().slice(0, 7);
  return (
    <>
      <AppHeader title="รอบใหม่" />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <UploadForm defaultPeriod={lastMonth} />
      </main>
    </>
  );
}
