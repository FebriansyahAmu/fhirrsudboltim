import Link from "next/link";
import { ArrowRightIcon, type LucideIcon } from "lucide-react";

export interface ChainStage {
  label: string;
  /** Peran tahap, mis. "permintaan" — diganti "halaman ini" untuk tahap aktif. */
  hint: string;
  href: string;
  icon: LucideIcon;
}

/**
 * Rantai tahap antar-resource (mis. ServiceRequest → Specimen → …). Tahap
 * halaman ini disorot (`aria-current`), tahap lain bertaut ke halamannya.
 */
export function StageChain({
  stages,
  current,
  label,
  lead,
  className,
}: {
  stages: readonly ChainStage[];
  current: string;
  /** Nama aksesibel daftar, mis. "Rantai lab". */
  label: string;
  /** Kalimat pengantar di atas rantai. */
  lead: string;
  className?: string;
}) {
  return (
    <div className={className ?? "space-y-1.5 pl-9.5"}>
      <p className="text-xs text-muted-foreground">{lead}</p>
      <ol aria-label={label} className="flex flex-wrap items-center gap-1.5">
        {stages.map((s, i) => {
          const Icon = s.icon;
          const here = s.label === current;
          const body = (
            <>
              <Icon aria-hidden className="size-3.5 shrink-0" />
              <span className="font-medium">{s.label}</span>
              <span className={here ? "text-accent-foreground/70" : "text-muted-foreground"}>
                · {here ? "halaman ini" : s.hint}
              </span>
            </>
          );
          return (
            <li key={s.label} className="flex items-center gap-1.5">
              {here ? (
                <span
                  aria-current="page"
                  className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2 py-1 text-xs text-accent-foreground"
                >
                  {body}
                </span>
              ) : (
                <Link
                  href={s.href}
                  className="inline-flex items-center gap-1.5 rounded-md bg-muted/60 px-2 py-1 text-xs text-foreground underline-offset-2 outline-hidden hover:bg-accent hover:text-accent-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/80 dark:bg-input/30"
                >
                  {body}
                </Link>
              )}
              {i < stages.length - 1 && <ArrowRightIcon aria-hidden className="size-3 text-muted-foreground" />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
