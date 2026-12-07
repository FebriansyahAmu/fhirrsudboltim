"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DatabaseIcon, ListChecksIcon, ZapIcon } from "lucide-react";
import { toast } from "sonner";
import { PagerBar } from "@/app/components/common/PagerBar";
import { useReturnFocus } from "@/app/components/common/use-return-focus";
import type { PayloadSource } from "@/app/components/modules/form/types";
import {
  SYNC_BATCH,
  SYNC_PAGE_SIZE,
  isQueueEligible,
  unsentForFilter,
  type ListQuery,
  type SummaryCounts,
} from "@/app/lib/ihs/sync-client";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { NoteDialog } from "./NoteDialog";
import { PayloadDialog } from "./PayloadDialog";
import { RunConfirmDialog } from "./RunConfirmDialog";
import { RunStatus } from "./RunStatus";
import { SyncTable } from "./SyncTable";
import { SyncToolbar } from "./SyncToolbar";
import { usePayload } from "./use-payload";
import { useRowNote } from "./use-row-note";
import { useSyncList } from "./use-sync-list";
import { useSyncRunner, type RunMode } from "./use-sync-runner";

const fmt = (n: number) => n.toLocaleString("id-ID");

const FILTER_LABEL: Record<ListQuery["filter"], string> = {
  semua: "semua status",
  belum: "status Belum",
  siap: "status Siap",
  terkirim: "status Terkirim",
};

export interface SyncPanelProps {
  module: string;
  resourceType: string;
  title: string;
  description?: ReactNode;
  /** Kontrol tambahan di kepala kartu (mis. pemilih jenis). */
  headerExtra?: ReactNode;
  /** Muat payload baris ke form Kirim manual. */
  onUsePayload?: (payload: unknown, source: PayloadSource) => void;
  /** Ringkasan hitungan terbaru (mis. untuk badge tab halaman). */
  onSummary?: (summary: SummaryCounts | null) => void;
  /** Proses kirim mulai/berhenti (mis. untuk mengunci kontrol di luar panel). */
  onBusyChange?: (busy: boolean) => void;
}

/**
 * Panel sinkron SIMGOS → Satu Sehat untuk satu modul: status kirim, saringan,
 * tabel baris, pratinjau payload, catatan, Kirim antrian & Auto kirim.
 * SIMGOS hanya dibaca; tulis-balik ID terjadi di server setelah POST sukses.
 */
