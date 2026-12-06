"use client";

import {
  ActivityIcon,
  HistoryIcon,
  MessageSquareTextIcon,
  MicroscopeIcon,
  RibbonIcon,
  StethoscopeIcon,
} from "lucide-react";
import ConditionForm from "@/app/components/modules/condition/ConditionForm";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: { title: "Catat Condition", desc: "Kirim kondisi atau diagnosis pasien (terkait kunjungan) ke Satu Sehat." },
  GET: { title: "Ambil Condition", desc: "Ambil satu kondisi berdasarkan ID, atau cari dengan pasien / kunjungan." },
  PUT: { title: "Perbarui penuh", desc: "Timpa seluruh isi Condition yang sudah ada (butuh ID)." },
  PATCH: { title: "Perbarui sebagian", desc: "Ubah sebagian field Condition, mis. status klinis (butuh ID)." },
};

// Satu resource Condition, lima sumber tabel SIMGOS. Semuanya dikirim dalam
// konteks kunjungan → baris "Menunggu Encounter" bila kunjungan belum terkirim.
const KINDS: readonly SyncKind[] = [
  {
    module: "condition",
    label: "Diagnosis",
    short: "Diagnosis",
    icon: StethoscopeIcon,
    description: "Diagnosis yang ditegakkan pada kunjungan (ICD-10).",
  },
  {
    module: "condition-anamnesis",
    label: "Anamnesis",
    short: "Anamnesis",
    icon: MessageSquareTextIcon,
    description: "Keluhan pasien yang dicatat saat anamnesis.",
  },
  {
    module: "condition-riwayat",
    label: "Riwayat Penyakit Dahulu",
    short: "Riwayat",
    icon: HistoryIcon,
    description: "Riwayat penyakit pasien sebelum kunjungan ini.",
  },
  {
    module: "condition-hasil-pa",
    label: "Hasil PA",
    short: "Hasil PA",
    icon: MicroscopeIcon,
    description: "Kondisi dari hasil pemeriksaan patologi anatomi.",
  },
  {
    module: "condition-penilaian-tumor",
    label: "Penilaian Tumor",
    short: "Tumor",
    icon: RibbonIcon,
    description: "Penilaian dan staging tumor.",
  },
];

export function ConditionView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="Condition"
      icon={ActivityIcon}
      description="Kondisi & diagnosis pasien — lima sumber SIMGOS — sinkron ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={ConditionForm}
    />
  );
}
