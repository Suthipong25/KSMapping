'use client';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto mt-24 max-w-md rounded-lg bg-surface p-8">
      <h1 className="text-lg font-bold">โหลดข้อมูลไม่สำเร็จ</h1>
      <p className="mt-2 text-muted">ติดต่อฐานข้อมูลไม่ได้ หรือการเข้าสู่ระบบหมดอายุ ลองโหลดใหม่ ถ้ายังไม่ได้ให้ออกจากระบบแล้วเข้าใหม่</p>
      <button onClick={reset} className="btn-primary mt-4">โหลดใหม่</button>
    </main>
  );
}
