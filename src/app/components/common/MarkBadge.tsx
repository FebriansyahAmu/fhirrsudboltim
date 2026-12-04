import type { ComponentProps } from "react";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  EyeIcon,
  StickyNoteIcon,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Tanda warna catatan operator (tabel ihs_row_notes.mark). */
export const MARKS = ["merah", "kuning", "hijau", "biru"] as const;
export type Mark = (typeof MARKS)[number];

export function isMark(v: unknown): v is Mark {
  return typeof v === "string" && (MARKS as readonly string[]).includes(v);
}

interface MarkMeta {
  label: string;
  icon: LucideIcon;
  /** Pasangan token teks/latar badge. */
  className: string;
  /** Sorotan baris bercatatan: isi --tint/--tint-a untuk ROW_BG di SyncTable. */
  row: string;
}

export const MARK_META: Record<Mark, MarkMeta> = {
  merah: {
    label: "Perlu koreksi",
    icon: CircleAlertIcon,
    className: "bg-danger-muted text-destructive",
    row: "[--tint:var(--color-danger-muted)] [--tint-a:70%]",
  },
  kuning: {
    label: "Ditinjau",
    icon: EyeIcon,
    className: "bg-warning-muted text-warning",
    row: "[--tint:var(--color-warning-muted)] [--tint-a:70%]",
  },
  hijau: {
    label: "Selesai",
    icon: CircleCheckIcon,
    className: "bg-success-muted text-success",
    row: "[--tint:var(--color-success-muted)] [--tint-a:70%]",
  },
  biru: {
    label: "Catatan",
    icon: StickyNoteIcon,
    className: "bg-info-muted text-info",
    row: "[--tint:var(--color-info-muted)] [--tint-a:70%]",
  },
};

interface MarkBadgeProps
  extends Omit<ComponentProps<typeof Badge>, "variant" | "children" | "asChild"> {
  mark: Mark;
  /** Ganti teks bawaan (mis. isi catatan singkat). */
  label?: string;
  /** Tampilkan jumlah (chip filter), mis. "Perlu koreksi 191". */
  count?: number;
}

/** Badge tanda catatan: ikon + teks + warna, opsional dengan jumlah. */
export function MarkBadge({ mark, label, count, className, ...props }: MarkBadgeProps) {
  const meta = MARK_META[mark];
  const Icon = meta.icon;
  return (
    <Badge
      variant="outline"
      data-mark={mark}
      className={cn("border-current/20", meta.className, className)}
      {...props}
    >
      <Icon aria-hidden data-icon="inline-start" />
      {label ?? meta.label}
      {count != null && (
        <span className="tabular-nums opacity-80">{count.toLocaleString("id-ID")}</span>
      )}
    </Badge>
  );
}
