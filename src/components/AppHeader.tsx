import Link from 'next/link';

export function AppHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link href="/runs" className="font-bold">KSMapping</Link>
        <span className="text-muted">/</span>
        <h1 className="font-medium">{title}</h1>
        <div className="ml-auto flex items-center gap-2">
          {children}
          <form action="/auth/signout" method="post"><button className="btn-ghost">ออกจากระบบ</button></form>
        </div>
      </div>
    </header>
  );
}
