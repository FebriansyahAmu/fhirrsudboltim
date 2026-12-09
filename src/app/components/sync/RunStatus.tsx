"use client";

import { useEffect, useRef, type Ref } from "react";
import {
  CircleCheckIcon,
  CircleStopIcon,
  HourglassIcon,
  ListChecksIcon,
  ScanSearchIcon,
  TriangleAlertIcon,
  XIcon,
  ZapIcon,
} from "lucide-react";
import { SYNC_BATCH } from "@/app/lib/ihs/sync-client";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import type { SyncRunner } from "./use-sync-runner";
import { SEND_WORDING, type SyncWording } from "./wording";

const fmt = (n: number) => n.toLocaleString("id-ID");

/**
 * Status proses kirim: progres + jeda saat berjalan, ringkasan setelah
 * selesai. Wadah `role="status"` selalu terpasang agar pembaca layar
 * mengumumkan perubahan tanpa memindahkan fokus.
 */
export function RunStatus({
  runner,
  stopRef,
  words = SEND_WORDING,
}: {
  runner: SyncRunner;
  stopRef?: Ref<HTMLButtonElement>;
  words?: SyncWording;
}) {
  const { mode, stats, queueTotal, wait, stopping, summary } = runner;

  return (
    <div role="status" aria-live="polite" className="empty:hidden">
      {mode ? (
        <div className="space-y-2 rounded-lg border border-running/25 bg-running-muted/50 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="flex items-center gap-2 text-sm font-medium">
              {wait ? (
                <HourglassIcon aria-hidden className="size-4 text-running" />
              ) : (
                <Spinner className="size-4 text-running" />
              )}
              {mode === "queue" ? words.queueRunning : words.autoRunning}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {mode === "queue"
                ? `${fmt(stats.processed)} / ${fmt(queueTotal)} diproses`
                : `${fmt(stats.processed)} diproses`}
              {" · "}
              <span className="text-success">
                {fmt(stats.ok)} {words.ok}
              </span>
              {stats.fail > 0 && (
                <>
                  {" · "}
                  <span className="text-destructive">
                    {fmt(stats.fail)} {words.fail}
                  </span>
                </>
              )}
            </span>
            <Button
              ref={stopRef}
              variant="outline"
              size="xs"
              // aria-disabled (bukan disabled) agar fokus tetap di tombol saat menunggu berhenti.
              aria-disabled={stopping || undefined}
              className={cn(
                "ml-auto",
                stopping && "cursor-not-allowed opacity-50 active:not-aria-[haspopup]:translate-y-0",
              )}
              onClick={() => !stopping && runner.stop()}
            >
              <CircleStopIcon aria-hidden data-icon="inline-start" />
              {stopping ? "Menghentikan…" : "Hentikan"}
            </Button>
          </div>

          {wait ? (
            <div className="space-y-1">
              <Progress
                value={((wait.total - wait.secs) / wait.total) * 100}
                aria-label="Sisa jeda"
                className="h-1.5 bg-running/15 *:data-[slot=progress-indicator]:bg-running"
              />
              <p className="text-xs text-muted-foreground tabular-nums">
                {wait.reason === "batch"
                  ? `Jeda antar-batch (${SYNC_BATCH.size} entri) — lanjut dalam ${wait.secs} dtk`
                  : `Batas laju Satu Sehat (429) — mencoba lagi dalam ${wait.secs} dtk`}
              </p>
            </div>
          ) : mode === "queue" ? (
            <Progress
              value={queueTotal ? (stats.processed / queueTotal) * 100 : 0}
              aria-label={`Progres ${words.queue.toLowerCase()}`}
              className="h-1.5 bg-running/15 *:data-[slot=progress-indicator]:bg-running"
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              Saringan dikunci selama {words.resolve ? "pencarian" : "pengiriman"}. Jeda {SYNC_BATCH.pauseSecs} dtk tiap{" "}
              {SYNC_BATCH.size} entri.
            </p>
          )}
        </div>
      ) : summary ? (
        <Summary summary={summary} onDismiss={runner.dismissSummary} words={words} />
      ) : null}
    </div>
  );
}

function Summary({
  summary,
  onDismiss,
  words,
}: {
  summary: NonNullable<SyncRunner["summary"]>;
  onDismiss: () => void;
  words: SyncWording;
}) {
  const failed = summary.fail > 0;
  const boxRef = useRef<HTMLDivElement>(null);

  // Tombol Hentikan hilang saat proses selesai → fokus jangan jatuh ke <body>.
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body) boxRef.current?.focus({ preventScroll: true });
  }, []);
  const Icon = failed ? TriangleAlertIcon : CircleCheckIcon;
  const KindIcon = summary.kind === "queue" ? (words.resolve ? ScanSearchIcon : ListChecksIcon) : ZapIcon;
  const title =
    summary.kind === "queue" ? words.queueDone : summary.stopped ? words.autoStopped : words.autoDone;

  return (
    <div
      ref={boxRef}
      tabIndex={-1}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 outline-hidden",
        failed ? "border-warning/30 bg-warning-muted/60" : "border-success/25 bg-success-muted/60",
      )}
    >
      <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", failed ? "text-warning" : "text-success")} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <KindIcon aria-hidden className="size-3.5 text-muted-foreground" />
          {title}
        </p>
        <p className="text-xs text-pretty text-muted-foreground tabular-nums">
          <span className="text-success">
            {fmt(summary.ok)} {words.ok}
          </span>
          {", "}
          <span className={cn(failed && "text-destructive")}>
            {fmt(summary.fail)} {words.fail}
          </span>
          {summary.kind === "queue"
            ? ` dari ${fmt(summary.total)} baris di halaman ini.`
            : "."}
          {summary.kind === "auto" && summary.skipped > 0 && ` ${fmt(summary.skipped)} baris bercatatan dilewati.`}
          {failed && ` ${words.failNote}`}
        </p>
      </div>
      <Button variant="ghost" size="icon-xs" onClick={onDismiss} aria-label="Tutup ringkasan">
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}
