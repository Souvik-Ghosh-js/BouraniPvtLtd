import { Skeleton, TableSkeleton } from '@/components/ui';

/** Shown instantly while a page's code/data loads during navigation. */
export default function Loading() {
  return (
    <div className="animate-fade" role="status" aria-label="Loading page">
      <div className="mb-7 space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="mb-5 grid grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-2 px-[18px] py-4 shadow-[1px_0_0_#f2f0ed]">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-20" />
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <Skeleton className="h-4 w-40" />
        </div>
        <TableSkeleton rows={7} cols={5} />
      </div>
    </div>
  );
}
