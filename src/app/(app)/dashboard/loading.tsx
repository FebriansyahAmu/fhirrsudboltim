import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Kerangka dashboard selama statistik & log dimuat dari database. */
export default function DashboardLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="@container/dash flex flex-col gap-8"
    >
      <span className="sr-only">Memuat dashboard…</span>

      <div aria-hidden className="flex items-start gap-3">
        <Skeleton className="size-10 rounded-lg" />
        <div className="space-y-2">
          <Skeleton className="h-6 w-52" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
      </div>

      <div aria-hidden className="grid gap-3 @xl/dash:grid-cols-2 @4xl/dash:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Card key={i} size="sm" className="gap-3 px-4">
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="size-7 rounded-md" />
            </div>
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-3 w-32" />
          </Card>
        ))}
      </div>

      <Card aria-hidden className="gap-0 pb-0">
        <div className="space-y-2 border-b px-4 pb-4">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-4 w-60 max-w-full" />
        </div>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b px-4 py-3 last:border-0">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="ml-auto h-5 w-12 rounded-full" />
            <Skeleton className="hidden h-4 w-16 sm:block" />
          </div>
        ))}
      </Card>

      <div aria-hidden className="grid gap-3 @xl/dash:grid-cols-2 @4xl/dash:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
