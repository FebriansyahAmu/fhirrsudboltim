"use client";

import { PillIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import MedicationForm from "./MedicationForm";
import { MEDICATION_EXTENSION } from "./medication-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Daftarkan obat",
    desc: "Isi obat KFA, bentuk sediaan, tipe, dan bahannya — atau muat dari SIMGOS.",
  },
  GET: {
    title: "Ambil Medication",
    desc: "Ambil satu obat berdasarkan ID Satu Sehat.",
  },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi obat yang sudah ada (butuh ID). Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: {
    title: "Perbarui sebagian",
    desc: "Ubah bagian tertentu dengan JSON Patch, mis. menonaktifkan obat (butuh ID).",
  },
};

// Satu tabel SIMGOS (`medication`) berisi obat resep (jenis 1) & penyerahan (jenis 2).
const KINDS: readonly SyncKind[] = [
  {
    module: "medication",
    label: "Obat",
    short: "Obat",
    icon: PillIcon,
    description:
      "Definisi obat (KFA) yang dibangun SIMGOS dari resep & penyerahan farmasi. Kode KFA wajib — obat yang belum dipetakan ditandai “Kosong” dan pasti ditolak. Setelah terkirim, SIMGOS membuat MedicationRequest (resep) atau MedicationDispense (penyerahan).",
    extension: MEDICATION_EXTENSION,
  },
];

export function MedicationView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="Medication"
      icon={PillIcon}
      description="Definisi obat (Kamus Farmasi & Alkes) — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={MedicationForm}
    />
  );
}
