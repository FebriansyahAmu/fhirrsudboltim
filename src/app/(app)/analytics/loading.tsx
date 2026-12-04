import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Kerangka saat Analitik pertama kali dibuka. Pergantian filter tidak memakai
 * ini: konten lama tetap tampil (diredupkan) sampai data baru siap.
 */
export default function AnalyticsLoading() {
  return (
    <div role="status" aria-live="polite" className="@container/analitik flex flex-col gap-5">
      <span className="sr-only">Memuat analitik…</span>

      <div aria-hidden className="flex items-start gap-3">
        <Skeleton className="size-10 rounded-lg" />
        <div className="space-y-2">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
      </div>

      <div aria-hidden className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Skeleton className="h-7 w-48 rounded-lg" />
          <Skeleton className="h-7 w-40 rounded-lg" />
        </div>
        <Skeleton className="size-7 rounded-lg" />
      </div>

      <div aria-hidden className="grid gap-3 @xl/analitik:grid-cols-2 @5xl/analitik:grid-cols-4">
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

      <Card aria-hidden className="gap-4 px-4">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-64 w-full" />
      </Card>

      <div aria-hidden className="grid gap-6 @3xl/analitik:grid-cols-2">
        {Array.from({ length: 2 }, (_, i) => (
          <Card key={i} className="gap-3 px-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-44 w-full" />
          </Card>
        ))}
      </div>

      <Card aria-hidden className="gap-3 px-4">
        <Skeleton className="h-5 w-32" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </Card>
    </div>
  );
}