export function SyncPanel({
  module,
  resourceType,
  title,
  description,
  headerExtra,
  onUsePayload,
  onSummary,
  onBusyChange,
}: SyncPanelProps) {
  const list = useSyncList(module);
  const runner = useSyncRunner(module, list);
  const payload = usePayload(module);
  const note = useRowNote(module, list);
  const [confirm, setConfirm] = useState<RunMode | null>(null);
  // Satu dialog terbuka pada satu waktu → satu penyimpan fokus cukup.
  const returnFocus = useReturnFocus();
  const stopBtnRef = useRef<HTMLButtonElement>(null);
  const startedRef = useRef(false);

  const { query, data, notes, loading } = list;
  const busy = runner.mode !== null;
  const summary = data?.summary ?? null;
  const keyLabel = data?.keyLabel ?? "Ref";
  const searchLabel = data?.searchLabel ?? keyLabel;
  const dependsOn = data?.dependsOnLabels?.join(" & ") || data?.dependsOnLabel || "";

  const eligible = useMemo(
    () => (data ? data.rows.filter((r) => isQueueEligible(r, notes)).length : 0),
    [data, notes],
  );
  const autoEstimate = unsentForFilter(summary, query.filter);
  const filtered = query.filter !== "semua" || Boolean(query.note || query.from || query.hideNoted);

  // Ringkasan antrian hanya berlaku untuk halaman/saringan saat dijalankan.
  const { clearQueueSummary } = runner;
  useEffect(() => clearQueueSummary(), [query, clearQueueSummary]);

  useEffect(() => onSummary?.(summary), [summary, onSummary]);
  useEffect(() => onBusyChange?.(busy), [busy, onBusyChange]);

  const queueReason = busy
    ? "Proses kirim sedang berjalan"
    : !data
      ? "Memuat data…"
      : eligible === 0
        ? "Tidak ada baris siap di halaman ini — yang terkirim, bercatatan, atau menunggu referensi dilewati"
        : null;
  const autoReason = busy
    ? "Proses kirim sedang berjalan"
    : !data
      ? "Memuat data…"
      : query.note
        ? "Matikan saringan catatan dulu — baris bercatatan tidak pernah dikirim otomatis"
        : query.filter === "terkirim"
          ? "Saringan Terkirim tidak berisi baris untuk dikirim"
          : null;

  const dateScope = query.from ? (query.to && query.to !== query.from ? `${query.from} s/d ${query.to}` : query.from) : null;
  const keyScope = query.key ? `${searchLabel} berawalan “${query.key}”` : null;
  const scope = [FILTER_LABEL[query.filter], dateScope, keyScope].filter(Boolean).join(" · ");

  const run = (mode: RunMode) => {
    startedRef.current = true;
    setConfirm(null);
    void (mode === "queue" ? runner.runQueue() : runner.runAuto());
  };

  return (
    <Card className="@container/sync gap-0" aria-busy={busy || undefined}>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3 border-b">
        <div className="min-w-0 space-y-1">
          <CardTitle className="flex flex-wrap items-center gap-2 font-heading text-base">
            {title}
            <Badge variant="outline" className="font-normal text-muted-foreground">
              <DatabaseIcon aria-hidden data-icon="inline-start" />
              SIMGOS · baca saja
            </Badge>
          </CardTitle>
          {description && <CardDescription className="text-pretty">{description}</CardDescription>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ActionButton
            variant="outline"
            icon={ListChecksIcon}
            reason={queueReason}
            hint={`Kirim ${fmt(eligible)} baris siap di halaman ini, satu per satu`}
            onClick={() => {
              returnFocus.capture();
              setConfirm("queue");
            }}
          >
            Kirim antrian
            <span className="tabular-nums text-muted-foreground">{fmt(eligible)}</span>
          </ActionButton>
          <ActionButton
            icon={ZapIcon}
            reason={autoReason}
            hint={`Kirim semua baris belum terkirim di seluruh halaman · jeda ${SYNC_BATCH.pauseSecs} dtk tiap ${SYNC_BATCH.size} entri`}
            onClick={() => {
              returnFocus.capture();
              setConfirm("auto");
            }}
          >
            Auto kirim
          </ActionButton>
        </div>
        {/* min-w-0: item flex tidak melebar mengikuti isi → baris pemilih bisa digulir. */}
        {headerExtra && <div className="min-w-0 basis-full">{headerExtra}</div>}
      </CardHeader>

      <CardContent className="space-y-3 pt-(--card-spacing)">
        <CoverageMeter summary={summary} dependsOn={dependsOn} dated={Boolean(query.from)} />

        <SyncToolbar
          query={query}
          data={data}
          loading={loading}
          busy={busy}
          onChange={(patch) => void list.update(patch)}
          onRefresh={() => void list.reload()}
        />

        <RunStatus runner={runner} stopRef={stopBtnRef} />

        {list.error && data && (
          <Alert variant="destructive" className="py-2">
            <AlertDescription>Gagal memuat ulang: {list.error}</AlertDescription>
          </Alert>
        )}

        <SyncTable
          data={data}
          notes={notes}
          loading={loading}
          error={list.error}
          rowStates={runner.rowStates}
          dependsOn={dependsOn}
          filtered={filtered}
          search={query.key ? { label: searchLabel, key: query.key } : null}
          onRetry={() => void list.reload()}
          onOpenPayload={(key) => {
            returnFocus.capture();
            payload.open(key);
          }}
          onOpenNote={(row) => {
            returnFocus.capture();
            note.openFor(row);
          }}
        />

        {data && (
          <PagerBar
            page={data.page}
            totalPages={data.totalPages}
            totalRows={data.totalRows}
            pageSize={SYNC_PAGE_SIZE}
            disabled={busy || loading}
            onPageChange={(page) => void list.update({ page })}
          />
        )}
      </CardContent>

      <PayloadDialog
        payload={payload}
        keyLabel={keyLabel}
        resourceType={resourceType}
        onUse={onUsePayload ? (p, src) => onUsePayload(p, { module, ...src }) : undefined}
        onCloseAutoFocus={returnFocus.onCloseAutoFocus}
      />
      <NoteDialog
        editor={note}
        keyLabel={keyLabel}
        onSaved={(msg) => toast.success(msg)}
        onCloseAutoFocus={returnFocus.onCloseAutoFocus}
      />
      <RunConfirmDialog
        mode={confirm}
        queueCount={eligible}
        autoEstimate={autoEstimate}
        scope={scope}
        onConfirm={run}
        onCancel={() => setConfirm(null)}
        onCloseAutoFocus={(e) => {
          // Proses dimulai → fokus ke "Hentikan" (aksi berikutnya yang relevan).
          if (startedRef.current && stopBtnRef.current) {
            startedRef.current = false;
            e.preventDefault();
            stopBtnRef.current.focus({ preventScroll: true });
            return;
          }
          startedRef.current = false;
          returnFocus.onCloseAutoFocus(e);
        }}
      />
    </Card>
  );
}

/**
 * Tombol aksi kecil yang tetap bisa difokus saat tidak tersedia
 * (`aria-disabled`) dan menjelaskan alasannya lewat tooltip.
 */
function ActionButton({
  children,
  icon: Icon,
  reason,
  hint,
  variant = "default",
  onClick,
}: {
  children: ReactNode;
  icon: typeof ZapIcon;
  reason: string | null;
  hint: string;
  variant?: "default" | "outline";
  onClick: () => void;
}) {
  const off = reason !== null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={variant}
          size="sm"
          aria-disabled={off || undefined}
          onClick={() => !off && onClick()}
          className={cn(off && "cursor-not-allowed opacity-50 active:not-aria-[haspopup]:translate-y-0")}
        >
          <Icon aria-hidden data-icon="inline-start" />
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-pretty">{reason ?? hint}</TooltipContent>
    </Tooltip>
  );
}

