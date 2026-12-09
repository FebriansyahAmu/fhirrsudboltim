"use client";

import type { SyncExtension } from "@/app/components/sync/extension";
import { AllergyIntoleranceTools } from "./AllergyIntoleranceTools";

/**
 * Panel AllergyIntolerance: alat "Periksa alergi" (baca saja) + alur, chip
 * "Kosong" untuk Kategori (JENIS riwayat alergi kosong → `[null]` → ditolak
 * Rule 10075), dan "Gunakan untuk PUT".
 */
export const ALLERGY_INTOLERANCE_EXTENSION: SyncExtension = {
  tools: {
    title: "Alat alergi",
    description: "Periksa alergi yang siap dikirim, kategori kosong, rujukan, catatan, isi data, dan galat kirim — baca saja",
    count: 1,
    Component: AllergyIntoleranceTools,
  },
  putAutofill: true,
  requiredCells: {
    Kategori: "jenis alergi kosong di SIMGOS, kiriman akan ditolak (Rule 10075)",
  },
};
