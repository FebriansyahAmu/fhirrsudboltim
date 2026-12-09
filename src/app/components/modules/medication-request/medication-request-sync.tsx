"use client";

import type { SyncExtension } from "@/app/components/sync/extension";
import { MedicationRequestTools } from "./MedicationRequestTools";

/**
 * Panel MedicationRequest: alat "Periksa resep" (baca saja) + alur farmasi,
 * chip "Kosong" untuk Pasien (log: Rule 10136 subject wajib), dan "Gunakan
 * untuk PUT". Tanpa sub-saringan — SIMGOS tidak punya resep racikan di tabel ini.
 */
export const MEDICATION_REQUEST_EXTENSION: SyncExtension = {
  tools: {
    title: "Alat resep",
    description: "Periksa kesiapan kirim, kelengkapan aturan pakai, serta hulu (obat) & hilir (penyerahan) — baca saja",
    count: 1,
    Component: MedicationRequestTools,
  },
  putAutofill: true,
  requiredCells: {
    Pasien: "resep tanpa pasien, kiriman akan ditolak (Rule 10136)",
  },
};
