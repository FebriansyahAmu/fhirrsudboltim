"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type CheckTone = "ok" | "warn" | "fail" | "info";

const TONE_ICON_CLASS: Record<CheckTone, string> = {
  ok: "bg-success-muted text-success",
  warn: "bg-warning-muted text-warning",
  fail: "bg-danger-muted text-destructive",
  info: "bg-info-muted text-info",
};

/** Tautan di dalam penjelasan hasil periksa (mis. "Buka Encounter"). */
export const CHECK_LINK_CLASS =
  "rounded-sm font-medium text-foreground underline underline-offset-2 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/80";

const fmt = (n: number) => n.toLocaleString("id-ID");

/**
 * Satu baris hasil alat "Periksa …": ikon bernada + hitungan + penjelasan, dan
 * (opsional) chip kunci contoh yang membuka dialog Payload baris tersebut.
 * Taruh di dalam `<ul>` — makna tidak bergantung warna (hitungan + teks).
 */
export function CheckItem({
  icon: Icon,
  tone,
  count,
  label,
  hint,
  keys,
  total,
  keyLabel,
  maxKeys = 6,
  openPayload,
  children,
  className,
}: {
  icon: LucideIcon;
  tone: CheckTone;
  count: number;
  label: string;
  hint: ReactNode;
  /** Contoh kunci baris (urut terbaru). */
  keys?: readonly (string | number)[];
  /** Jumlah sebenarnya bila `keys` hanya contoh → "+N". */
  total?: number;
  /** Label kunci, mis. "No. resep" — juga dipakai di aria-label chip. */
  keyLabel?: string;
  maxKeys?: number;
  openPayload?: (key: string) => void;
  /** Rincian tambahan di bawah penjelasan (mis. daftar nama obat). */
  children?: ReactNode;
  /** Mis. `@3xl/sync:col-span-2` untuk butir berisi daftar panjang. */
  className?: string;
}) {
  const shown = keys?.slice(0, maxKeys) ?? [];
  const more = (total ?? keys?.length ?? 0) - shown.length;
  return (
    <li className={cn("flex items-start gap-2 text-xs", className)}>
      <span aria-hidden className={cn("mt-px flex size-4 shrink-0 items-center justify-center rounded-full", TONE_ICON_CLASS[tone])}>
        <Icon className="size-2.5" />
      </span>
      <div className="min-w-0 space-y-0.5">
        <p className="font-medium">
          <span className="tabular-nums">{fmt(count)}</span> {label}
        </p>
        <p className="text-pretty text-muted-foreground">{hint}</p>
        {children}
        {shown.length > 0 && openPayload && (
          <p className="flex flex-wrap items-center gap-1 pt-0.5">
            {keyLabel && <span className="text-muted-foreground">{keyLabel}:</span>}
            {shown.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => openPayload(String(k))}
                aria-label={`Lihat payload ${keyLabel ?? "baris"} ${k}`}
                className="max-w-full truncate rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground outline-hidden transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring/80 dark:bg-input/30"
              >
                {k}
              </button>
            ))}
            {more > 0 && <span className="text-muted-foreground">+{fmt(more)}</span>}
          </p>
        )}
      </div>
    </li>
  );
}
