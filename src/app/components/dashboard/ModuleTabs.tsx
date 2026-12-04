"use client";

import {
  FHIR_MODULES,
  MODULE_GROUPS,
  MODULE_GROUP_DESC,
  MODULE_GROUP_LABEL,
} from "@/app/lib/constants/modules";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { ModuleCard, isModuleAvailable, type ModuleStats } from "./ModuleCard";

const GROUPS = MODULE_GROUPS.map((group, i) => ({
  id: `grup-${i}`,
  group,
  label: MODULE_GROUP_LABEL[group],
  description: MODULE_GROUP_DESC[group],
  modules: FHIR_MODULES.filter((m) => m.group === group).sort(
    (a, b) => Number(!isModuleAvailable(a)) - Number(!isModuleAvailable(b)),
  ),
}));

interface ModuleTabsProps {
  /** Statistik periode per nama resource. */
  stats: Record<string, ModuleStats>;
}

/**
 * Modul dalam tab per grup (Prasyarat · Klinis · Obat & Diagnosa · Utilitas).
 * Badge di tab: jumlah modul; merah bila ada modul dengan kiriman gagal.
 * Tab bergulir horizontal di layar sempit, tidak membungkus ke baris baru.
 */
export function ModuleTabs({ stats }: ModuleTabsProps) {
  return (
    <section aria-labelledby="modul-fhir" className="space-y-3">
      <div className="space-y-0.5">
        <h2 id="modul-fhir" className="font-heading text-base font-semibold tracking-tight">
          Modul
        </h2>
        <p className="text-xs text-pretty text-muted-foreground">
          Buka modul untuk mengirim atau memantau data. Angka mengikuti periode terpilih.
        </p>
      </div>

      <Tabs defaultValue={GROUPS[1]?.id ?? GROUPS[0].id} className="gap-3">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <TabsList aria-label="Grup modul" className="w-max">
            {GROUPS.map((g) => {
              const failing = g.modules.filter((m) => (stats[m.name]?.error ?? 0) > 0).length;
              return (
                <TabsTrigger key={g.id} value={g.id} className="flex-none">
                  {g.label}
                  <Badge
                    variant="secondary"
                    className={cn(
                      "h-4 px-1.5 tabular-nums",
                      failing > 0 && "bg-danger-muted text-destructive",
                    )}
                  >
                    {g.modules.length}
                    {failing > 0 && <span className="sr-only">, {failing} dengan kiriman gagal</span>}
                  </Badge>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>

        {GROUPS.map((g) => (
          <TabsContent key={g.id} value={g.id} className="space-y-3">
            <p className="text-xs text-muted-foreground">{g.description}</p>
            <ul
              role="list"
              className="grid gap-3 @xl/dash:grid-cols-2 @4xl/dash:grid-cols-3 @7xl/dash:grid-cols-4"
            >
              {g.modules.map((m) => (
                <li key={m.name}>
                  <ModuleCard
                    module={m}
                    stats={g.group === "Utilitas" ? undefined : (stats[m.name] ?? { total: 0, error: 0 })}
                  />
                </li>
              ))}
            </ul>
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
