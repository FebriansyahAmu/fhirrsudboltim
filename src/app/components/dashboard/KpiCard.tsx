import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Tone = "primary" | "success" | "danger" | "info" | "neutral";

const TONE_ICON: Record<Tone, string> = {
  primary: "bg-accent text-accent-foreground",
  success: "bg-success-muted text-success",
  danger: "bg-danger-muted text-destructive",
  info: "bg-info-muted text-info",
  neutral: "bg-muted text-muted-foreground",
};

interface KpiCardProps {
  label: string;
  value: string;
  icon: LucideIcon;
  tone?: Tone;
  /** Badge di samping angka, mis. DeltaBadge. */
  badge?: ReactNode;
  /** Visual ringkas di bawah angka: sparkline atau bar proporsi. */
  visual?: ReactNode;
  hint?: ReactNode;
  className?: string;
}

/** Kartu KPI: label + ikon bernada, angka besar + badge delta, visual mini, keterangan. */
export function KpiCard({
  label,
  value,
  icon: Icon,
  tone = "neutral",
  badge,
  visual,
  hint,
  className,
}: KpiCardProps) {
  return (
    <Card size="sm" className={cn("gap-2.5 px-4", className)}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
        <span
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-md",
            TONE_ICON[tone],
          )}
        >
          <Icon aria-hidden className="size-4" />
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {/* Angka besar berdiri sendiri: digit proporsional (tabular hanya untuk kolom). */}
        <span className="font-heading text-2xl/8 font-semibold tracking-tight">
          {value}
        </span>
        {badge}
      </div>
      {visual}
      {hint && <p className="text-xs text-pretty text-muted-foreground">{hint}</p>}
    </Card>
  );
}
