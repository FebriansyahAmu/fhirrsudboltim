"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { BracesIcon, LayersIcon, PencilIcon, RotateCcwIcon, SearchXIcon, StickyNoteIcon, TriangleAlertIcon } from "lucide-react";
import { CopyButton } from "@/app/components/common/CopyButton";
import { MARK_META, MarkBadge, isMark, type Mark } from "@/app/components/common/MarkBadge";
import { StatusBadge, type SyncStatus } from "@/app/components/common/StatusBadge";
import { EncounterClassBadge, EncounterStatusBadge } from "@/app/components/modules/encounter/EncounterChips";
import type { RowNote, SyncCell, SyncListResponse, SyncRow } from "@/app/lib/ihs/sync-client";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { RowRunState } from "./use-sync-runner";

// Di bawah 64rem lebar panel, tiap baris menjadi kartu berlabel.
const STACK = {
  table: "@max-5xl/sync:block",
  head: "@max-5xl/sync:hidden",
  body: "@max-5xl/sync:block",
  row: "@max-5xl/sync:grid @max-5xl/sync:grid-cols-2 @min-xl/sync:@max-5xl/sync:grid-cols-3 @max-5xl/sync:gap-x-4 @max-5xl/sync:gap-y-2 @max-5xl/sync:px-4 @max-5xl/sync:py-3",
  // Kartu: nomor (kiri) + status kirim (kanan) di baris pertama.
  key: "@max-5xl/sync:order-[-2] @max-5xl/sync:self-center @max-5xl/sync:p-0 @min-xl/sync:@max-5xl/sync:col-span-2",
  status: "@max-5xl/sync:order-[-1] @max-5xl/sync:items-end @max-5xl/sync:justify-self-end @max-5xl/sync:before:hidden",
  note: "@max-5xl/sync:items-start @max-5xl/sync:self-end @max-5xl/sync:before:hidden @min-xl/sync:@max-5xl/sync:col-span-2",
  cell: "@max-5xl/sync:flex @max-5xl/sync:min-w-0 @max-5xl/sync:flex-col @max-5xl/sync:gap-0.5 @max-5xl/sync:p-0 @max-5xl/sync:whitespace-normal @max-5xl/sync:before:content-[attr(data-label)] @max-5xl/sync:before:text-xs @max-5xl/sync:before:text-muted-foreground",
} as const;

// Kolom aksi tetap terlihat saat tabel digulir mendatar (mode tabel saja).
const STICKY_END =
  "@min-5xl/sync:sticky @min-5xl/sync:right-0 @min-5xl/sync:z-10 @min-5xl/sync:bg-card @min-5xl/sync:shadow-[inset_1px_0_0_var(--color-border)]";

// Sorotan baris: satu warna (`--row-bg`) dipakai baris & sel aksi yang menempel
// (lapis gradien di atas bg-card). Mode gelap dibuat lebih tipis (k = 0,5) agar
// baris berwarna tidak mendominasi tabel. Tiap sorotan cukup mengisi --tint/--tint-a.
const ROW_BG =
  "[--tint-k:1] dark:[--tint-k:0.5] [--row-bg:color-mix(in_oklab,var(--tint)_calc(var(--tint-a)*var(--tint-k)),transparent)] bg-(--row-bg)";
const STICKY_BG =
  "@min-5xl/sync:bg-[linear-gradient(var(--row-bg,transparent),var(--row-bg,transparent))]";

const TINT = {
  waiting: "[--tint:var(--color-waiting-muted)] [--tint-a:40%]",
  attempted: "[--tint:var(--color-warning-muted)] [--tint-a:40%]",
  sending: "[--tint:var(--color-running-muted)] [--tint-a:70%]",
  ok: "[--tint:var(--color-success-muted)] [--tint-a:60%]",
  fail: "[--tint:var(--color-danger-muted)] [--tint-a:60%]",
} as const;

const RUN_STATUS: Record<RowRunState, { status: SyncStatus; label?: string }> = {
  pending: { status: "queued" },
  sending: { status: "sending" },
  ok: { status: "sent" },
  fail: { status: "failed" },
};

const RUN_ROW: Record<RowRunState, string> = {
  pending: "opacity-60",
  sending: TINT.sending,
  ok: TINT.ok,
  fail: TINT.fail,
};

