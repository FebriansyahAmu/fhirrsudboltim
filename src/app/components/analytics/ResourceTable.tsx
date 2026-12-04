"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ArrowUpRightIcon,
  ChevronDownIcon,
  FilterIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { FHIR_MODULES } from "@/app/lib/constants/modules";
import { formatDateTime, formatDuration, formatNumber, formatPercent, formatRelative } from "@/app/components/dashboard/format";
import { MODULE_BY_RESOURCE } from "@/app/components/dashboard/lookup";
import { useAnalyticsFilters } from "./AnalyticsFilters";
import { useCoverage } from "./CoverageProvider";
import type { ResourcePerf } from "./types";

type SortKey = "resource" | "total" | "rate" | "error" | "avgMs" | "coverage" | "lastAt";
type Dir = "ascending" | "descending";
type Sort = { key: SortKey; dir: Dir };

const COLUMNS: { key: SortKey; label: string; numeric: boolean }[] = [
  { key: "resource", label: "Resource", numeric: false },
  { key: "total", label: "Kiriman", numeric: true },
  { key: "rate", label: "Berhasil", numeric: true },
  { key: "error", label: "Gagal", numeric: true },
  { key: "avgMs", label: "Respons", numeric: true },
  { key: "coverage", label: "Cakupan SIMGOS", numeric: true },
  { key: "lastAt", label: "Terakhir", numeric: true },
];
const LABEL = Object.fromEntries(COLUMNS.map((c) => [c.key, c.label])) as Record<SortKey, string>;

/** Urutan cepat untuk tampilan sempit (header kolom disembunyikan). */
const PRESETS: { value: string; label: string; sort: Sort }[] = [
  { value: "total:descending", label: "Kiriman terbanyak", sort: { key: "total", dir: "descending" } },
  { value: "error:descending", label: "Gagal terbanyak", sort: { key: "error", dir: "descending" } },
  { value: "rate:ascending", label: "Berhasil terendah", sort: { key: "rate", dir: "ascending" } },
  { value: "avgMs:descending", label: "Respons terlama", sort: { key: "avgMs", dir: "descending" } },
  { value: "coverage:ascending", label: "Cakupan terendah", sort: { key: "coverage", dir: "ascending" } },
  { value: "lastAt:descending", label: "Terakhir dikirim", sort: { key: "lastAt", dir: "descending" } },
  { value: "resource:ascending", label: "Nama A–Z", sort: { key: "resource", dir: "ascending" } },
];

/** Resource dari modul FHIR (tanpa Utilitas): tetap tampil walau belum dikirim. */
const MODULE_RESOURCES = FHIR_MODULES.filter((m) => m.group !== "Utilitas").map((m) => m.name);

interface Row extends ResourcePerf {
  rate: number | null;
  coverage: number | null;
  unsent: number | null;
}

const collator = new Intl.Collator("id-ID", { numeric: true, sensitivity: "base" });

function value(row: Row, key: SortKey): number | string | null {
  switch (key) {
    case "resource":
      return row.resourceType;
    case "lastAt":
      return row.lastAt ? Date.parse(row.lastAt) : null;
    case "total":
    case "error":
      return row.total > 0 ? row[key] : null;
    default:
      return row[key];
  }
}

/** Urut stabil; nilai kosong (belum ada kiriman/cakupan) selalu di bawah. */
function sortRows(rows: Row[], { key, dir }: Sort): Row[] {
  const f = dir === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = value(a, key);
    const vb = value(b, key);
    if (va === null && vb === null) return collator.compare(a.resourceType, b.resourceType);
    if (va === null) return 1;
    if (vb === null) return -1;
    return f * (typeof va === "string" ? collator.compare(va, String(vb)) : va - (vb as number));
  });
}

function rateTone(rate: number): string {
  if (rate >= 0.95) return "bg-success";
  if (rate >= 0.8) return "bg-warning";
  return "bg-destructive";
}

function Meter({ pct, bar, track, label }: { pct: number; bar: string; track: string; label: string }) {
  return (
    <span className="flex items-center justify-end gap-2">
      {/* Di tampilan bertumpuk batang disembunyikan; angkanya tetap tampil. */}
      <span
        aria-hidden
        className={cn("h-1.5 w-14 shrink-0 overflow-hidden rounded-full @max-4xl/tabel:hidden", track)}
      >
        <span className={cn("block h-full rounded-full", bar)} style={{ width: `${Math.max(2, pct)}%` }} />
      </span>
      <span className="w-12 text-right tabular-nums @max-4xl/tabel:w-auto">{label}</span>
    </span>
  );
}

