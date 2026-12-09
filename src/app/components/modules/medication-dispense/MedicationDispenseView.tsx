"use client";

import { PackageCheckIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import MedicationDispenseForm from "./MedicationDispenseForm";
import { MEDICATION_DISPENSE_EXTENSION } from "./medication-dispense-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Catat penyerahan",
    desc: "Isi obat, pasien, resep, apoteker, jumlah, dan aturan pakai — atau muat dari SIMGOS.",
  },
  GET: {
    title: "Ambil MedicationDispense",
    desc: "Ambil satu penyerahan berdasarkan ID, atau cari milik pasien / satu resep.",
  },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi penyerahan yang sudah ada (butuh ID). Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: {
    title: "Perbarui sebagian",
    desc: "Ubah bagian tertentu dengan JSON Patch, mis. menandai penyerahan salah input (butuh ID).",
  },
};

// Satu tabel SIMGOS (`medication_dispanse`), dibuat trigger dari obat penyerahan terkirim.
const KINDS: readonly SyncKind[] = [
  {
    module: "medication-dispense",
    label: "Penyerahan",
    short: "Penyerahan",
    icon: PackageCheckIcon,
    description:
      "Penyerahan obat yang dibuat SIMGOS setelah obat penyerahannya (Medication) terkirim. Butuh Medication, Encounter, dan resep (MedicationRequest) terkirim; satuan & apoteker wajib — sel kosong ditandai “Kosong”. Setelah terkirim, riwayat pemakaian (MedicationStatement) ikut dibuat.",
    extension: MEDICATION_DISPENSE_EXTENSION,
  },
];

export function MedicationDispenseView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="MedicationDispense"
      icon={PackageCheckIcon}
      description="Penyerahan obat — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={MedicationDispenseForm}
    />
  );
}
