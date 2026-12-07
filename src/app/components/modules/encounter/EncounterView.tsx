"use client";

import { CalendarCheckIcon, HospitalIcon } from "lucide-react";
import EncounterForm from "@/app/components/modules/encounter/EncounterForm";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncExtension } from "@/app/components/sync/extension";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import { EncounterTools } from "./EncounterTools";
import { MissingEncounterSection } from "./MissingEncounterSection";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Catat kunjungan",
    desc: "Kirim kunjungan pasien (rawat jalan, IGD, rawat inap) ke Satu Sehat — riwayat status disusun otomatis, atau muat dari SIMGOS.",
  },
  GET: { title: "Ambil Encounter", desc: "Ambil satu kunjungan berdasarkan ID, atau cari semua kunjungan milik pasien." },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi Encounter yang sudah ada (butuh ID) — mis. menandai Selesai. Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: { title: "Perbarui sebagian", desc: "Ubah bagian tertentu dengan JSON Patch, mis. status (butuh ID)." },
};

/**
 * Perluasan panel Encounter: alat status & perbaikan (tulis-balik SIMGOS dan
 * PUT ulang) serta "Gunakan untuk PUT" di dialog Payload baris terkirim.
 */
const ENCOUNTER_EXTENSION: SyncExtension = {
  tools: {
    title: "Alat status & perbaikan",
    description: "Tandai selesai, lengkapi diagnosis, PUT ulang — dikonfirmasi dulu",
    count: 5,
    Component: EncounterTools,
  },
  putAutofill: true,
};

// Satu tabel SIMGOS. Kunjungan dikirim setelah pasiennya terkirim → baris
// "Menunggu Patient" bila pasien belum punya ID Satu Sehat.
const KINDS: readonly SyncKind[] = [
  {
    module: "encounter",
    label: "Kunjungan",
    short: "Kunjungan",
    icon: CalendarCheckIcon,
    description: "Kunjungan rawat jalan, IGD, dan rawat inap — dasar semua resource klinis. Buka Rincian untuk melihat isi satu kunjungan.",
    extension: ENCOUNTER_EXTENSION,
  },
];

export function EncounterView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="Encounter"
      icon={HospitalIcon}
      description="Kunjungan pasien — titik awal semua data klinis — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={EncounterForm}
      syncBefore={({ reloadSync }) => <MissingEncounterSection onCreated={reloadSync} />}
    />
  );
}
