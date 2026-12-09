"use client";

import { ReceiptTextIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import MedicationRequestForm from "./MedicationRequestForm";
import { MEDICATION_REQUEST_EXTENSION } from "./medication-request-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Tulis resep",
    desc: "Isi obat, pasien, Encounter, dokter, dan aturan pakai — atau muat dari SIMGOS.",
  },
  GET: {
    title: "Ambil MedicationRequest",
    desc: "Ambil satu resep berdasarkan ID, atau cari milik pasien / kunjungan.",
  },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi resep yang sudah ada (butuh ID). Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: {
    title: "Perbarui sebagian",
    desc: "Ubah bagian tertentu dengan JSON Patch, mis. membatalkan resep (butuh ID).",
  },
};

// Satu tabel SIMGOS (`medication_request`), dibuat trigger dari obat resep terkirim.
const KINDS: readonly SyncKind[] = [
  {
    module: "medication-request",
    label: "Resep",
    short: "Resep",
    icon: ReceiptTextIcon,
    description:
      "Resep obat yang dibuat SIMGOS setelah obat resepnya (Medication) terkirim. Butuh Medication & Encounter terkirim; pasien wajib — sel kosong ditandai “Kosong”. Setelah terkirim, penyerahannya (MedicationDispense) ikut siap.",
    extension: MEDICATION_REQUEST_EXTENSION,
  },
];

export function MedicationRequestView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="MedicationRequest"
      icon={ReceiptTextIcon}
      description="Resep obat — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={MedicationRequestForm}
    />
  );
}
