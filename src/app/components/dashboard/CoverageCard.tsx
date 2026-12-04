"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, DatabaseIcon, RotateCcwIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber, formatPercent, formatRelative } from "./format";
import type { CoverageSummary } from "./types";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: CoverageSummary };

const LOWEST = 3;

/**
 * Cakupan SIMGOS: porsi baris SIMGOS yang sudah punya ID Satu Sehat.
 * Dimuat setelah halaman tampil (cache server 5 menit, hanya COUNT read-only),
 * jadi tidak menahan render dashboard. `initialData` dipakai pratinjau.
 */
export function CoverageCard({ initialData }: { initialData?: CoverageSummary }) {
  const [state, setState] = useState<State>(
    initialData ? { status: "ready", data: initialData } : { status: "loading" },
  );

  const load = useCallback(async (signal?: AbortSignal, reset = true) => {
    if (reset) setState({ status: "loading" });
    try {
      const res = await fetch("/api/analytics/coverage", { signal, cache: "no-store" });
      const body = (await res.json().catch(() => null)) as
        | (CoverageSummary & { error?: undefined })
        | { error: string }
        | null;
      if (!res.ok || !body || "error" in body && body.error) {
        throw new Error(body && "error" in body && body.error ? body.error : `HTTP ${res.status}`);
      }
      setState({ status: "ready", data: body as CoverageSummary });
    } catch (e) {
      if (signal?.aborted) return;
      setState({ status: "error", message: e instanceof Error ? e.message : "Gagal memuat" });
    }
  }, []);

  useEffect(() => {
    if (initialData) return;
    const ctrl = new AbortController();
    // State awal sudah "loading", jadi muatan pertama tidak perlu reset.
    void load(ctrl.signal, false);
    return () => ctrl.abort();
  }, [initialData, load]);

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>
          <h2>Cakupan SIMGOS</h2>
        </CardTitle>
        <CardDescription>Baris SIMGOS yang sudah punya ID Satu Sehat</CardDescription>
        <CardAction>
          <Badge variant="outline" className="text-muted-foreground">
            Saat ini
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent aria-live="polite" aria-busy={state.status === "loading" || undefined}>
        {state.status === "loading" && (
          <div className="space-y-3">
            <span className="sr-only">Memuat cakupan SIMGOS…</span>
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-2 w-full rounded-full" />
            <div className="space-y-2 pt-1">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-4 w-4/6" />
            </div>
          </div>
        )}

        {state.status === "error" && (
          <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed p-3">
            <p className="flex items-center gap-2 text-sm font-medium">
              <DatabaseIcon aria-hidden className="size-4 text-muted-foreground" />
              Cakupan belum bisa dimuat
            </p>
            <p className="text-xs text-muted-foreground">{state.message}</p>
            <Button variant="outline" size="xs" onClick={() => void load()}>
              <RotateCcwIcon aria-hidden data-icon="inline-start" />
              Coba lagi
            </Button>
          </div>
        )}

        {state.status === "ready" && <CoverageBody data={state.data} />}
      </CardContent>
    </Card>
  );
}

function CoverageBody({ data }: { data: CoverageSummary }) {
  const { totals } = data;
  const ratio = totals.total > 0 ? totals.sent / totals.total : 0;
  const lowest = [...data.items]
    .filter((i) => i.total > 0)
    .sort((a, b) => a.coveragePct - b.coveragePct)
    .slice(0, LOWEST);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-heading text-2xl/8 font-semibold tracking-tight tabular-nums">
            {formatPercent(ratio)}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatNumber(totals.sent)} / {formatNumber(totals.total)} baris
          </span>
        </div>
        <Meter ratio={ratio} label={`Cakupan keseluruhan ${formatPercent(ratio)}`} />
      </div>

      {lowest.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">Cakupan terendah</h3>
          <ul role="list" className="space-y-2.5">
            {lowest.map((i) => (
              <li key={i.resourceType} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate">{i.resourceType}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {formatNumber(i.unsent)} belum · {formatPercent(i.coveragePct / 100)}
                  </span>
                </div>
                <Meter ratio={i.coveragePct / 100} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Dihitung {formatRelative(data.cachedAt)}</span>
        <Button variant="ghost" size="xs" asChild>
          <Link href="/analytics">
            Detail
            <ArrowRightIcon aria-hidden data-icon="inline-end" />
          </Link>
        </Button>
      </div>
    </div>
  );
}

/** Meter: isian satu hue, track langkah lebih terang dari hue yang sama. */
function Meter({ ratio, label }: { ratio: number; label?: string }) {
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className="h-1.5 overflow-hidden rounded-full bg-primary/12 forced-colors:border"
    >
      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
    </div>
  );
}
