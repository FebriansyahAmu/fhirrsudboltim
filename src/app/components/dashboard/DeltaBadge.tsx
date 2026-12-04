import { MinusIcon, TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const pct = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

interface DeltaBadgeProps {
  current: number | null;
  previous: number | null;
  /**
   * "relative": perubahan persen (jumlah, durasi).
   * "points": selisih poin persen (untuk rasio 0–1, mis. tingkat berhasil).
   */
  mode?: "relative" | "points";
  /** Arah yang baik. "none" = netral (mis. volume kiriman). */
  good?: "up" | "down" | "none";
  /** Pembanding untuk pembaca layar, mis. "7 hari sebelumnya". */
  compare: string;
}

/**
 * Badge perubahan vs periode sebelumnya: ikon arah + angka (+ teks sr-only).
 * Warna hanya muncul bila perubahan bermakna baik/buruk; volume tetap netral.
 */
export function DeltaBadge({
  current,
  previous,
  mode = "relative",
  good = "none",
  compare,
}: DeltaBadgeProps) {
  if (current === null || previous === null) return null;
  if (mode === "relative" && previous === 0) {
    if (current === 0) return null;
    return (
      <Badge variant="outline" className="text-muted-foreground">
        Baru
        <span className="sr-only">, belum ada data pada {compare}</span>
      </Badge>
    );
  }

  const delta =
    mode === "points" ? (current - previous) * 100 : ((current - previous) / previous) * 100;
  const flat = Math.abs(delta) < 0.5;
  const up = delta > 0;
  const Icon = flat ? MinusIcon : up ? TrendingUpIcon : TrendingDownIcon;
  const tone = flat || good === "none" ? "neutral" : (up === (good === "up") ? "good" : "bad");
  const text = `${flat ? "" : up ? "+" : "−"}${pct.format(Math.abs(delta))}${mode === "points" ? " poin" : "%"}`;

  return (
    <Badge
      variant="outline"
      data-tone={tone}
      className={cn(
        "tabular-nums",
        tone === "neutral" && "bg-muted/60 text-muted-foreground",
        tone === "good" && "border-current/20 bg-success-muted text-success",
        tone === "bad" && "border-current/20 bg-danger-muted text-destructive",
      )}
    >
      <Icon aria-hidden data-icon="inline-start" />
      <span className="sr-only">{flat ? "Stabil" : up ? "Naik" : "Turun"} </span>
      {text}
      <span className="sr-only"> dibanding {compare}</span>
    </Badge>
  );
}
