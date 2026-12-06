"use client";

import { CalendarCheckIcon, CalendarClockIcon, ClipboardListIcon } from "lucide-react";
import CarePlanForm from "@/app/components/modules/careplan/CarePlanForm";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: { title: "Buat CarePlan", desc: "Kirim resource CarePlan baru ke Satu Sehat." },
  GET: { title: "Ambil CarePlan", desc: "Ambil satu CarePlan berdasarkan ID, atau cari dengan status & pasien." },
  PUT: { title: "Perbarui penuh", desc: "Timpa seluruh isi CarePlan yang sudah ada (butuh ID)." },
  PATCH: { title: "Perbarui sebagian", desc: "Ubah sebagian field CarePlan yang sudah ada (butuh ID)." },
};

// Satu resource CarePlan, dua sumber tabel SIMGOS. Keduanya dikirim dalam
// konteks kunjungan → baris "Menunggu Encounter" bila kunjungan belum terkirim.
const KINDS: readonly SyncKind[] = [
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
];

export function CarePlanView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="CarePlan"
      icon={ClipboardListIcon}
      description="Rencana perawatan & jadwal kontrol pasien — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={CarePlanForm}
    />
  );
}
