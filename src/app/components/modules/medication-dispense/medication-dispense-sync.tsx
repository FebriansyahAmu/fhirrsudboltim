"use client";

import type { SyncExtension } from "@/app/components/sync/extension";
import { MedicationDispenseTools } from "./MedicationDispenseTools";

/**
 * Panel MedicationDispense: alat "Periksa penyerahan" (baca saja) + alur
 * farmasi, chip "Kosong" untuk Satuan (log: 485× Rule 10050 — satuan BZA obat
 * tak terpetakan) & Apoteker (SIMGOS menahan kiriman), dan "Gunakan untuk PUT".
 */
export const MEDICATION_DISPENSE_EXTENSION: SyncExtension = {
  tools: {
    title: "Alat penyerahan",
    description: "Periksa penyerahan yang benar-benar lolos, satuan obat, resep, apoteker, dan galat kirim — baca saja",
    count: 1,
    Component: MedicationDispenseTools,
  },
  putAutofill: true,
  requiredCells: {
    Satuan: "satuan BZA obat belum dipetakan, kiriman akan ditolak (Rule 10050)",
    Apoteker: "petugas farmasi belum terpetakan ke Practitioner, SIMGOS menahan kiriman",
  },
};
