import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatNumber, formatPercent } from "@/app/components/dashboard/format";

export type BarTone = "primary" | "success" | "danger" | "warning" | "muted";

/** Batang + trek warna sama yang lebih terang (meter), sesuai spesifikasi dataviz. */
const TONE: Record<BarTone, { bar: string; track: string }> = {
  primary: { bar: "bg-primary", track: "bg-primary/12" },
  success: { bar: "bg-success", track: "bg-success/12" },
  danger: { bar: "bg-destructive", track: "bg-destructive/12" },
  warning: { bar: "bg-warning", track: "bg-warning/15" },
  muted: { bar: "bg-muted-foreground/60", track: "bg-muted" },
};

export interface BarListItem {
  key: string;
  label: ReactNode;
  value: number;
  tone?: BarTone;
  /** Isi tambahan di kanan label (badge, dsb.). */
  extra?: ReactNode;
}

interface BarListProps {
  items: BarListItem[];
  /** Penyebut porsi (default: jumlah semua nilai). */
  total?: number;
  /** Skala panjang batang: terhadap nilai terbesar (peringkat) atau total (porsi). */
  scale?: "max" | "total";
  /** Label untuk pembaca layar, mis. "kiriman". */
  unit: string;
  className?: string;
}

/**
 * Daftar batang horizontal: nama, angka + porsi, batang di bawahnya.
 * Angka selalu tercetak (bukan hanya di tooltip), batang hanya penguat visual.
 */
export function BarList({ items, total, scale = "max", unit, className }: BarListProps) {
  const sum = total ?? items.reduce((s, i) => s + i.value, 0);
  const max = Math.max(1, ...items.map((i) => i.value));
  const denom = scale === "max" ? max : Math.max(1, sum);

  return (
    <ul role="list" className={cn("space-y-2.5", className)}>
      {items.map((item) => {
        const tone = TONE[item.tone ?? "primary"];
        const share = sum > 0 ? item.value / sum : 0;
        const width = item.value > 0 ? Math.max(2, (item.value / denom) * 100) : 0;
        return (
          <li key={item.key} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">{item.label}{item.extra}</span>
              <span className="shrink-0 text-right tabular-nums">
                <span className="font-medium">{formatNumber(item.value)}</span>
                <span className="sr-only"> {unit}</span>
                <span className="ml-1.5 text-xs text-muted-foreground">{formatPercent(share)}</span>
              </span>
            </div>
            <div aria-hidden className={cn("h-1.5 overflow-hidden rounded-full", tone.track)}>
              <div className={cn("h-full rounded-full", tone.bar)} style={{ width: `${width}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
