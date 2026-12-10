"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronRightIcon, DatabaseIcon, ListChecksIcon, ScanSearchIcon, WrenchIcon, ZapIcon } from "lucide-react";
import { toast } from "sonner";
import { PagerBar } from "@/app/components/common/PagerBar";
import { useReturnFocus } from "@/app/components/common/use-return-focus";
import type { PayloadSource } from "@/app/components/modules/form/types";
import {
  SYNC_BATCH,
  SYNC_PAGE_SIZE,
  isQueueEligible,
  unsentForFilter,
  type SummaryCounts,
} from "@/app/lib/ihs/sync-client";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { SyncExtension } from "./extension";
import { NoteDialog } from "./NoteDialog";
import { PayloadDialog } from "./PayloadDialog";
import { ResolveDialog } from "./ResolveDialog";
import { RunConfirmDialog } from "./RunConfirmDialog";
import { RunStatus } from "./RunStatus";
import { SyncTable } from "./SyncTable";
import { SyncToolbar } from "./SyncToolbar";
import { usePayload } from "./use-payload";
import { useRowNote } from "./use-row-note";
import { useSyncList } from "./use-sync-list";
import { useSyncRunner, type RowRunState, type RunMode } from "./use-sync-runner";
import { SEND_WORDING, resolveWording } from "./wording";

