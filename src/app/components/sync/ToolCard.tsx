"use client";

import { useState, type ReactNode } from "react";
import { CalendarRangeIcon, PlayIcon, SquareIcon, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Hasil terakhir sebuah alat. */
export interface ToolOutcome {
  tone: "ok" | "warn" | "fail";
  text: string;
}

const OUTCOME_TONE: Record<ToolOutcome["tone"], string> = {
  ok: "text-success",
  warn: "text-warning",
  fail: "text-destructive",
};

export interface ToolCardProps {
  icon: LucideIcon;
  group: string;
  groupIcon: LucideIcon;
  title: string;
  description: string;
  progress: string | null;
  outcome?: ToolOutcome;
  extra?: ReactNode;
  primary: { label: string; onClick: () => void };
  secondary?: { label: string; onClick: () => void } | null;
  lockReason: string | null;
  buttonRef: (el: HTMLButtonElement | null) => void;
  running: boolean;
  stopping?: boolean;
  /** Ada → alat berupa loop yang bisa dihentikan. */
  onStop?: () => void;
  /** Isi tambahan di bawah hasil (mis. daftar tinjauan). */
  children?: ReactNode;
  className?: string;
}

/**
 * Satu alat: judul, penjelasan satu paragraf, kemajuan, hasil terakhir, dan
 * tombol kecil. Tombol utama tetap elemen yang sama saat berganti menjadi
 * "Hentikan" → fokus tidak hilang ketika proses dimulai.
 */
export function ToolCard({
  icon: Icon,
  group,
  groupIcon: GroupIcon,
  title,
  description,
  progress,
  outcome,
  extra,
  primary,
  secondary,
  lockReason,
  buttonRef,
  running,
  stopping,
  onStop,
  children,
  className,
}: ToolCardProps) {
  const canStop = running && onStop;
  const locked = !running && lockReason !== null;
  return (
    <section
      aria-label={title}
      aria-busy={running || undefined}
      className={cn(
        "flex flex-col gap-2 rounded-lg bg-card p-3 ring-1 ring-foreground/5 transition-shadow motion-reduce:transition-none",
        running && "ring-running/40",
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground",
            running && "bg-running-muted text-running",
          )}
        >
          <Icon className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium">
            {title}
            <Badge variant="secondary" className="font-normal text-muted-foreground">
              <GroupIcon aria-hidden data-icon="inline-start" />
              {group}
            </Badge>
          </p>
          <p className="text-xs text-pretty text-muted-foreground">{description}</p>
        </div>
      </div>

      {extra && <div className="pl-9.5">{extra}</div>}

      <div className="flex flex-wrap items-center gap-2 pl-9.5">
        <LockTip reason={locked ? lockReason : null}>
          <Button
            ref={buttonRef}
            size="xs"
            variant={canStop ? "outline" : "secondary"}
            aria-disabled={locked || (running && !canStop) || stopping || undefined}
            onClick={() => {
              if (canStop) {
                if (!stopping) onStop();
                return;
              }
              if (!locked && !running) primary.onClick();
            }}
            className={cn(
              (locked || stopping || (running && !canStop)) && "cursor-not-allowed opacity-60",
              canStop && "text-destructive",
            )}
          >
            {running ? (
              canStop ? (
                <SquareIcon aria-hidden data-icon="inline-start" className="fill-current" />
              ) : (
                <Spinner data-icon="inline-start" />
              )
            ) : (
              <PlayIcon aria-hidden data-icon="inline-start" />
            )}
            {running ? (canStop ? (stopping ? "Menghentikan…" : "Hentikan") : "Memproses…") : primary.label}
          </Button>
        </LockTip>
        {secondary && !running && (
          <LockTip reason={locked ? lockReason : null}>
            <Button
              size="xs"
              aria-disabled={locked || undefined}
              onClick={() => !locked && secondary.onClick()}
              className={cn(locked && "cursor-not-allowed opacity-60")}
            >
              <PlayIcon aria-hidden data-icon="inline-start" />
              {secondary.label}
            </Button>
          </LockTip>
        )}
        {progress && (
          <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-running tabular-nums">
            {canStop && <Spinner className="size-3" />}
            {progress}
          </span>
        )}
      </div>

      {/* Selalu terpasang (live region); kosong → sr-only agar tidak memakan jarak. */}
      <p role="status" className={cn("pl-9.5 text-xs text-pretty empty:sr-only", outcome && OUTCOME_TONE[outcome.tone])}>
        {!running && outcome ? outcome.text : ""}
      </p>

      {children}
    </section>
  );
}

/**
 * Tooltip alasan saat tombol dikunci (tombol tetap bisa difokus lewat
 * aria-disabled). Pohon selalu sama (Tooltip tetap terpasang) → tombol tidak
 * di-remount saat status kunci berubah, jadi fokus tidak hilang.
 */
export function LockTip({ reason, children }: { reason: string | null; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={reason ? open : false} onOpenChange={setOpen}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent className="max-w-64 text-pretty">{reason}</TooltipContent>
    </Tooltip>
  );
}

export type ToolScope = "semua" | "rentang";

/** Label rentang tanggal saringan, mis. "2026-12-01 s/d 2026-12-07"; "" bila kosong. */
export function rangeLabelOf(from: string | null, to: string | null): string {
  if (from) return to && to !== from ? `${from} s/d ${to}` : from;
  return to ?? "";
}

/**
 * Lingkup alat: Semua data / Rentang tanggal (dari saringan panel). Rentang
 * tidak bisa dipilih sebelum saringan tanggal diisi; dikunci selama berjalan.
 */
export function ScopeToggle({
  value,
  onChange,
  rangeLabel,
  locked,
  label,
  rangeHint,
}: {
  value: ToolScope;
  onChange: (v: ToolScope) => void;
  /** "" → belum ada rentang di saringan. */
  rangeLabel: string;
  locked: boolean;
  label: string;
  /** Teks tooltip saat rentang tersedia, mis. "No. Pendaftaran pada …". */
  rangeHint?: (range: string) => string;
}) {
  const hasRange = rangeLabel !== "";
  return (
    <ToggleGroup
      type="single"
      variant="segmented"
      size="sm"
      value={value}
      onValueChange={(v) => {
        if (!v || locked || (v === "rentang" && !hasRange)) return;
        onChange(v as ToolScope);
      }}
      aria-label={label}
    >
      <ToggleGroupItem value="semua" aria-disabled={locked || undefined} className="px-2.5">
        Semua
      </ToggleGroupItem>
      <ToggleGroupItem
        value="rentang"
        aria-disabled={locked || !hasRange || undefined}
        title={
          hasRange
            ? (rangeHint?.(rangeLabel) ?? `No. Pendaftaran pada ${rangeLabel}`)
            : "Pilih rentang tanggal di saringan dulu"
        }
        className="gap-1.5 px-2.5 aria-disabled:opacity-60"
      >
        <CalendarRangeIcon aria-hidden data-icon="inline-start" />
        {hasRange ? rangeLabel : "Rentang tanggal"}
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
