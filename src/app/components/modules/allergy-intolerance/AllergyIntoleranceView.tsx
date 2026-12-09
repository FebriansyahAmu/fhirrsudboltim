"use client";

import { TriangleAlertIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import AllergyIntoleranceForm from "./AllergyIntoleranceForm";
import { ALLERGY_INTOLERANCE_EXTENSION } from "./allergy-intolerance-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Catat alergi",
    desc: "Isi alergen, kategori, status, pasien, kunjungan, dan pencatat — atau muat dari SIMGOS.",
  },
  GET: {
    title: "Ambil AllergyIntolerance",
    desc: "Ambil satu alergi berdasarkan ID, atau cari milik pasien dengan saringan status & kategori.",
  },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi alergi yang sudah ada (butuh ID). Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: {
    title: "Perbarui sebagian",
    desc: "Ubah bagian tertentu dengan JSON Patch, mis. menandai alergi tidak lagi aktif (butuh ID).",
  },
};

// Satu tabel SIMGOS (`allergy_intolerance`), dibangun dari riwayat alergi rekam medis.
const KINDS: readonly SyncKind[] = [
  {
    module: "allergy",
    label: "Alergi",
    short: "Alergi",
    icon: TriangleAlertIcon,
    description:
      "Riwayat alergi rekam medis SIMGOS — termasuk pernyataan “tidak ada alergi”. Butuh pasien & Encounter terkirim; kategori wajib.",
    extension: ALLERGY_INTOLERANCE_EXTENSION,
  },
];

export function AllergyIntoleranceView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="AllergyIntolerance"
      icon={TriangleAlertIcon}
      description="Alergi & intoleransi pasien — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={AllergyIntoleranceForm}
    />
  );
}