// Di kartu < 56rem (tabel butuh ~52rem) menjadi daftar bertumpuk: nama di baris pertama,
// lalu pasangan "label  nilai" dua/tiga kolom. Label tampak lewat ::before (data-label).
// Kelas ditulis utuh (bukan disusun dari string) agar terdeteksi Tailwind.
const STACK = {
  table: "@max-4xl/tabel:block",
  head: "@max-4xl/tabel:hidden",
  body: "@max-4xl/tabel:block",
  row: "@max-4xl/tabel:grid @max-xl/tabel:grid-cols-2 @min-xl/tabel:@max-4xl/tabel:grid-cols-3 @max-4xl/tabel:gap-x-4 @max-4xl/tabel:gap-y-2 @max-4xl/tabel:px-4 @max-4xl/tabel:py-3",
  first: "@max-4xl/tabel:col-span-full @max-4xl/tabel:p-0",
  cell: "@max-4xl/tabel:flex @max-4xl/tabel:min-w-0 @max-4xl/tabel:items-center @max-4xl/tabel:justify-between @max-4xl/tabel:gap-3 @max-4xl/tabel:p-0 @max-4xl/tabel:whitespace-normal @max-4xl/tabel:before:content-[attr(data-label)] @max-4xl/tabel:before:text-xs @max-4xl/tabel:before:text-muted-foreground",
} as const;

/**
 * Kinerja per resource pada periode + cakupan SIMGOS saat ini. Tabel ini juga
 * pemilih saringan: klik baris (atau tombol nama) untuk menyaring seluruh
 * halaman ke resource itu; klik lagi untuk menghapus saringan.
 */
