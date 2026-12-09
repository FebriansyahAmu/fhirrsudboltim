"use client";

import { NotebookPenIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import MedicationStatementForm from "./MedicationStatementForm";
import { MEDICATION_STATEMENT_EXTENSION } from "./medication-statement-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Catat riwayat obat",
    desc: "Isi obat, pasien, kunjungan, waktu pakai, dan aturan pakai — atau muat dari SIMGOS.",
  },
  GET: {
    title: "Ambil MedicationStatement",
    desc: "Ambil satu riwayat berdasarkan ID, atau cari milik pasien / satu kunjungan.",
  },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi riwayat yang sudah ada (butuh ID). Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: {
    title: "Perbarui sebagian",
    desc: "Ubah bagian tertentu dengan JSON Patch, mis. menandai riwayat salah input (butuh ID).",
  },
};

// Satu tabel SIMGOS (`medication_statement`), dibuat trigger dari penyerahan terkirim.
const KINDS: readonly SyncKind[] = [
  {
    module: "medication-statement",
    label: "Riwayat obat",
    short: "Riwayat",
    icon: NotebookPenIcon,
    description:
      "Riwayat pemakaian obat yang dibuat SIMGOS begitu penyerahan (MedicationDispense) terkirim. Butuh Medication & Encounter terkirim; waktu pakai = tanggal keluar kunjungan.",
    extension: MEDICATION_STATEMENT_EXTENSION,
  },
];

export function MedicationStatementView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="MedicationStatement"
      icon={NotebookPenIcon}
      description="Riwayat pemakaian obat — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={MedicationStatementForm}
    />
  );
}
