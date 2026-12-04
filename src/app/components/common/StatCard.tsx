import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type StatTone =
  | "neutral"
  | "primary"
  | "success"
  | "warning"
  | "waiting"
  | "danger"
  | "info"
  | "running";

/** Warna ikon per nada — angka & label tetap netral agar proporsi warna seimbang. */
const TONE_ICON: Record<StatTone, string> = {
  neutral: "bg-muted text-muted-foreground",
  primary: "bg-accent text-accent-foreground",
  success: "bg-success-muted text-success",
  warning: "bg-warning-muted text-warning",
  waiting: "bg-waiting-muted text-waiting",
  danger: "bg-danger-muted text-destructive",
  info: "bg-info-muted text-info",
  running: "bg-running-muted text-running",
};

interface StatCardProps {
  label: string;
  value: number | string;
  icon?: LucideIcon;
  tone?: StatTone;
  /** Keterangan kecil di bawah angka, mis. "dari 14.461 baris". */
  hint?: ReactNode;
  /** Tandai kartu sebagai pilihan aktif (mis. filter yang sedang dipakai). */
  active?: boolean;
  className?: string;
}

/** Kartu angka ringkasan: label, nilai besar (tabular), ikon bernada, keterangan. */
export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "neutral",
  hint,
  active = false,
  className,
}: StatCardProps) {
  const shown = typeof value === "number" ? value.toLocaleString("id-ID") : value;
  return (
    <Card
      size="sm"
      data-active={active || undefined}
      className={cn(
        "gap-2 px-4 transition-colors data-active:bg-accent/60 data-active:ring-primary/40",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-muted-foreground">{label}</span>
        {Icon && (
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-md",
              TONE_ICON[tone],
            )}
          >
            <Icon aria-hidden className="size-4" />
          </span>
        )}
      </div>
      <div className="font-heading text-2xl/8 font-semibold tracking-tight tabular-nums">
        {shown}
      </div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </Card>
  );
}
