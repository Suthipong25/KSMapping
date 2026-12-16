/** Grey placeholder shapes shown while a page's data loads. */
export function SkeletonRows({ rows }: { rows: number }) {
  return (
    <div role="status" aria-label="กำลังโหลด" className="animate-pulse">
      <div className="mb-4 h-20 rounded-lg bg-surface" />
      <div className="mb-3 h-8 w-2/3 rounded-md bg-surface" />
      <div className="flex flex-col gap-px overflow-hidden rounded-lg">
        {Array.from({ length: rows }, (_, i) => <div key={i} className="h-14 bg-surface" />)}
      </div>
    </div>
  );
}