export function ResourceTable({ resources, rangeLabel }: { resources: ResourcePerf[]; rangeLabel: string }) {
  const { resource: selected, apply } = useAnalyticsFilters();
  const { state, byResource } = useCoverage();
  const [sort, setSort] = useState<Sort>({ key: "total", dir: "descending" });
  const [showIdle, setShowIdle] = useState(false);
  const [announce, setAnnounce] = useState("");

  const rows = useMemo<Row[]>(() => {
    const perf = new Map(resources.map((r) => [r.resourceType, r]));
    const names = new Set([...resources.map((r) => r.resourceType), ...MODULE_RESOURCES]);
    return [...names].map((name) => {
      const p = perf.get(name) ?? { resourceType: name, total: 0, success: 0, error: 0, avgMs: null, lastAt: null };
      const cov = byResource.get(name);
      return {
        ...p,
        rate: p.total > 0 ? p.success / p.total : null,
        coverage: cov ? cov.coveragePct : null,
        unsent: cov ? cov.unsent : null,
      };
    });
  }, [resources, byResource]);

  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort]);
  const idle = sorted.filter((r) => r.total === 0 && r.resourceType !== selected);
  const visible = showIdle ? sorted : sorted.filter((r) => r.total > 0 || r.resourceType === selected);
  const covLoading = !state.data;

  function sortBy(key: SortKey) {
    // Kolom baru mulai menaik; kolom yang sama berganti arah.
    const dir: Dir = sort.key === key && sort.dir === "ascending" ? "descending" : "ascending";
    applySort({ key, dir });
  }

  function applySort(next: Sort) {
    setSort(next);
    setAnnounce(
      `Diurutkan menurut ${LABEL[next.key]}, ${next.dir === "ascending" ? "menaik" : "menurun"}`,
    );
  }

  function toggle(name: string) {
    apply({ resource: selected === name ? null : name });
  }

  const preset = PRESETS.find((p) => p.sort.key === sort.key && p.sort.dir === sort.dir);

  return (
    <Card className="@container/tabel gap-0 pb-0">
      <CardHeader className="border-b">
        <CardTitle>
          <h2 id="per-resource">Per resource</h2>
        </CardTitle>
        <CardDescription className="col-start-1 text-pretty">
          Kinerja kiriman {rangeLabel} dan cakupan SIMGOS saat ini. Pilih baris untuk menyaring halaman.
        </CardDescription>
        {/* Hanya di tampilan bertumpuk (header kolom tersembunyi). Header sempit: turun ke baris sendiri. */}
        <CardAction className="@4xl/tabel:hidden @max-md/card-header:col-start-1 @max-md/card-header:row-span-1 @max-md/card-header:row-start-3 @max-md/card-header:mt-2 @max-md/card-header:justify-self-start">
          <Select
            value={preset?.value ?? ""}
            onValueChange={(v) => {
              const p = PRESETS.find((x) => x.value === v);
              if (p) applySort(p.sort);
            }}
          >
            <SelectTrigger size="sm" aria-label="Urutkan resource">
              <SelectValue>
                {preset?.label ?? `${LABEL[sort.key]} ${sort.dir === "ascending" ? "menaik" : "menurun"}`}
              </SelectValue>
            </SelectTrigger>
            <SelectContent position="popper" align="end">
              {PRESETS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>

      <CardContent className="px-0">
        <Table aria-labelledby="per-resource" className={STACK.table}>
          <TableHeader className={cn("bg-muted/40", STACK.head)}>
            <TableRow className="hover:bg-transparent">
              {COLUMNS.map((c, i) => {
                const active = sort.key === c.key;
                const Icon = !active ? ArrowUpDownIcon : sort.dir === "ascending" ? ArrowUpIcon : ArrowDownIcon;
                return (
                  <TableHead
                    key={c.key}
                    scope="col"
                    aria-sort={active ? sort.dir : undefined}
                    className={cn("px-1 text-xs", i === 0 && "pl-3", i === COLUMNS.length - 1 && "pr-3")}
                  >
                    <button
                      type="button"
                      onClick={() => sortBy(c.key)}
                      {...{ "aria-description": "Bisa diurutkan" }}
                      className={cn(
                        "inline-flex min-h-7 w-full items-center gap-1 rounded-md px-1 font-medium text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/80",
                        c.numeric && "justify-end",
                        active && "text-foreground",
                      )}
                    >
                      {c.label}
                      <Icon aria-hidden className={cn("size-3.5 shrink-0", !active && "opacity-40")} />
                    </button>
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody className={STACK.body}>
            {visible.map((row) => {
              const isSel = row.resourceType === selected;
              const mod = MODULE_BY_RESOURCE.get(row.resourceType);
              const Icon = mod?.icon;
              return (
                <TableRow
                  key={row.resourceType}
                  onClick={() => toggle(row.resourceType)}
                  className={cn(
                    "cursor-pointer has-[button:focus-visible]:bg-muted/50",
                    isSel && "bg-accent/60 shadow-[inset_3px_0_0_var(--color-primary)] hover:bg-accent/70",
                    STACK.row,
                  )}
                >
                  <TableHead scope="row" className={cn("h-auto py-2.5 pl-4 font-normal", STACK.first)}>
                    <div className="flex min-w-0 items-center gap-1.5">
                      <button
                        type="button"
                        aria-pressed={isSel}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggle(row.resourceType);
                        }}
                        className="inline-flex min-w-0 items-center gap-2 rounded-sm text-left font-medium outline-hidden underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/80"
                      >
                        {Icon && <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
                        <span className="truncate">
                          <span className="sr-only">Saring ke </span>
                          {row.resourceType}
                        </span>
                      </button>
                      {isSel && (
                        <Badge variant="outline" className="border-primary/30 bg-accent text-accent-foreground">
                          <FilterIcon aria-hidden data-icon="inline-start" />
                          Disaring
                        </Badge>
                      )}
                      {mod && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              asChild
                              className="text-muted-foreground"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Link href={mod.path} aria-label={`Buka modul ${row.resourceType}`}>
                                <ArrowUpRightIcon aria-hidden />
                              </Link>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Buka modul</TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </TableHead>

                  <TableCell data-label="Kiriman" className={cn("text-right tabular-nums", STACK.cell)}>
                    {row.total > 0 ? (
                      formatNumber(row.total)
                    ) : (
                      <span className="text-xs text-muted-foreground">Belum dikirim</span>
                    )}
                  </TableCell>

                  <TableCell data-label="Berhasil" className={cn("text-right", STACK.cell)}>
                    {row.rate === null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <Meter
                        pct={row.rate * 100}
                        bar={rateTone(row.rate)}
                        track="bg-muted"
                        label={formatPercent(row.rate)}
                      />
                    )}
                  </TableCell>

                  <TableCell data-label="Gagal" className={cn("text-right", STACK.cell)}>
                    {row.error > 0 ? (
                      <Badge variant="outline" className="border-current/20 bg-danger-muted text-destructive tabular-nums">
                        {formatNumber(row.error)}
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground tabular-nums">{row.total > 0 ? "0" : "—"}</span>
                    )}
                  </TableCell>

                  <TableCell
                    data-label="Respons"
                    className={cn("text-right font-mono text-xs text-muted-foreground tabular-nums", STACK.cell)}
                  >
                    {row.avgMs === null ? "—" : formatDuration(row.avgMs)}
                  </TableCell>

                  <TableCell data-label="Cakupan" className={cn("text-right", STACK.cell)}>
                    {covLoading ? (
                      <Skeleton className="ml-auto h-1.5 w-24 rounded-full" />
                    ) : row.coverage === null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span title={`${formatNumber(row.unsent ?? 0)} baris belum terkirim`}>
                        <Meter
                          pct={row.coverage}
                          bar="bg-primary"
                          track="bg-primary/12"
                          label={formatPercent(row.coverage / 100)}
                        />
                      </span>
                    )}
                  </TableCell>

                  <TableCell
                    data-label="Terakhir"
                    className={cn("pr-4 text-right text-xs text-muted-foreground", STACK.cell)}
                  >
                    {row.lastAt ? (
                      <time dateTime={row.lastAt} title={`${formatDateTime(row.lastAt)} WITA`} suppressHydrationWarning>
                        {formatRelative(row.lastAt)}
                      </time>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>

        {idle.length > 0 && (
          <div className="border-t px-4 py-2">
            <Button variant="ghost" size="xs" onClick={() => setShowIdle((v) => !v)} aria-expanded={showIdle}>
              <ChevronDownIcon
                data-icon="inline-start"
                aria-hidden
                className={cn("transition-transform motion-reduce:transition-none", showIdle && "rotate-180")}
              />
              {showIdle ? "Sembunyikan" : "Tampilkan"} {idle.length} resource tanpa kiriman
            </Button>
          </div>
        )}
        <p role="status" className="sr-only">
          {announce}
        </p>
      </CardContent>
    </Card>
  );
}
