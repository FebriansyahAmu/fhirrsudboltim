"use client";

import type { SyncExtension } from "@/app/components/sync/extension";
import { MedicationStatementTools } from "./MedicationStatementTools";

/**
 * Panel MedicationStatement: alat "Periksa riwayat obat" (baca saja) + alur
 * farmasi, dan "Gunakan untuk PUT". Tanpa `requiredCells` — kolom wajib (obat,
 * Encounter) sudah dijaga dependsOn; teks aturan pakai boleh kosong.
 */
export const MEDICATION_STATEMENT_EXTENSION: SyncExtension = {
  tools: {
    title: "Alat riwayat obat",
    description: "Periksa riwayat yang siap dikirim, rentang antrean, penahan hulu, isi payload, dan galat kirim — baca saja",
    count: 1,
    Component: MedicationStatementTools,
  },
  putAutofill: true,
};
