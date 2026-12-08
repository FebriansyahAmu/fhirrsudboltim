"use client";

import { TestTubeIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import SpecimenForm from "./SpecimenForm";
import { SPECIMEN_EXTENSION } from "./specimen-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Catat spesimen",
    desc: "Kirim spesimen lab yang merujuk ServiceRequest terkirim — pilih jenis, isi waktu WITA, atau muat dari SIMGOS.",
  },
  GET: { title: "Ambil Specimen", desc: "Ambil satu spesimen berdasarkan ID, atau cari dengan pasien / ServiceRequest." },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi Specimen yang sudah ada (butuh ID). Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: { title: "Perbarui sebagian", desc: "Ubah bagian tertentu dengan JSON Patch, mis. status jadi Tidak tersedia (butuh ID)." },
};

// Satu tabel SIMGOS. Specimen dibangun pemicu SIMGOS setelah ServiceRequest lab
// terkirim; bila SR belum punya id, baris tampil "Menunggu ServiceRequest".
const KINDS: readonly SyncKind[] = [
  {
    module: "specimen",
    label: "Spesimen lab",
    short: "Spesimen",
    icon: TestTubeIcon,
    description:
      "Spesimen darah per order lab, dibangun SIMGOS setelah ServiceRequest-nya terkirim. Baris tanpa ServiceRequest terkirim bertanda Menunggu dan belum bisa dikirim; setelah terkirim, Specimen memicu Observation hasil lab.",
    extension: SPECIMEN_EXTENSION,
  },
];

export function SpecimenView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="Specimen"
      icon={TestTubeIcon}
      description="Spesimen lab — tautan ServiceRequest → Observation, sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={SpecimenForm}
    />
  );
}
