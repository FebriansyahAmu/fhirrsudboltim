"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CircleCheckIcon,
  CircleXIcon,
  EraserIcon,
  HistoryIcon,
  RefreshCwIcon,
  RotateCcwIcon,
} from "lucide-react";
import type { DeliveryLog } from "@/app/lib/types/api";
import { MethodBadge } from "@/app/components/common/MethodBadge";
import { PagerBar } from "@/app/components/common/PagerBar";
import { useReturnFocus } from "@/app/components/common/use-return-focus";
import { formatDateTime, formatDuration, formatRelative } from "@/app/components/dashboard/format";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DeliveryLogSheet } from "./DeliveryLogSheet";

const PAGE_SIZE = 10;

type Filter = "all" | "success" | "error";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "success", label: "Berhasil" },
  { value: "error", label: "Gagal" },
];

// Di bawah 42rem lebar kartu, baris menjadi kartu berlabel.
const STACK = {
  table: "@max-2xl/log:block",
  head: "@max-2xl/log:hidden",
  body: "@max-2xl/log:block",
  row: "@max-2xl/log:grid @max-2xl/log:grid-cols-2 @max-2xl/log:gap-x-4 @max-2xl/log:gap-y-1.5 @max-2xl/log:px-4 @max-2xl/log:py-3",
  cell: "@max-2xl/log:flex @max-2xl/log:min-w-0 @max-2xl/log:items-center @max-2xl/log:gap-2 @max-2xl/log:p-0",
  full: "@max-2xl/log:col-span-full",
} as const;

const fmt = (n: number) => n.toLocaleString("id-ID");

interface DeliveryLogTableProps {
  resourceType?: string;
  /** Ubah nilainya untuk memuat ulang (mis. setelah kirim manual). */
  refreshKey?: number;
}

/**
 * Riwayat kiriman ke Satu Sehat (100 terakhir milik pengguna, dari server).
 * Klik baris untuk detail payload, respons, dan pesan Satu Sehat.
 */
