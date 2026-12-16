import { SkeletonRows } from '@/components/Skeleton';

export default function Loading() {
  return <main className="mx-auto max-w-4xl px-4 py-8"><SkeletonRows rows={4} /></main>;
}
