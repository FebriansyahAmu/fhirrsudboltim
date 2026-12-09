"use client";

import { FileChartColumnIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import DiagnosticReportForm from "./DiagnosticReportForm";
import { DIAGNOSTIC_REPORT_EXTENSION } from "./diagnostic-report-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Kirim laporan lab",
    desc: "Isi pemeriksaan, status, hasil Observation, pasien, kunjungan, dan pelaksana — atau muat dari SIMGOS.",
  },
  GET: {
    title: "Ambil DiagnosticReport",
    desc: "Ambil satu laporan berdasarkan ID, atau cari milik pasien dan/atau kunjungan tertentu.",
  },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi laporan yang sudah ada (butuh ID). Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: {
    title: "Perbarui sebagian",
    desc: "Ubah bagian tertentu dengan JSON Patch, mis. status amended atau kesimpulan (butuh ID).",
  },
};

// Satu tabel SIMGOS (`diagnostic_report`), dibangun saat Observation lab terkirim.
const KINDS: readonly SyncKind[] = [
  {
    module: "diagnostic-report",
    label: "Laporan lab",
    short: "Lab",
    icon: FileChartColumnIcon,
    description:
      "Laporan hasil laboratorium SIMGOS — dibangun begitu Observation lab terkirim, merangkum hasilnya. Pelaksana (dokter) wajib; data 2026 tanpa dokter bisa memakai Performer default.",
    extension: DIAGNOSTIC_REPORT_EXTENSION,
  },
];

export function DiagnosticReportView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="DiagnosticReport"
      icon={FileChartColumnIcon}
      description="Laporan hasil laboratorium — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={DiagnosticReportForm}
    />
  );
}
