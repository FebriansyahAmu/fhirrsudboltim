"use client";

import { Building2Icon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import OrganizationForm from "./OrganizationForm";
import { ORGANIZATION_EXTENSION } from "./organization-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Daftarkan unit",
    desc: "Pilih jenjang, isi nama, kode unit, dan Organization induk — atau muat dari panel SIMGOS.",
  },
  GET: {
    title: "Cari unit",
    desc: "Ambil satu unit berdasarkan ID, atau cari dengan kode unit, nama, atau Organization induk.",
  },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi unit yang sudah ada (butuh ID), mis. status yang basi. Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: {
    title: "Perbarui sebagian",
    desc: "Ubah bagian tertentu dengan JSON Patch, mis. menonaktifkan unit atau memindahkan induknya (butuh ID).",
  },
};

const KINDS: readonly SyncKind[] = [
  {
    module: "organization",
    label: "Unit",
    short: "Unit",
    icon: Building2Icon,
    description:
      "Unit dari master ruangan SIMGOS (kunci kode unit). Unit menunggu induknya terkirim; setelah terkirim, SIMGOS menandai unit di bawahnya siap dan membuat baris Location ruangannya.",
    extension: ORGANIZATION_EXTENSION,
  },
];

export function OrganizationView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="Organization"
      icon={Building2Icon}
      description="Unit & departemen fasilitas berjenjang — sinkron dari master ruangan SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={OrganizationForm}
    />
  );
}
