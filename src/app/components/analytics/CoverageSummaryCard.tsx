"use client";

import { RotateCcwIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber, formatPercent, formatRelative } from "@/app/components/dashboard/format";
import { useCoverage } from "./CoverageProvider";

const LOWEST = 4;

/**
 * Cakupan SIMGOS keseluruhan (kondisi saat ini): angka utama + meter,
 * terkirim/belum, dan resource dengan cakupan terendah. "Hitung ulang"
 * melewati cache server 5 menit (tetap COUNT read-only).
 */
export function CoverageSummaryCard() {
  const { state, reload } = useCoverage();
  const data = state.data;
  const loading = state.status === "loading";
  const lowest = data ? [...data.items].sort((a, b) => a.coveragePct - b.coveragePct).slice(0, LOWEST) : [];
  const complete = data ? data.items.filter((i) => i.coveragePct >= 99.95).length : 0;

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>
          <h3>Cakupan SIMGOS</h3>
        </CardTitle>
        <CardDescription>Baris SIMGOS yang sudah punya ID Satu Sehat</CardDescription>
        <CardAction>
          <Badge variant="outline" className="text-muted-foreground">
            Saat ini
          </Badge>
        </CardAction>
      </CardHeader>

      <CardContent aria-busy={loading || undefined} className="flex flex-1 flex-col gap-4">
        {!data ? (
          state.status === "error" ? (
            <div role="alert" className="space-y-2 rounded-lg border border-dashed p-4 text-sm">
              <p className="font-medium">Cakupan belum bisa dihitung</p>
              <p className="text-xs text-muted-foreground">{state.message}</p>
              <Button variant="outline" size="xs" onClick={() => reload()}>
                <RotateCcwIcon data-icon="inline-start" aria-hidden />
                Coba lagi
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <span className="sr-only">Menghitung cakupan SIMGOS…</span>
              <Skeleton className="h-10 w-28" />
              <Skeleton className="h-2 w-full rounded-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-24 w-full" />
            </div>
          )
        ) : (
          <>
            <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
              <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                <p className="font-heading text-4xl font-semibold tracking-tight">
                  {formatPercent(data.totals.coveragePct / 100)}
                </p>
                <p className="pb-1 text-xs text-muted-foreground tabular-nums">
                  {formatNumber(data.totals.sent)} / {formatNumber(data.totals.total)} baris
                </p>
              </div>
              <div aria-hidden className="mt-3 h-2 overflow-hidden rounded-full bg-primary/12">
                <div className="h-full rounded-full bg-primary" style={{ width: `${data.totals.coveragePct}%` }} />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border px-2.5 py-2">
                  <dt className="text-muted-foreground">Belum terkirim</dt>
                  <dd className="text-sm font-semibold tabular-nums">{formatNumber(data.totals.unsent)}</dd>
                </div>
                <div className="rounded-lg border px-2.5 py-2">
                  <dt className="text-muted-foreground">Resource lengkap</dt>
                  <dd className="text-sm font-semibold tabular-nums">
                    {complete} <span className="font-normal text-muted-foreground">/ {data.items.length}</span>
                  </dd>
                </div>
              </dl>
            </div>

            {lowest.length > 0 && (
              <section aria-labelledby="cakupan-terendah" className="space-y-2">
                <h4 id="cakupan-terendah" className="text-xs font-medium text-muted-foreground">
                  Cakupan terendah
                </h4>
                <ul role="list" className="space-y-2">
                  {lowest.map((i) => (
                    <li key={i.resourceType} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="truncate">{i.resourceType}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          {formatNumber(i.unsent)} belum · {formatPercent(i.coveragePct / 100)}
                        </span>
                      </div>
                      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-primary/12">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${i.coveragePct}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {loading ? "Menghitung ulang…" : `Dihitung ${formatRelative(data.cachedAt)}`}
                {state.status === "error" && " · gagal memperbarui"}
              </p>
              <Button
                variant="outline"
                size="xs"
                onClick={() => !loading && reload(true)}
                aria-disabled={loading || undefined}
              >
                <RotateCcwIcon
                  data-icon="inline-start"
                  aria-hidden
                  className={loading ? "animate-spin motion-reduce:[animation-duration:3s]" : undefined}
                />
                Hitung ulang
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
