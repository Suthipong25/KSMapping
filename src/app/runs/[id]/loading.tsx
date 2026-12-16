import { SkeletonRows } from '@/components/Skeleton';

export default function Loading() {
  return <main className="mx-auto max-w-6xl px-4 py-6"><SkeletonRows rows={8} /></main>;
}
