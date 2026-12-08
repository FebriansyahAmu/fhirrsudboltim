"use client";

import { FolderHeartIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import EpisodeOfCareForm from "./EpisodeOfCareForm";
import { EPISODE_OF_CARE_EXTENSION } from "./episode-of-care-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Buat episode",
    desc: "Kirim episode perawatan pasien — pilih jenis & status, isi periode WITA, atau muat dari SIMGOS.",
  },
  GET: { title: "Ambil EpisodeOfCare", desc: "Ambil satu episode berdasarkan ID, atau cari episode milik pasien." },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi EpisodeOfCare yang sudah ada (butuh ID). Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: { title: "Perbarui sebagian", desc: "Ubah bagian tertentu dengan JSON Patch, mis. menutup episode (butuh ID)." },
};

// Satu tabel SIMGOS (`eof`). Episode dibangun prosedur SIMGOS setelah Condition
// diagnosis utama kanker terkirim; baris tanpa pasien tampil "Menunggu Patient".
const KINDS: readonly SyncKind[] = [
  {
    module: "episode-of-care",
    label: "Episode kanker",
    short: "Episode",
    icon: FolderHeartIcon,
    description:
      "Episode perawatan kanker, dibangun SIMGOS dari diagnosis utama kanker yang sudah terkirim. Satu pasien hanya boleh punya satu episode aktif per jenis; setelah terkirim, Encounter kunjungannya merujuk episode ini.",
    extension: EPISODE_OF_CARE_EXTENSION,
  },
];

export function EpisodeOfCareView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="EpisodeOfCare"
      icon={FolderHeartIcon}
      description="Episode perawatan kanker — dari diagnosis utama, sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={EpisodeOfCareForm}
    />
  );
}
