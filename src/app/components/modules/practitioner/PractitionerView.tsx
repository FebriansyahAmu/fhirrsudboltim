"use client";

import { StethoscopeIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import PractitionerForm from "./PractitionerForm";
import { PRACTITIONER_EXTENSION } from "./practitioner-sync";

// Master nasional (SISDMK): faskes hanya mencari, tidak membuat/mengubah.
const METHODS: HttpMethod[] = ["GET"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  GET: {
    title: "Cari tenaga kesehatan",
    desc: "Cari dengan NIK, ID nakes, atau nama + jenis kelamin + tanggal lahir. Practitioner adalah data master nasional — faskes tidak membuat atau mengubahnya.",
  },
};

// Satu tabel SIMGOS (`practitioner`) — kunci NIK, dicari by NIK.
const KINDS: readonly SyncKind[] = [
  {
    module: "practitioner",
    label: "Tenaga kesehatan",
    short: "Nakes",
    icon: StethoscopeIcon,
    description:
      "Pegawai SIMGOS ber-KTP (kunci NIK), dibuat otomatis oleh sinkron master pegawai. ID nakes dicari by NIK — tidak dikirim. Dokter, perawat, bidan, dan nakes lain yang ber-ID bisa dirujuk resource klinis (performer, requester, participant).",
    extension: PRACTITIONER_EXTENSION,
  },
];

export function PractitionerView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="Practitioner"
      icon={StethoscopeIcon}
      description="Tenaga kesehatan berbasis NIK — ID nakes dicari dari Satu Sehat untuk SIMGOS."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={PractitionerForm}
    />
  );
}
