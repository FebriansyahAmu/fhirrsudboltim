"use client";

import { BedDoubleIcon, CalendarClockIcon, ClipboardPlusIcon, FlaskConicalIcon, HeartPulseIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import ServiceRequestForm from "./ServiceRequestForm";
import {
  SR_EKG_EXTENSION,
  SR_KONTROL_EXTENSION,
  SR_LAB_EXTENSION,
  SR_RANAP_EXTENSION,
} from "./service-request-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Buat permintaan",
    desc: "Kirim permintaan lab, radiologi, kontrol, EKG, atau rawat inap ke Satu Sehat — pilih jenis, pakai templat kode, atau muat dari SIMGOS.",
  },
  GET: { title: "Ambil ServiceRequest", desc: "Ambil satu permintaan berdasarkan ID, atau cari dengan pasien / kunjungan." },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi ServiceRequest yang sudah ada (butuh ID). Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: { title: "Perbarui sebagian", desc: "Ubah bagian tertentu dengan JSON Patch, mis. status jadi Dibatalkan (butuh ID)." },
};

// Satu resource ServiceRequest, empat tabel SIMGOS. Semua dikirim dalam konteks
// kunjungan → baris "Menunggu Encounter" bila kunjungan belum terkirim. Sel
// wajib yang kosong (pelaksana / peminta) tampil sebagai chip "Kosong".
const KINDS: readonly SyncKind[] = [
  {
    module: "servicerequest-lab",
    label: "Laboratorium",
    short: "Lab",
    icon: FlaskConicalIcon,
    description:
      "Order pemeriksaan lab (LOINC) per tindakan. Petugas wajib (Rule 10377): baris belum terkirim tanpa petugas bertanda Kosong dan akan ditolak — aktifkan Performer default untuk data 2026+.",
    extension: SR_LAB_EXTENSION,
  },
  {
    module: "servicerequest-jadwal",
    label: "Jadwal kontrol",
    short: "Kontrol",
    icon: CalendarClockIcon,
    description:
      "Jadwal kontrol ulang (Follow-up visit) dengan lokasi dan instruksi pasien. Dokter wajib sebagai pelaksana; yang kosong bertanda Kosong dan akan ditolak.",
    extension: SR_KONTROL_EXTENSION,
  },
  {
    module: "servicerequest-ekg",
    label: "Pemeriksaan EKG",
    short: "EKG",
    icon: HeartPulseIcon,
    description:
      "Order rekam jantung (ICD-9-CM 89.52 + KPTL dewasa / pediatrik / neonatus). Baris muncul setelah order EKG pertama dibuat di SIMGOS.",
    extension: SR_EKG_EXTENSION,
  },
  {
    module: "servicerequest-ranap",
    label: "Rencana rawat inap",
    short: "Rawat inap",
    icon: BedDoubleIcon,
    description:
      "Surat perintah rawat inap (SPRI): rencana masuk dan rencana tindakan. Dokter pengirim wajib; yang kosong bertanda Kosong dan akan ditolak.",
    extension: SR_RANAP_EXTENSION,
  },
];

export function ServiceRequestView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="ServiceRequest"
      icon={ClipboardPlusIcon}
      description="Permintaan lab, kontrol, EKG & rawat inap — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={ServiceRequestForm}
    />
  );
}
