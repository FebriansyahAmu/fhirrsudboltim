"use client";

import { useState } from "react";
import { FlaskConicalIcon, LayersIcon, ShieldCheckIcon, ThermometerIcon, WrenchIcon } from "lucide-react";
import { toast } from "sonner";
import type { SyncExtension, SyncRowActionProps } from "@/app/components/sync/extension";
import type { SyncRow } from "@/app/lib/ihs/sync-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ObservationTools } from "./ObservationTools";

/** Baris Observation LAB: key `<refId>_<jenis>` dengan jenis 6. */
const isLabRow = (row: SyncRow) => row.key.split("_")[1] === "6";

/**
 * "Perbaiki LOINC" per baris LAB belum terkirim: rakit ulang kode + nilai +
 * interpretasi dari peta LOINC lalu tulis-balik ke SIMGOS (endpoint lama).
 */
function LabRebuildAction({ module, row, locked, reload }: SyncRowActionProps) {
  const [working, setWorking] = useState(false);
  if (row.sent || !isLabRow(row)) return null;
  const off = locked || working;

  const run = async () => {
    if (off) return;
    setWorking(true);
    try {
      const res = await fetch(`/api/ihs/${encodeURIComponent(module)}/${encodeURIComponent(row.key)}/rebuild`, {
        method: "POST",
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => ({}))) as {
        codeDisplay?: string;
        valueDisplay?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json?.error ?? "Gagal merakit ulang");
      toast.success(`LOINC ${row.key} diperbaiki`, {
        description: [json.codeDisplay, json.valueDisplay].filter(Boolean).join(" · ") || undefined,
      });
      await reload();
    } catch (e) {
      toast.error(`Gagal memperbaiki ${row.key}`, { description: e instanceof Error ? e.message : undefined });
    } finally {
      setWorking(false);
    }
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="xs"
          aria-disabled={off || undefined}
          aria-label={`Perbaiki LOINC ${row.key}`}
          onClick={run}
          className={cn("text-primary", off && "cursor-not-allowed opacity-60")}
        >
          {working ? <Spinner data-icon="inline-start" /> : <WrenchIcon aria-hidden data-icon="inline-start" />}
          <span className="@max-5xl/sync:sr-only">{working ? "Memperbaiki…" : "Perbaiki LOINC"}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-pretty">
        {locked ? "Dikunci selama proses berjalan" : "Perbaiki kode & nilai LOINC lalu tulis ke SIMGOS agar bisa dikirim"}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Perluasan panel Observation · Umum/TTV: sub-saringan Hasil Lab / TTV,
 * sakelar performer default, perbaikan LOINC per baris, dan alat perbaikan data.
 */
export const OBSERVATION_GENERAL_EXTENSION: SyncExtension = {
  jenis: {
    label: "Jenis",
    options: [
      { value: "", label: "Semua", hint: "Semua jenis observasi umum", icon: LayersIcon },
      {
        value: "lab",
        label: "Hasil Lab",
        hint: "Hasil laboratorium (jenis 6)",
        icon: FlaskConicalIcon,
        rowFilter: {
          label: "Belum diperbaiki",
          hint: "Sembunyikan baris yang kode LOINC-nya sudah diperbaiki (PUT ulang sukses) di halaman ini",
          test: (row) => !row.reputDone,
        },
      },
      { value: "ttv", label: "TTV", hint: "Tanda vital: nadi, napas, tekanan darah, suhu", icon: ThermometerIcon },
    ],
  },
  payloadSwitch: {
    param: "performerDefault",
    label: "Performer default",
    hint: "Untuk hasil lab tanpa petugas: sisipkan Organization RS, dr. Iswanto Korompot, Sp.PK, dan analis yang mengerjakan tindakan. Hanya data 2026+; berlaku untuk Payload, Kirim antrian, dan Auto kirim. Tidak menulis ke SIMGOS.",
    icon: ShieldCheckIcon,
  },
  tools: {
    title: "Alat perbaikan data",
    description: "Tulis-balik SIMGOS & PUT ulang — dikonfirmasi dulu",
    count: 4,
    Component: ObservationTools,
  },
  RowAction: LabRebuildAction,
  sentBadge: (row) =>
    row.reputDone ? (
      <Badge variant="secondary" className="bg-accent text-accent-foreground" title="Kode LOINC sudah diperbaiki (PUT ulang sukses)">
        <WrenchIcon aria-hidden data-icon="inline-start" />
        LOINC diperbaiki
      </Badge>
    ) : null,
};
