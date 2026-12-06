"use client";

import { BrainCircuitIcon, MessageSquareTextIcon, StethoscopeIcon } from "lucide-react";
import ClinicalImpressionForm from "@/app/components/modules/clinical-impression/ClinicalImpressionForm";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: { title: "Buat ClinicalImpression", desc: "Kirim kesan klinis baru (anamnesis atau diagnosa) ke Satu Sehat." },
  GET: {
    title: "Ambil ClinicalImpression",
    desc: "Ambil satu kesan klinis berdasarkan ID, atau cari dengan status & pasien.",
  },
  PUT: { title: "Perbarui penuh", desc: "Timpa seluruh isi ClinicalImpression yang sudah ada (butuh ID)." },
  PATCH: { title: "Perbarui sebagian", desc: "Ubah sebagian field ClinicalImpression yang sudah ada (butuh ID)." },
};

// Satu resource ClinicalImpression, dua sumber tabel SIMGOS. Keduanya dikirim
// dalam konteks kunjungan → baris "Menunggu Encounter" bila kunjungan belum terkirim.
const KINDS: readonly SyncKind[] = [
  {
    module: "clinicalimpression-anamnesis",
    label: "Anamnesis",
    short: "Anamnesis",
    icon: MessageSquareTextIcon,
    description: "Kesan klinis dari riwayat keluhan pasien (anamnesis) saat kunjungan.",
  },
  {
    module: "clinicalimpression-diagnosa",
    label: "Diagnosa",
    short: "Diagnosa",
    icon: BrainCircuitIcon,
    description: "Kesan klinis berupa rasional & kesimpulan diagnosis dokter.",
  },
];

export function ClinicalImpressionView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="ClinicalImpression"
      icon={StethoscopeIcon}
      description="Kesan klinis pasien — anamnesis & diagnosa — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={ClinicalImpressionForm}
    />
  );
}
