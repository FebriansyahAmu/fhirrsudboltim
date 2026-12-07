"use client";

import { BedDoubleIcon, FileTextIcon, FootprintsIcon } from "lucide-react";
import CompositionForm from "@/app/components/modules/composition/CompositionForm";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Kirim Composition",
    desc: "Kirim dokumen klinis (resume medis) pasien ke Satu Sehat — susun lewat form, atau muat resume dari SIMGOS.",
  },
  GET: { title: "Ambil Composition", desc: "Ambil satu dokumen berdasarkan ID, atau cari dengan status / pasien." },
  PUT: { title: "Perbarui penuh", desc: "Timpa seluruh isi Composition yang sudah ada (butuh ID)." },
  PATCH: { title: "Perbarui sebagian", desc: "Ubah bagian tertentu dengan JSON Patch, mis. status dokumen (butuh ID)." },
};

// Dua sumber SIMGOS. Section resume dirakit ulang dari id terkini saat dibaca
// (read-only) agar lolos aturan cmp-1; menunggu Encounter bila kunjungan belum terkirim.
const KINDS: readonly SyncKind[] = [
  {
    module: "composition",
    label: "Rawat Jalan",
    short: "Rawat Jalan",
    icon: FootprintsIcon,
    description: "Resume medis kunjungan rawat jalan.",
  },
  {
    module: "composition-resume",
    label: "Rawat Inap",
    short: "Rawat Inap",
    icon: BedDoubleIcon,
    description: "Resume medis pulang rawat inap — bagian dirakit ulang dari data terkini.",
  },
];

export function CompositionView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="Composition"
      icon={FileTextIcon}
      description="Resume medis (discharge summary) rawat jalan & rawat inap — sinkron ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={CompositionForm}
    />
  );
}