interface SyncTableProps {
  data: SyncListResponse | null;
  notes: Record<string, RowNote>;
  loading: boolean;
  error: string | null;
  rowStates: Record<string, RowRunState>;
  /** Teks gabungan referensi yang ditunggu, mis. "Encounter". */
  dependsOn: string;
  filtered: boolean;
  /** Pencarian key aktif — keadaan kosong menyebutnya. */
  search?: { label: string; key: string } | null;
  onRetry: () => void;
  onOpenPayload: (key: string) => void;
  onOpenNote: (row: SyncRow) => void;
  /** Aksi tambahan per baris (sebelum Payload). */
  renderRowAction?: (row: SyncRow) => ReactNode;
  /** Lencana tambahan untuk baris terkirim. */
  renderSentBadge?: (row: SyncRow) => ReactNode;
  /** Sel wajib per label kolom → chip "Kosong" pada baris belum terkirim. */
  requiredCells?: Readonly<Record<string, string>>;
  /** Judul kolom status (mis. "Status ID" di mode cari). */
  statusHeader?: string;
  /** Ganti label status bawaan (mis. mode cari: "Punya ID", "Siap dicari"). */
  statusLabels?: Partial<Record<SyncStatus, string>>;
}

export function SyncTable({
  data,
  notes,
  loading,
  error,
  rowStates,
  dependsOn,
  filtered,
  search,
  onRetry,
  onOpenPayload,
  onOpenNote,
  renderRowAction,
  renderSentBadge,
  requiredCells,
  statusHeader = "Status kirim",
  statusLabels,
}: SyncTableProps) {
  if (error && !data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Gagal memuat data SIMGOS</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
        <AlertAction>
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RotateCcwIcon aria-hidden data-icon="inline-start" />
            Coba lagi
          </Button>
        </AlertAction>
      </Alert>
    );
  }

  if (!data) return <TableSkeleton />;

  if (data.rows.length === 0) {
    return (
      <Empty className="border border-dashed py-10">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchXIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle>Tidak ada baris</EmptyTitle>
          <EmptyDescription>
            {search
              ? `Tidak ada ${search.label} berawalan “${search.key}”${filtered ? " pada saringan ini" : ""}. Periksa nomornya, ubah saringan, atau hapus pencarian.`
              : filtered
                ? "Tidak ada data untuk saringan ini. Ubah status, jenis, tanggal, atau saringan catatan."
                : "Belum ada data di tabel SIMGOS untuk modul ini."}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div
      role="region"
      aria-label={`Daftar ${data.keyLabel}`}
      aria-busy={loading || undefined}
      className={cn(
        "overflow-hidden rounded-lg border transition-opacity motion-reduce:transition-none",
        loading && "opacity-60",
      )}
    >
      <Table className={cn("text-[13px]", STACK.table)}>
        <TableHeader className={cn("bg-muted/40", STACK.head)}>
          <TableRow className="hover:bg-transparent">
            <TableHead className="h-9 pl-4 text-xs">{data.keyLabel}</TableHead>
            {data.columns.map((c) => (
              <TableHead key={c.label} className="h-9 text-xs">
                {c.label}
              </TableHead>
            ))}
            <TableHead className="h-9 text-xs">{statusHeader}</TableHead>
            <TableHead className="h-9 text-xs">Catatan</TableHead>
            <TableHead
              className={cn(
                "h-9 pr-4 text-right text-xs",
                STICKY_END,
                "@min-5xl/sync:bg-[color-mix(in_oklab,var(--color-muted)_40%,var(--color-card))]",
              )}
            >
              <span className="sr-only">Aksi</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className={STACK.body}>
          {data.rows.map((r) => {
            const run = rowStates[r.key];
            const note = notes[r.key];
            const mark = note?.mark && isMark(note.mark) ? note.mark : null;
            const tint = run
              ? RUN_ROW[run]
              : mark
                ? MARK_META[mark].row
                : r.waitingRef
                  ? TINT.waiting
                  : r.attempted
                    ? TINT.attempted
                    : "";
            return (
              <TableRow
                key={r.key}
                data-run={run}
                className={cn("transition-colors motion-reduce:transition-none", ROW_BG, tint, STACK.row)}
              >
                <TableHead
                  scope="row"
                  className={cn("h-auto py-2 pl-4 font-mono text-xs font-medium", STACK.key)}
                >
                  <KeyCell row={r} />
                </TableHead>
                {r.cells.map((cell, i) => (
                  <TableCell key={i} data-label={cell.label} className={cn("py-2", STACK.cell)}>
                    <CellValue cell={cell} required={r.sent ? undefined : requiredCells?.[cell.label]} />
                  </TableCell>
                ))}
                <TableCell data-label={statusHeader} className={cn("py-2", STACK.cell, STACK.status)}>
                  <SendStatus
                    row={r}
                    run={run}
                    dependsOn={dependsOn}
                    badge={renderSentBadge?.(r)}
                    labels={statusLabels}
                  />
                </TableCell>
                <TableCell
                  data-label="Catatan"
                  className={cn("py-2", STACK.cell, STACK.note)}
                >
                  <NoteButton row={r} note={note} mark={mark} onOpen={onOpenNote} />
                </TableCell>
                <TableCell
                  className={cn(
                    "py-2 pr-4 text-right",
                    STICKY_END,
                    STICKY_BG,
                    "@max-5xl/sync:flex @max-5xl/sync:items-end @max-5xl/sync:justify-end @max-5xl/sync:p-0",
                  )}
                >
                  <span className="inline-flex items-center justify-end gap-1.5">
                    {renderRowAction?.(r)}
                    {data.detailBase && (
                      <Button asChild variant="ghost" size="xs" className="text-primary">
                        <Link
                          href={`${data.detailBase}/${encodeURIComponent(r.key)}`}
                          aria-label={`Rincian ${data.keyLabel} ${r.key}`}
                        >
                          <LayersIcon aria-hidden data-icon="inline-start" />
                          Rincian
                        </Link>
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => onOpenPayload(r.key)}
                      aria-label={`Lihat payload ${data.keyLabel} ${r.key}`}
                    >
                      <BracesIcon aria-hidden data-icon="inline-start" />
                      Payload
                    </Button>
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function KeyCell({ row }: { row: SyncRow }) {
  if (!row.hint || (!row.hint.name && !row.hint.nik)) return <span>{row.key}</span>;
  return (
    <Popover>
      <PopoverTrigger className="rounded-sm border-b border-dotted border-current/50 font-mono outline-hidden hover:border-current focus-visible:ring-2 focus-visible:ring-ring/80">
        {row.key}
        <span className="sr-only"> — lihat calon pasien</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 text-sm">
        <p className="text-xs text-muted-foreground">Calon pasien</p>
        <p className="font-medium">{row.hint.name ?? "—"}</p>
        {row.hint.nik && (
          <p className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
            NIK {row.hint.nik}
            <CopyButton value={row.hint.nik} label="Salin NIK" size="icon-xs" />
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

function CellValue({ cell, required }: { cell: SyncCell; required?: string }) {
  if (cell.value == null || cell.value === "") {
    if (required) {
      // Sel wajib kosong → kiriman akan ditolak; ikon + teks + warna (bukan warna saja).
      return (
        <Badge variant="outline" className="border-current/20 bg-warning-muted text-warning">
          <TriangleAlertIcon aria-hidden data-icon="inline-start" />
          Kosong
          <span className="sr-only">: {required}</span>
        </Badge>
      );
    }
    return <span className="text-muted-foreground">—</span>;
  }
  // Kode status & kelas kunjungan (Encounter) → chip berikon berlabel Indonesia.
  if (cell.type === "status") return <EncounterStatusBadge value={cell.value} />;
  if (cell.type === "class") return <EncounterClassBadge value={cell.value} />;
  if (cell.type === "code" || cell.type === "nik") {
    // Rujukan "<Kolom>/<uuid>" di kolom bernama sama (mis. ServiceRequest) →
    // awalan berulang dibuang & UUID dipendekkan; nilai utuh tetap terbaca.
    const ref = /^([A-Za-z]+)\/([0-9a-f]{8})([0-9a-f-]{28})$/i.exec(cell.value);
    if (ref && ref[1] === cell.label) {
      return (
        <span className="relative font-mono text-xs text-muted-foreground" title={cell.value}>
          <span aria-hidden className="whitespace-nowrap">{`${ref[2]}…`}</span>
          <span className="sr-only">{`${ref[2]}${ref[3]}`}</span>
        </span>
      );
    }
    return <span className="font-mono text-xs text-muted-foreground">{cell.value}</span>;
  }
  if (cell.type === "date" || cell.type === "datetime" || cell.type === "yymmdd") {
    return <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{cell.value}</span>;
  }
  return (
    <span className="line-clamp-2 min-w-24 max-w-48 whitespace-normal @max-5xl/sync:max-w-none" title={cell.value}>
      {cell.value}
    </span>
  );
}

function SendStatus({
  row,
  run,
  dependsOn,
  badge,
  labels,
}: {
  row: SyncRow;
  run: RowRunState | undefined;
  dependsOn: string;
  badge?: ReactNode;
  labels?: Partial<Record<SyncStatus, string>>;
}) {
  if (run) {
    const meta = RUN_STATUS[run];
    return <StatusBadge status={meta.status} label={meta.label ?? labels?.[meta.status]} />;
  }
  if (row.sent) {
    return (
      <span className="flex min-w-0 flex-col items-start gap-0.5 @max-5xl/sync:items-end">
        <span className="flex flex-wrap items-center gap-1">
          <StatusBadge status="sent" label={labels?.sent} />
          {badge}
        </span>
        {row.satuSehatId && (
          <span className="flex max-w-40 min-w-0 items-center gap-0.5">
            <span className="truncate font-mono text-[11px] text-muted-foreground" title={row.satuSehatId}>
              {row.satuSehatId}
            </span>
            <CopyButton value={row.satuSehatId} label="Salin ID Satu Sehat" size="icon-xs" className="size-5" />
          </span>
        )}
      </span>
    );
  }
  if (row.waitingRef) {
    const miss = row.waitingFor?.length ? row.waitingFor.join(" & ") : dependsOn || "referensi";
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <StatusBadge status="waiting" label={`Menunggu ${miss}`} tabIndex={0} />
        </TooltipTrigger>
        <TooltipContent>Belum bisa dikirim: {miss} belum ada di Satu Sehat</TooltipContent>
      </Tooltip>
    );
  }
  if (row.attempted) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <StatusBadge status="attempted" tabIndex={0} />
        </TooltipTrigger>
        <TooltipContent>Pernah dikirim tetapi belum mendapat ID Satu Sehat</TooltipContent>
      </Tooltip>
    );
  }
  const status = row.ready ? "ready" : "pending";
  return <StatusBadge status={status} label={labels?.[status]} />;
}

function NoteButton({
  row,
  note,
  mark,
  onOpen,
}: {
  row: SyncRow;
  note: RowNote | undefined;
  mark: Mark | null;
  onOpen: (row: SyncRow) => void;
}) {
  const has = Boolean(note && (note.mark || note.note));
  if (!has) {
    return (
      <Button
        variant="ghost"
        size="xs"
        className="text-muted-foreground"
        onClick={() => onOpen(row)}
        aria-label={`Tambah catatan ${row.key}`}
      >
        <StickyNoteIcon aria-hidden data-icon="inline-start" />
        Catat
      </Button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(row)}
      aria-label={`Ubah catatan ${row.key}`}
      className="group/note inline-flex max-w-44 min-w-0 @max-5xl/sync:max-w-full items-center gap-1.5 rounded-md px-1 py-0.5 text-left outline-hidden hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/80"
    >
      {mark && <MarkBadge mark={mark} className="shrink-0" />}
      {note?.note && <span className="truncate text-xs text-muted-foreground">{note.note}</span>}
      <PencilIcon aria-hidden className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover/note:opacity-100 group-focus-visible/note:opacity-100" />
    </button>
  );
}

function TableSkeleton() {
  return (
    <div className="space-y-2 rounded-lg border p-4" aria-busy="true" aria-label="Memuat daftar">
      <Skeleton className="h-4 w-1/3" />
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-8 w-full" />
      ))}
    </div>
  );
}

/** Badge jumlah kecil untuk tab/toggle. */
export function CountBadge({ value, className }: { value: number; className?: string }) {
  return (
    <Badge variant="secondary" className={cn("h-4 min-w-4 px-1 text-[10px] tabular-nums", className)}>
      {value.toLocaleString("id-ID")}
    </Badge>
  );
}
