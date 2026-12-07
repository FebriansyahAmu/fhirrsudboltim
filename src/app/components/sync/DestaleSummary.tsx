import type { ReactNode } from "react";
import { ListRestartIcon } from "lucide-react";
import type { DestaleInfo } from "@/app/lib/ihs/sync-client";
import { cn } from "@/lib/utils";

/**
 * Ringkasan rakit-ulang `section` Composition (de-stale) dari server: bagian
 * yang dipulihkan, yang tetap kosong, dan referensi null yang dibuang.
 */
export function DestaleSummary({
  info,
  className,
  title = "Section dirakit ulang dari data terkini",
  action,
}: {
  info: DestaleInfo;
  className?: string;
  title?: string;
  /** Kontrol di ujung baris judul (mis. pilihan tampilan). */
  action?: ReactNode;
}) {
  const changes = info.changes.length ? info.changes : ["Tidak ada perubahan"];
  return (
    <div className={cn("flex items-start gap-2 rounded-lg bg-info-muted/60 px-2.5 py-2 text-xs", className)}>
      {/* Sejajar dengan baris judul (lebih tinggi bila ada kontrol). */}
      <ListRestartIcon aria-hidden className={cn("mt-px size-3.5 shrink-0 text-info", action && "mt-[0.4375rem]")} />
      <div className="min-w-0 flex-1 space-y-0.5">
        {action ? (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <p className="font-medium text-foreground">{title}</p>
            {action}
          </div>
        ) : (
          <p className="font-medium text-foreground">{title}</p>
        )}
        <ul className="space-y-0.5 text-muted-foreground">
          {changes.map((c) => (
            <li key={c} className="text-pretty break-words">
              {c}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
