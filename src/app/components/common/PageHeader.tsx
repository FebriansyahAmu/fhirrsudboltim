import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  icon?: LucideIcon;
  description?: ReactNode;
  /** Badge kecil di samping judul, mis. endpoint "POST /Encounter". */
  badge?: ReactNode;
  /** Aksi halaman (tombol kecil) — rata kanan di ≥ sm, turun ke bawah di mobile. */
  actions?: ReactNode;
  className?: string;
}

/** Kepala halaman: ikon aksen, judul (20/28 semibold), deskripsi, aksi. */
export function PageHeader({
  title,
  icon: Icon,
  description,
  badge,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground ring-1 ring-primary/15 ring-inset">
            <Icon aria-hidden className="size-5" />
          </span>
        )}
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-xl/7 font-semibold tracking-tight text-balance">
              {title}
            </h1>
            {badge}
          </div>
          {description && (
            <p className="text-sm text-pretty text-muted-foreground">{description}</p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}
