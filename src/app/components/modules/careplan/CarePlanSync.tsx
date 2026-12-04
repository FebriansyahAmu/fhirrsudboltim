"use client";

import { useState } from "react";
import { CalendarCheckIcon, CalendarClockIcon } from "lucide-react";
import { SyncPanel, type SyncPanelProps } from "@/app/components/sync/SyncPanel";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

// Satu resource CarePlan, dua sumber tabel SIMGOS. Keduanya dikirim dalam
// konteks kunjungan → baris "Menunggu Encounter" bila kunjungan belum terkirim.
const KINDS = [
  {
    module: "careplan",
    label: "Rencana Perawatan",
    short: "Perawatan",
    icon: CalendarCheckIcon,
    description: "Rencana perawatan berkelanjutan dari resume pulang pasien.",
  },
  {
    module: "careplan-jadwal",
    label: "Rencana Kontrol",
    short: "Kontrol",
    icon: CalendarClockIcon,
    description: "Jadwal kontrol ulang pasien setelah kunjungan.",
  },
] as const;

type KindModule = (typeof KINDS)[number]["module"];

interface CarePlanSyncProps {
  onUsePayload?: SyncPanelProps["onUsePayload"];
  onSummary?: SyncPanelProps["onSummary"];
}

export function CarePlanSync({ onUsePayload, onSummary }: CarePlanSyncProps) {
  const [kind, setKind] = useState<KindModule>(KINDS[0].module);
  const [busy, setBusy] = useState(false);
  const active = KINDS.find((k) => k.module === kind) ?? KINDS[0];

  return (
    <SyncPanel
      // Remount per jenis → saringan, halaman & proses kirim mulai bersih.
      key={kind}
      module={kind}
      resourceType="CarePlan"
      title={`CarePlan · ${active.label}`}
      description={active.description}
      onUsePayload={onUsePayload}
      onSummary={onSummary}
      onBusyChange={setBusy}
      headerExtra={
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={kind}
          onValueChange={(v) => v && !busy && setKind(v as KindModule)}
          aria-label="Jenis CarePlan"
        >
          {KINDS.map((k) => {
            const Icon = k.icon;
            return (
              <ToggleGroupItem
                key={k.module}
                value={k.module}
                aria-disabled={(busy && k.module !== kind) || undefined}
                title={busy && k.module !== kind ? "Dikunci selama pengiriman" : k.description}
                className="gap-1.5 px-2.5 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground aria-disabled:opacity-50 forced-colors:data-[state=on]:underline"
              >
                <Icon aria-hidden data-icon="inline-start" />
                <span className="@max-sm/sync:hidden">{k.label}</span>
                <span className="@sm/sync:hidden">{k.short}</span>
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
      }
    />
  );
}
