"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { LucideIcon } from "lucide-react";
import { SCROLL_ROW } from "@/app/components/common/scroll-row";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { SyncExtension } from "./extension";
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
  /** Alat & saringan khusus sumber ini (mis. Observation Umum/TTV). */
  extension?: SyncExtension;
}

interface SyncKindPanelProps {
  resourceType: string;
  kinds: readonly SyncKind[];
  onUsePayload?: SyncPanelProps["onUsePayload"];
  onSummary?: SyncPanelProps["onSummary"];
  reloadSignal?: number;
}

/** Pergantian jenis terakhir — dibaca pemilih yang baru dipasang (panel di-remount). */
interface SwitchState {
  pending: boolean;
  /** Fokus ada di pemilih saat berganti → kembalikan ke jenis terpilih. */
  refocus: boolean;
}

/**
 * Panel sinkron untuk resource dengan satu atau beberapa sumber SIMGOS.
 * Lebih dari satu sumber → pemilih jenis bersegmen di kepala kartu; pemilih
 * dikunci selama proses kirim berjalan.
 */
export function SyncKindPanel({ resourceType, kinds, onUsePayload, onSummary, reloadSignal }: SyncKindPanelProps) {
  const [kind, setKind] = useState(kinds[0].module);
  const [busy, setBusy] = useState(false);
  const switchRef = useRef<SwitchState>({ pending: false, refocus: false });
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
      extension={active.extension}
      reloadSignal={reloadSignal}
      headerExtra={
        kinds.length > 1 ? (
          <KindPicker
            label={`Jenis ${resourceType}`}
            kinds={kinds}
            value={active.module}
            busy={busy}
            switchRef={switchRef}
            onSelect={(module, fromFocus) => {
              switchRef.current = { pending: true, refocus: fromFocus };
              setKind(module);
            }}
          />
        ) : undefined
      }
    />
  );
}

interface KindPickerProps {
  label: string;
  kinds: readonly SyncKind[];
  value: string;
  busy: boolean;
  switchRef: RefObject<SwitchState>;
  onSelect: (module: string, fromFocus: boolean) => void;
}

/**
 * Pemilih jenis satu baris (tidak membungkus). Banyak jenis → label pendek di
 * panel < 48rem; bila tetap tidak muat, baris digulir mendatar dengan tepi
 * memudar dan jenis terpilih digulir ke tampilan.
 */
function KindPicker({ label, kinds, value, busy, switchRef, onSelect }: KindPickerProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const many = kinds.length > 3;

  // Dipasang ulang tiap ganti jenis (bagian dari panel yang di-remount).
  useEffect(() => {
    const state = switchRef.current;
    if (!state.pending) return;
    switchRef.current = { pending: false, refocus: false };
    const item = scrollerRef.current?.querySelector<HTMLElement>('[data-state="on"]');
    if (!item) return;
    // container: "nearest" → hanya baris ini yang bergulir, bukan halaman.
    item.scrollIntoView({ block: "nearest", inline: "nearest", container: "nearest" } as ScrollIntoViewOptions);
    // Tombol lama hilang bersama panel → tanpa ini fokus jatuh ke <body>.
    if (state.refocus) item.focus({ preventScroll: true });
  }, [switchRef]);

  return (
    <div ref={scrollerRef} className={cn(SCROLL_ROW, "-mx-1 px-1 py-0.5")}>
      <ToggleGroup
        type="single"
        variant="segmented"
        size="sm"
        value={value}
        onValueChange={(v) => {
          if (!v || busy || v === value) return;
          onSelect(v, scrollerRef.current?.contains(document.activeElement) ?? false);
        }}
        aria-label={label}
        className="w-max"
      >
        {kinds.map((k) => {
          const Icon = k.icon;
          const locked = busy && k.module !== value;
          return (
            <ToggleGroupItem
              key={k.module}
              value={k.module}
              aria-disabled={locked || undefined}
              title={locked ? "Dikunci selama pengiriman" : k.description}
              className="shrink-0 gap-1.5 px-2.5 aria-disabled:opacity-50"
            >
              <Icon aria-hidden data-icon="inline-start" />
              <span className={cn(many ? "@max-3xl/sync:hidden" : "@max-sm/sync:hidden")}>{k.label}</span>
              <span className={cn(many ? "@3xl/sync:hidden" : "@sm/sync:hidden")}>{k.short}</span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </div>
  );
}
