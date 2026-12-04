import type { ComponentProps } from "react";
import {
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  HourglassIcon,
  Loader2Icon,
  SendIcon,
  TriangleAlertIcon,
  UserRoundXIcon,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Status kirim satu baris / entri antrian. */
export type SyncStatus =
  | "sent"
  | "ready"
  | "pending"
  | "waiting"
  | "attempted"
  | "queued"
  | "sending"
  | "failed";

interface StatusMeta {
  label: string;
  icon: LucideIcon;
  /** Pasangan token teks/latar — kontras ≥ 4,8:1 (lihat globals.css). */
  className: string;
  spin?: boolean;
}

export const STATUS_META: Record<SyncStatus, StatusMeta> = {
  sent: {
    label: "Terkirim",
    icon: CircleCheckIcon,
    className: "bg-success-muted text-success",
  },
  ready: {
    label: "Siap kirim",
    icon: SendIcon,
    className: "bg-accent text-accent-foreground",
  },
  pending: {
    label: "Belum dikirim",
    icon: ClockIcon,
    className: "bg-muted text-muted-foreground",
  },
  waiting: {
    label: "Menunggu referensi",
    icon: UserRoundXIcon,
    className: "bg-waiting-muted text-waiting",
  },
  attempted: {
    label: "Dikirim · tanpa ID",
    icon: TriangleAlertIcon,
    className: "bg-warning-muted text-warning",
  },
  queued: {
    label: "Antre",
    icon: HourglassIcon,
    className: "bg-muted text-muted-foreground",
  },
  sending: {
    label: "Mengirim…",
    icon: Loader2Icon,
    className: "bg-running-muted text-running",
    spin: true,
  },
  failed: {
    label: "Gagal",
    icon: CircleXIcon,
    className: "bg-danger-muted text-destructive",
  },
};

interface StatusBadgeProps
  extends Omit<ComponentProps<typeof Badge>, "variant" | "children" | "asChild"> {
  status: SyncStatus;
  /** Ganti teks bawaan, mis. "Menunggu Patient". */
  label?: string;
}

/**
 * Badge status kirim: selalu ikon + teks + warna (tidak pernah warna saja).
 * Border tipis warna teks menjaga batas tetap terlihat di forced-colors mode.
 */
export function StatusBadge({ status, label, className, ...props }: StatusBadgeProps) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <Badge
      variant="outline"
      data-status={status}
      className={cn("border-current/20", meta.className, className)}
      {...props}
    >
      <Icon
        aria-hidden
        data-icon="inline-start"
        // Reduced motion: diperlambat, bukan dihentikan → proses tetap terlihat aktif.
        className={cn(meta.spin && "animate-spin motion-reduce:[animation-duration:6s]")}
      />
      {label ?? meta.label}
    </Badge>
  );
}
