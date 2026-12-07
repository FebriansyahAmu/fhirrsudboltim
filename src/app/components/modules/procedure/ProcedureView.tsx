"use client";

import { ActivityIcon, StethoscopeIcon, SyringeIcon } from "lucide-react";
import ProcedureForm from "@/app/components/modules/procedure/ProcedureForm";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Catat Procedure",
    desc: "Kirim tindakan pasien (terkait kunjungan) ke Satu Sehat — pakai templat ICD-9-CM, atau muat dari SIMGOS.",
  },
  GET: { title: "Ambil Procedure", desc: "Ambil satu tindakan berdasarkan ID, atau cari dengan pasien / kunjungan." },
  PUT: { title: "Perbarui penuh", desc: "Timpa seluruh isi Procedure yang sudah ada (butuh ID)." },
  PATCH: { title: "Perbarui sebagian", desc: "Ubah bagian tertentu dengan JSON Patch, mis. status atau catatan (butuh ID)." },
};

// Satu resource Procedure, dua tabel SIMGOS. Keduanya dikirim dalam konteks
// kunjungan → baris "Menunggu Encounter" bila kunjungan belum terkirim.
const KINDS: readonly SyncKind[] = [
  {
    module: "procedure",
    label: "Tindakan",
    short: "Tindakan",
    icon: ActivityIcon,
    description: "Tindakan layanan berkode ICD-9-CM (tabel procedure) — tanggal diambil dari No. Pendaftaran.",
  },
  {
    module: "procedure-tindakan-medis",
    label: "Tindakan Medis",
    short: "Medis",
    icon: StethoscopeIcon,
    description: "Tindakan medis dari tabel khusus SIMGOS (procedure_tindakan_medis).",
  },
];

export function ProcedureView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="Procedure"
      icon={SyringeIcon}
      description="Tindakan medis pasien — dua sumber SIMGOS — sinkron ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={ProcedureForm}
    />
  );
}