const fmt = (n: number) => n.toLocaleString("id-ID");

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
  /** Alat & saringan khusus modul (opsional). */
  extension?: SyncExtension;
  /** Nilai baru → muat ulang daftar (mis. setelah bagian lain membuat baris). */
  reloadSignal?: number;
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
  extension: ext,
  reloadSignal,
}: SyncPanelProps) {
  // Sakelar payload (mis. performer default) → kueri rakitan payload yang sama
  // untuk pratinjau, Kirim antrian, dan Auto kirim.
  const [payloadFlag, setPayloadFlag] = useState(false);
  const payloadParams = ext?.payloadSwitch && payloadFlag ? `${ext.payloadSwitch.param}=1` : "";
  const list = useSyncList(module);
  const rv = ext?.resolve;
  // Mode cari (resource master): GET by identifier menggantikan POST.
  const words = useMemo(() => (rv ? resolveWording(rv) : SEND_WORDING), [rv]);
  const runnerResolve = useMemo(
    () => (rv ? { resourceType, identifierSystem: rv.identifierSystem, keyPattern: rv.keyPattern } : null),
    [rv, resourceType],
  );
  const runner = useSyncRunner(module, list, payloadParams, runnerResolve);
  const payload = usePayload(module, payloadParams);
  const note = useRowNote(module, list);
  // Alat perbaikan data: sedang berjalan + status baris yang diprosesnya.
  const [toolBusy, setToolBusy] = useState(false);
  const [toolRowStates, setToolRowStates] = useState<Record<string, RowRunState>>({});
  const [toolsOpen, setToolsOpen] = useState(false);
  const [rowFilterOn, setRowFilterOn] = useState(false);
  const [confirm, setConfirm] = useState<RunMode | null>(null);
  // Mode cari: baris belum ber-ID membuka dialog "permintaan cari", bukan payload.
  const [resolveKey, setResolveKey] = useState<string | null>(null);
  // Satu dialog terbuka pada satu waktu → satu penyimpan fokus cukup.
  const returnFocus = useReturnFocus();
  const stopBtnRef = useRef<HTMLButtonElement>(null);
  const startedRef = useRef(false);

  const { query, data, notes, loading } = list;
  const sendBusy = runner.mode !== null;
  const busy = sendBusy || toolBusy;
  const jenisOption = ext?.jenis?.options.find((o) => o.value === query.jenis);
  const rowFilter = rowFilterOn ? jenisOption?.rowFilter : undefined;
  // Saringan tampilan (halaman ini saja) — tidak mengubah hitungan/paginasi server.
  const shownData = useMemo(
    () => (data && rowFilter ? { ...data, rows: data.rows.filter(rowFilter.test) } : data),
    [data, rowFilter],
  );
  const summary = data?.summary ?? null;
  const keyLabel = data?.keyLabel ?? "Ref";
  const searchLabel = data?.searchLabel ?? keyLabel;
  const dependsOn = data?.dependsOnLabels?.join(" & ") || data?.dependsOnLabel || "";

  const eligible = useMemo(
    () =>
      data
        ? data.rows.filter((r) => isQueueEligible(r, notes) && (!rv || rv.keyPattern.test(r.key))).length
        : 0,
    [data, notes, rv],
  );
  // Mode cari: hanya kunci yang bisa dicari (= "Siap") yang ikut Auto cari.
  const autoEstimate = rv
    ? query.filter === "terkirim"
      ? 0
      : (summary?.siap ?? 0)
    : unsentForFilter(summary, query.filter);
  const filtered =
    query.filter !== "semua" || Boolean(query.note || query.from || query.hideNoted || query.jenis || rowFilter);

  // Ringkasan antrian hanya berlaku untuk halaman/saringan saat dijalankan.
  const { clearQueueSummary } = runner;
  useEffect(() => clearQueueSummary(), [query, clearQueueSummary]);

  useEffect(() => onSummary?.(summary), [summary, onSummary]);
  useEffect(() => onBusyChange?.(busy), [busy, onBusyChange]);

  // Sinyal dari luar panel (mis. Encounter baru dibuat) → muat ulang kueri saat ini.
  const { reload } = list;
  const lastSignal = useRef(reloadSignal);
  useEffect(() => {
    if (reloadSignal === lastSignal.current) return;
    lastSignal.current = reloadSignal;
    void reload();
  }, [reloadSignal, reload]);

  const busyReason = toolBusy ? "Alat perbaikan data sedang berjalan" : "Proses kirim sedang berjalan";
  const queueReason = busy
    ? busyReason
    : !data
      ? "Memuat data…"
      : eligible === 0
        ? rv
          ? `Tidak ada ${rv.noun} siap dicari di halaman ini — yang punya ID, bercatatan, atau ber-${rv.invalidLabel} dilewati`
          : "Tidak ada baris siap di halaman ini — yang terkirim, bercatatan, atau menunggu referensi dilewati"
        : null;
  const autoReason = busy
    ? busyReason
    : !data
      ? "Memuat data…"
      : query.note
        ? `Matikan saringan catatan dulu — baris bercatatan tidak pernah ${rv ? "dicari" : "dikirim"} otomatis`
        : query.filter === "terkirim"
          ? `Saringan ${words.filters.terkirim.label} tidak berisi baris untuk ${rv ? "dicari" : "dikirim"}`
          : null;

  const dateScope = query.from ? (query.to && query.to !== query.from ? `${query.from} s/d ${query.to}` : query.from) : null;
  const keyScope = query.key ? `${searchLabel} berawalan “${query.key}”` : null;
  const jenisScope = query.jenis && jenisOption ? `jenis ${jenisOption.label}` : null;
  const statusScope = query.filter === "semua" ? "semua status" : `status ${words.filters[query.filter].label}`;
  const scope = [statusScope, jenisScope, dateScope, keyScope].filter(Boolean).join(" · ");
  const PayloadSwitchIcon = ext?.payloadSwitch?.icon;
  const Tools = ext?.tools?.Component;
  const RowAction = ext?.RowAction;

  const openPayload = (key: string) => {
    returnFocus.capture();
    // Mode cari: baris belum ber-ID belum punya payload — tampilkan permintaan cari.
    if (rv && !data?.rows.find((r) => r.key === key)?.sent) {
      setResolveKey(key);
      return;
    }
    payload.open(key);
  };
  // "Gunakan untuk PUT" hanya untuk baris terkirim (punya ID Satu Sehat).
  const putId = ext?.putAutofill && payload.key ? (data?.rows.find((r) => r.key === payload.key)?.satuSehatId ?? null) : null;

  const run = (mode: RunMode) => {
    startedRef.current = true;
    setConfirm(null);
    void (mode === "queue" ? runner.runQueue() : runner.runAuto());
  };

  return (
    <Card className="@container/sync gap-0" aria-busy={busy || undefined}>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3 border-b">
        {/* flex-1 + basis: blok judul menyusut (deskripsi panjang membungkus) agar
            tombol tetap sejajar judul; baru turun ke baris baru di lebar sempit. */}
        <div className="min-w-0 flex-1 basis-80 space-y-1">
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
          {ext?.payloadSwitch && PayloadSwitchIcon && (
            <PayloadSwitch
              label={ext.payloadSwitch.label}
              hint={ext.payloadSwitch.hint}
              icon={PayloadSwitchIcon}
              checked={payloadFlag}
              locked={busy}
              onChange={setPayloadFlag}
            />
          )}
          <ActionButton
            variant="outline"
            icon={rv ? ScanSearchIcon : ListChecksIcon}
            reason={queueReason}
            hint={
              rv
                ? `Cari ${fmt(eligible)} ${rv.noun} siap di halaman ini di Satu Sehat, satu per satu`
                : `Kirim ${fmt(eligible)} baris siap di halaman ini, satu per satu`
            }
            onClick={() => {
              returnFocus.capture();
              setConfirm("queue");
            }}
          >
            {words.queue}
            <span className="tabular-nums text-muted-foreground">{fmt(eligible)}</span>
          </ActionButton>
          <ActionButton
            icon={ZapIcon}
            reason={autoReason}
            hint={
              rv
                ? `Cari semua ${rv.noun} siap di seluruh halaman · jeda ${SYNC_BATCH.pauseSecs} dtk tiap ${SYNC_BATCH.size} entri`
                : `Kirim semua baris belum terkirim di seluruh halaman · jeda ${SYNC_BATCH.pauseSecs} dtk tiap ${SYNC_BATCH.size} entri`
            }
            onClick={() => {
              returnFocus.capture();
              setConfirm("auto");
            }}
          >
            {words.auto}
          </ActionButton>
        </div>
        {/* min-w-0: item flex tidak melebar mengikuti isi → baris pemilih bisa digulir. */}
        {headerExtra && <div className="min-w-0 basis-full">{headerExtra}</div>}
      </CardHeader>

      <CardContent className="space-y-3 pt-(--card-spacing)">
        <CoverageMeter summary={summary} dependsOn={dependsOn} dated={Boolean(query.from)} word={words.coverage} />

        <SyncToolbar
          query={query}
          data={data}
          loading={loading}
          busy={busy}
          jenis={ext?.jenis}
          filterLabels={words.filters}
          rowFilter={
            jenisOption?.rowFilter
              ? { ...jenisOption.rowFilter, on: rowFilterOn, onChange: setRowFilterOn }
              : undefined
          }
          onChange={(patch) => {
            if (patch.jenis !== undefined && patch.jenis !== query.jenis) setRowFilterOn(false);
            void list.update(patch);
          }}
          onRefresh={() => void list.reload()}
        />

        {ext?.tools && Tools && (
          <ToolsDisclosure
            title={ext.tools.title}
            description={ext.tools.description}
            count={ext.tools.count}
            running={toolBusy}
            open={toolsOpen}
            onOpenChange={setToolsOpen}
          >
            <Tools
              module={module}
              query={query}
              data={data}
              loading={loading}
              sendBusy={sendBusy}
              setBusy={setToolBusy}
              reload={list.reload}
              update={list.update}
              apply={list.apply}
              setRowStates={setToolRowStates}
              openPayload={openPayload}
            />
          </ToolsDisclosure>
        )}

        <RunStatus runner={runner} stopRef={stopBtnRef} words={words} />

        {list.error && data && (
          <Alert variant="destructive" className="py-2">
            <AlertDescription>Gagal memuat ulang: {list.error}</AlertDescription>
          </Alert>
        )}

        <SyncTable
          data={shownData}
          notes={notes}
          loading={loading}
          error={list.error}
          rowStates={toolBusy ? { ...runner.rowStates, ...toolRowStates } : runner.rowStates}
          dependsOn={dependsOn}
          filtered={filtered}
          search={query.key ? { label: searchLabel, key: query.key } : null}
          onRetry={() => void list.reload()}
          onOpenPayload={openPayload}
          onOpenNote={(row) => {
            returnFocus.capture();
            note.openFor(row);
          }}
          renderRowAction={
            RowAction
              ? (row) => <RowAction module={module} row={row} locked={busy} reload={list.reload} />
              : undefined
          }
          renderSentBadge={ext?.sentBadge}
          requiredCells={ext?.requiredCells}
          statusHeader={words.statusHeader}
          statusLabels={words.status}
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
        // Mode cari: resource master tidak dikirim dari form → tanpa "Gunakan di form".
        onUse={onUsePayload && !rv ? (p, src) => onUsePayload(p, { module, ...src }) : undefined}
        putId={putId}
        onCloseAutoFocus={returnFocus.onCloseAutoFocus}
      />
      {rv && (
        <ResolveDialog
          resolveKey={resolveKey}
          keyLabel={keyLabel}
          resourceType={resourceType}
          resolve={rv}
          note={resolveKey ? (notes[resolveKey] ?? null) : null}
          onClose={() => setResolveKey(null)}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
        />
      )}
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
        words={words}
        resolve={rv}
        dependsOn={dependsOn}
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
 * Sakelar kueri payload di kepala panel. Tetap bisa difokus saat dikunci
 * (`aria-disabled`) agar fokus tidak hilang ketika proses kirim dimulai.
 */
function PayloadSwitch({
  label,
  hint,
  icon: Icon,
  checked,
  locked,
  onChange,
}: {
  label: string;
  hint: string;
  icon: typeof ZapIcon;
  checked: boolean;
  locked: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <Tooltip>
      {/* Pemicu = pembungkus, bukan Switch: TooltipTrigger asChild menimpa
          data-state Switch ("closed") sehingga warna track hilang. Fokus pada
          Switch tetap membuka tooltip (focus menggelembung). */}
      <TooltipTrigger asChild>
        <div
          className={cn(
            "flex h-7 items-center gap-2 rounded-lg bg-muted px-2.5 transition-colors motion-reduce:transition-none dark:bg-input/30",
            checked && "bg-accent text-accent-foreground dark:bg-accent",
            locked && "opacity-60",
          )}
        >
          <Switch
            id={id}
            size="sm"
            checked={checked}
            aria-disabled={locked || undefined}
            aria-describedby={hintId}
            // Track mati lebih tegas di atas latar bisu (bawaan --input terlalu pucat).
            className="data-unchecked:bg-foreground/20 dark:data-unchecked:bg-foreground/25"
            onCheckedChange={(v) => !locked && onChange(v)}
          />
          <Label htmlFor={id} className="gap-1.5 text-xs font-medium whitespace-nowrap">
            <Icon aria-hidden className={cn("size-3.5", checked ? "text-primary" : "text-muted-foreground")} />
            {label}
          </Label>
          <span id={hintId} className="sr-only">
            {hint}
          </span>
        </div>
      </TooltipTrigger>
      <TooltipContent aria-hidden className="max-w-72 text-pretty">
        {locked ? "Dikunci selama proses berjalan" : hint}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Bagian lipat "Alat perbaikan data" (tertutup secara bawaan). Isi tetap
 * terpasang saat dilipat → alat yang berjalan tidak terhenti.
 */
function ToolsDisclosure({
  title,
  description,
  count,
  running,
  open,
  onOpenChange,
  children,
}: {
  title: string;
  description: string;
  count: number;
  running: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <details
      open={open}
      onToggle={(e) => onOpenChange(e.currentTarget.open)}
      className="group/tools rounded-lg bg-muted/50 dark:bg-input/20"
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg px-3 py-2 outline-hidden select-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/80 dark:hover:bg-input/30 [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open/tools:rotate-90 motion-reduce:transition-none"
        />
        <WrenchIcon aria-hidden className="size-3.5 shrink-0 text-primary" />
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{count} alat</span>
        {running && (
          <Badge variant="secondary" className="bg-running-muted text-running">
            Berjalan
          </Badge>
        )}
        <span className="basis-full pl-6 text-xs text-pretty text-muted-foreground @2xl/sync:ml-auto @2xl/sync:basis-auto @2xl/sync:pl-0">
          {description}
        </span>
      </summary>
      <div className="px-3 pt-1 pb-3">{children}</div>
    </details>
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
  word,
}: {
  summary: SummaryCounts | null;
  dependsOn: string;
  dated: boolean;
  /** Kata cakupan, mis. "terkirim" / "punya ID". */
  word: string;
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
            {word} · {fmt(summary.terkirim)} dari {fmt(summary.total)} baris{dated ? " pada rentang ini" : ""}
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
