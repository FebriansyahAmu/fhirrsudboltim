"use client";

import { UserRoundIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import PatientForm from "./PatientForm";
import { PATIENT_EXTENSION } from "./patient-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Daftarkan pasien (Create by NIK)",
    desc: "Isi NIK, nama, jenis kelamin, tanggal lahir, dan alamat sesuai KTP — atau muat dari panel SIMGOS (dirakit dari master pasien).",
  },
  GET: {
    title: "Cari pasien",
    desc: "Cari dengan NIK, ID pasien, nama + tanggal lahir + jenis kelamin, atau NIK ibu untuk bayi baru lahir.",
  },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh data pasien yang sudah ada (butuh ID). Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: {
    title: "Perbarui sebagian",
    desc: "Ubah bagian tertentu dengan JSON Patch, mis. nomor HP atau status kawin (butuh ID).",
  },
};

// Satu tabel SIMGOS (`patient`) — kunci NORM, dicari by NIK oleh bridge SIMGOS.
const KINDS: readonly SyncKind[] = [
  {
    module: "patient",
    label: "Pasien",
    short: "Pasien",
    icon: UserRoundIcon,
    description:
      "Pasien SIMGOS (kunci NORM). SIMGOS mencari ID pasien by NIK; yang tidak ditemukan dikirim dari sini (Create by NIK) dengan payload dari master pasien. Encounter baru bisa dikirim setelah pasiennya punya ID.",
    extension: PATIENT_EXTENSION,
  },
];

export function PatientView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="Patient"
      icon={UserRoundIcon}
      description="Data pasien berbasis NIK — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={PatientForm}
    />
  );
}
