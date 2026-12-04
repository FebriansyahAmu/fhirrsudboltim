import type { ModuleInfo } from "@/app/lib/types/api";
import { cn } from "@/lib/utils";
import { ModuleCard, isModuleAvailable } from "./ModuleCard";

interface ModuleSectionProps {
  id: string;
  title: string;
  description: string;
  modules: ModuleInfo[];
  /** Level heading judul seksi; kartu memakai level berikutnya. */
  headingLevel?: "h2" | "h3";
  /** Satuan hitungan, mis. "modul" atau "alat". */
  unit?: string;
  className?: string;
}

/** Kepala seksi (judul, penjelasan, hitungan) + grid kartu modul. */
export function ModuleSection({
  id,
  title,
  description,
  modules,
  headingLevel = "h3",
  unit = "modul",
  className,
}: ModuleSectionProps) {
  const Heading = headingLevel;
  // Modul yang belum tersedia selalu di akhir grid.
  const sorted = [...modules].sort(
    (a, b) => Number(!isModuleAvailable(a)) - Number(!isModuleAvailable(b)),
  );

  return (
    <section aria-labelledby={id} className={cn("space-y-3", className)}>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0 space-y-0.5">
          <Heading
            id={id}
            className={cn(
              "font-heading font-semibold tracking-tight",
              headingLevel === "h2" ? "text-base" : "text-sm",
            )}
          >
            {title}
          </Heading>
          <p className="text-xs text-pretty text-muted-foreground">{description}</p>
        </div>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {modules.length} {unit}
        </span>
      </div>
      <ul
        role="list"
        className="grid gap-3 @xl/dash:grid-cols-2 @4xl/dash:grid-cols-3 @7xl/dash:grid-cols-4"
      >
        {sorted.map((m) => (
          <li key={m.name}>
            <ModuleCard module={m} headingLevel={headingLevel === "h2" ? "h3" : "h4"} />
          </li>
        ))}
      </ul>
    </section>
  );
}
