import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import type { ModuleInfo } from "@/app/lib/types/api";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface ModuleCardProps {
  module: ModuleInfo;
  /** Level heading nama modul, mengikuti struktur seksi di atasnya. */
  headingLevel?: "h3" | "h4";
}

export function isModuleAvailable(m: ModuleInfo): boolean {
  return m.hasPage !== false && m.badge !== "Soon";
}

/**
 * Kartu satu modul. Seluruh kartu bisa diklik lewat pola stretched link:
 * hanya nama modul yang menjadi link (nama aksesibel tetap pendek), lalu
 * ::after-nya menutupi kartu. Fokus & hover digambar di kartu.
 */
export function ModuleCard({ module: m, headingLevel = "h3" }: ModuleCardProps) {
  const Heading = headingLevel;
  const Icon = m.icon;
  const available = isModuleAvailable(m);

  return (
    <article
      className={cn(
        "group/module relative flex h-full items-start gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-[background-color,box-shadow] duration-150 forced-colors:border",
        available
          ? "hover:bg-accent/50 hover:ring-primary/30 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/80"
          : "bg-muted/40",
      )}
    >
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset",
          available
            ? "bg-accent text-accent-foreground ring-primary/15"
            : "bg-muted text-muted-foreground ring-foreground/10",
        )}
      >
        <Icon aria-hidden className="size-4.5" />
      </span>

      <div className="min-w-0 flex-1">
        <header className="flex min-w-0 items-center gap-2">
          <Heading className="min-w-0 truncate text-sm/5 font-medium">
            {available ? (
              <Link
                href={m.path}
                className="outline-hidden after:absolute after:inset-0 after:rounded-xl"
              >
                {m.name}
              </Link>
            ) : (
              <span className="text-muted-foreground">{m.name}</span>
            )}
          </Heading>
          {m.badge === "Beta" && (
            <Badge variant="outline" className="border-current/20 bg-warning-muted text-warning">
              Beta
            </Badge>
          )}
          {!available && (
            <Badge variant="outline" className="text-muted-foreground">
              Segera
            </Badge>
          )}
        </header>
        <p className="mt-0.5 line-clamp-2 text-xs/5 text-pretty text-muted-foreground">
          {m.desc}
        </p>
        {m.methods.length > 0 && (
          <p className="mt-2 font-mono text-[11px] text-muted-foreground">
            <span className="sr-only">Metode: </span>
            {m.methods.join(" · ")}
          </p>
        )}
      </div>

      {available && (
        <ArrowRightIcon
          aria-hidden
          className="size-4 shrink-0 self-center text-muted-foreground transition-[translate,color] duration-150 group-hover/module:translate-x-0.5 group-hover/module:text-primary motion-reduce:transition-none"
        />
      )}
    </article>
  );
}