/** Meter cakupan: porsi baris yang sudah punya ID Satu Sehat. */
function CoverageMeter({
  summary,
  dependsOn,
  dated,
}: {
  summary: SummaryCounts | null;
  dependsOn: string;
  dated: boolean;
}) {
  if (!summary) return <div className="h-9" aria-hidden />;
  const pct = summary.total ? (summary.terkirim / summary.total) * 100 : 0;
  const pctLabel = pct > 0 && pct < 1 ? "<1" : Math.round(pct).toString();
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm">
          <span className="font-heading text-lg font-semibold tabular-nums">{pctLabel}%</span>{" "}
          <span className="text-muted-foreground">
            terkirim · {fmt(summary.terkirim)} dari {fmt(summary.total)} baris{dated ? " pada rentang ini" : ""}
          </span>
        </p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
          <span>
            Belum <span className="font-medium text-foreground">{fmt(summary.belum)}</span>
          </span>
          <span>
            Siap <span className="font-medium text-foreground">{fmt(summary.siap)}</span>
          </span>
          {summary.menunggu > 0 && (
            <span className="text-waiting">
              Menunggu {dependsOn || "referensi"} <span className="font-medium">{fmt(summary.menunggu)}</span>
            </span>
          )}
        </p>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className="h-full rounded-full bg-success transition-[width] duration-500 motion-reduce:transition-none"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
