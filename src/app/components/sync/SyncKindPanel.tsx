"use client";

import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SyncPanel, type SyncPanelProps } from "./SyncPanel";

/** Satu sumber tabel SIMGOS untuk sebuah resource (mis. Anamnesis / Diagnosa). */
export interface SyncKind {
  /** Nama modul di registry (`/api/ihs/[module]`). */
  module: string;
  label: string;
  /** Label pendek untuk panel sempit. */
  short: string;
  icon: LucideIcon;
  description: string;
}

interface SyncKindPanelProps {
  resourceType: string;
  kinds: readonly SyncKind[];
  onUsePayload?: SyncPanelProps["onUsePayload"];
  onSummary?: SyncPanelProps["onSummary"];
}

/**
 * Panel sinkron untuk resource dengan satu atau beberapa sumber SIMGOS.
 * Lebih dari satu sumber → pemilih jenis bersegmen di kepala kartu; pemilih
 * dikunci selama proses kirim berjalan.
 */
export function SyncKindPanel({ resourceType, kinds, onUsePayload, onSummary }: SyncKindPanelProps) {
  const [kind, setKind] = useState(kinds[0].module);
  const [busy, setBusy] = useState(false);
  const active = kinds.find((k) => k.module === kind) ?? kinds[0];

  return (
    <SyncPanel
      // Remount per jenis → saringan, halaman & proses kirim mulai bersih.
      key={active.module}
      module={active.module}
      resourceType={resourceType}
      title={kinds.length > 1 ? `${resourceType} · ${active.label}` : resourceType}
      description={active.description}
      onUsePayload={onUsePayload}
      onSummary={onSummary}
      onBusyChange={setBusy}
      headerExtra={
        kinds.length > 1 ? (
          <ToggleGroup
            type="single"
            variant="segmented"
            size="sm"
            value={active.module}
            onValueChange={(v) => v && !busy && setKind(v)}
            aria-label={`Jenis ${resourceType}`}
          >
            {kinds.map((k) => {
              const Icon = k.icon;
              const locked = busy && k.module !== active.module;
              return (
                <ToggleGroupItem
                  key={k.module}
                  value={k.module}
                  aria-disabled={locked || undefined}
                  title={locked ? "Dikunci selama pengiriman" : k.description}
                  className="gap-1.5 px-2.5 aria-disabled:opacity-50"
                >
                  <Icon aria-hidden data-icon="inline-start" />
                  <span className="@max-sm/sync:hidden">{k.label}</span>
                  <span className="@sm/sync:hidden">{k.short}</span>
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        ) : undefined
      }
    />
  );
}
