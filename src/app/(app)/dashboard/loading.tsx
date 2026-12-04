import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Kerangka saat dashboard pertama kali dibuka. Pergantian periode tidak
 * memakai ini: konten lama tetap tampil (diredupkan) sampai data baru siap.
 */
export default function DashboardLoading() {
  return (
    <div role="status" aria-live="polite" className="@container/dash flex flex-col gap-5">
      <span className="sr-only">Memuat dashboard…</span>

      <div aria-hidden className="flex items-start gap-3">
        <Skeleton className="size-10 rounded-lg" />
        <div className="space-y-2">
          <Skeleton className="h-6 w-52" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
      </div>

      <div aria-hidden className="flex items-center justify-between gap-4">
        <Skeleton className="h-7 w-56 rounded-lg" />
        <Skeleton className="size-7 rounded-lg" />
      </div>

      <div aria-hidden className="grid gap-3 @xl/dash:grid-cols-2 @5xl/dash:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Card key={i} size="sm" className="gap-3 px-4">
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="size-7 rounded-md" />
            </div>
            <Skeleton className="h-7 w-28" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-3 w-36" />
          </Card>
        ))}
      </div>

      <div aria-hidden className="grid gap-6 @5xl/dash:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Card className="gap-4 px-4">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-64 w-full" />
        </Card>
        <Card className="gap-3 px-4">
          <Skeleton className="h-5 w-36" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      </div>

      <div aria-hidden className="grid gap-6 @3xl/dash:grid-cols-2 @6xl/dash:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Card key={i} className="gap-3 px-4">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-40 w-full" />
          </Card>
        ))}
      </div>
    </div>
  );
}