export default function DeliveryLogTable({ resourceType, refreshKey = 0 }: DeliveryLogTableProps) {
  const [logs, setLogs] = useState<DeliveryLog[] | null>(null);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [hidden, setHidden] = useState(false);
  const [selected, setSelected] = useState<DeliveryLog | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const returnFocus = useReturnFocus();

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setFetching(true);
      setError(null);
      try {
        const qs = resourceType ? `?resourceType=${encodeURIComponent(resourceType)}` : "";
        const res = await fetch(`/api/logs${qs}`, { credentials: "same-origin", cache: "no-store", signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as DeliveryLog[];
        setLogs(Array.isArray(data) ? data : []);
        setHidden(false);
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Gagal memuat riwayat");
      } finally {
        if (!signal?.aborted) setFetching(false);
      }
    },
    [resourceType],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    return () => ctrl.abort();
  }, [load, refreshKey]);

  const visible = useMemo(() => (hidden ? [] : (logs ?? [])), [logs, hidden]);
  const counts = useMemo(
    () => ({
      all: visible.length,
      success: visible.filter((l) => l.status === "success").length,
      error: visible.filter((l) => l.status === "error").length,
    }),
    [visible],
  );
  const filtered = useMemo(
    () => (filter === "all" ? visible : visible.filter((l) => l.status === filter)),
    [visible, filter],
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const open = (log: DeliveryLog) => {
    returnFocus.capture();
    setSelected(log);
    setSheetOpen(true);
  };

  return (
    <Card className="@container/log gap-0">
      <CardHeader className="border-b">
        <CardTitle className="flex items-center gap-2 font-heading text-base">
          <HistoryIcon aria-hidden className="size-4 text-muted-foreground" />
          Riwayat kirim
        </CardTitle>
        <CardDescription className="text-pretty">
          100 kiriman terakhir{resourceType ? ` ${resourceType}` : ""} · klik baris untuk detail.
        </CardDescription>
        <CardAction className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  setHidden(true);
                  setPage(1);
                }}
                disabled={hidden || !logs?.length}
              >
                <EraserIcon aria-hidden data-icon="inline-start" />
                <span className="@max-sm/log:sr-only">Kosongkan tampilan</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent className="max-w-60 text-pretty">
              Hanya mengosongkan tampilan ini — riwayat di server tetap tersimpan. Muat ulang untuk menampilkannya lagi.
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void load()}
                aria-label="Muat ulang riwayat"
                aria-disabled={fetching || undefined}
              >
                <RefreshCwIcon
                  aria-hidden
                  className={cn(fetching && "animate-spin motion-reduce:[animation-duration:3s]")}
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Muat ulang riwayat</TooltipContent>
          </Tooltip>
        </CardAction>
      </CardHeader>

      <CardContent className="space-y-3 pt-(--card-spacing)">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={filter}
          onValueChange={(v) => {
            if (!v) return;
            setFilter(v as Filter);
            setPage(1);
          }}
          aria-label="Saring hasil kiriman"
        >
          {FILTERS.map((f) => (
            <ToggleGroupItem
              key={f.value}
              value={f.value}
              className="gap-1.5 px-2.5 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground forced-colors:data-[state=on]:underline"
            >
              {f.value === "success" && <CircleCheckIcon aria-hidden className="text-success" />}
              {f.value === "error" && <CircleXIcon aria-hidden className="text-destructive" />}
              {f.label}
              <span className="text-[11px] text-muted-foreground tabular-nums group-data-[state=on]/toggle:text-current">
                {fmt(counts[f.value])}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        {error && (
          <Alert variant="destructive">
            <AlertTitle>Gagal memuat riwayat</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
            <AlertAction>
              <Button variant="outline" size="sm" onClick={() => void load()}>
                <RotateCcwIcon aria-hidden data-icon="inline-start" />
                Coba lagi
              </Button>
            </AlertAction>
          </Alert>
        )}

        {logs === null && !error ? (
          <div className="space-y-2 rounded-lg border p-4" aria-label="Memuat riwayat">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-7 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <Empty className="border border-dashed py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <HistoryIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>{hidden ? "Tampilan dikosongkan" : "Belum ada kiriman"}</EmptyTitle>
              <EmptyDescription>
                {hidden
                  ? "Riwayat di server tetap ada. Muat ulang untuk menampilkannya lagi."
                  : filter !== "all"
                    ? "Tidak ada kiriman dengan hasil ini."
                    : "Kiriman manual maupun otomatis akan tercatat di sini."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className={cn("overflow-x-auto rounded-lg border", fetching && "opacity-60")}>
            <Table className={cn("text-[13px]", STACK.table)}>
              <TableHeader className={cn("bg-muted/40", STACK.head)}>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="h-9 pl-4 text-xs">Waktu</TableHead>
                  <TableHead className="h-9 text-xs">Metode</TableHead>
                  <TableHead className="h-9 text-xs">Hasil</TableHead>
                  <TableHead className="h-9 text-xs">Endpoint</TableHead>
                  <TableHead className="h-9 pr-4 text-right text-xs">Durasi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className={STACK.body}>
                {rows.map((log) => {
                  const ok = log.status === "success";
                  return (
                    <TableRow
                      key={log.id}
                      onClick={() => open(log)}
                      // Mode gelap: tint lebih tipis agar baris gagal tidak mendominasi.
                      className={cn("cursor-pointer", !ok && "bg-danger-muted/30 dark:bg-danger-muted/20", STACK.row)}
                    >
                      <TableCell className={cn("py-2 pl-4", STACK.cell, STACK.full)}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            open(log);
                          }}
                          title={`${formatDateTime(log.sentAt)} WITA`}
                          className="rounded-sm text-left font-medium outline-hidden underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/80"
                        >
                          {formatRelative(log.sentAt)}
                          <span className="sr-only">, lihat detail</span>
                        </button>
                      </TableCell>
                      <TableCell className={cn("py-2", STACK.cell)}>
                        <MethodBadge method={log.method} />
                      </TableCell>
                      <TableCell className={cn("py-2", STACK.cell)}>
                        <Badge
                          variant="outline"
                          className={cn(
                            "border-current/20 tabular-nums",
                            ok ? "bg-success-muted text-success" : "bg-danger-muted text-destructive",
                          )}
                        >
                          {ok ? (
                            <CircleCheckIcon aria-hidden data-icon="inline-start" />
                          ) : (
                            <CircleXIcon aria-hidden data-icon="inline-start" />
                          )}
                          {log.statusCode || "Error"}
                          <span className="sr-only">{ok ? " berhasil" : " gagal"}</span>
                        </Badge>
                      </TableCell>
                      <TableCell className={cn("max-w-72 py-2", STACK.cell, STACK.full)}>
                        <span className="block truncate font-mono text-xs text-muted-foreground" title={log.endpoint}>
                          {log.endpoint}
                        </span>
                      </TableCell>
                      <TableCell
                        className={cn(
                          "py-2 pr-4 text-right text-xs text-muted-foreground tabular-nums",
                          STACK.cell,
                          "@max-2xl/log:hidden",
                        )}
                      >
                        {formatDuration(log.timeMs)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        <PagerBar
          page={current}
          totalPages={totalPages}
          totalRows={filtered.length}
          pageSize={PAGE_SIZE}
          unit="kiriman"
          onPageChange={setPage}
        />
      </CardContent>

      <DeliveryLogSheet
        log={selected}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        onCloseAutoFocus={returnFocus.onCloseAutoFocus}
      />
    </Card>
  );
}
