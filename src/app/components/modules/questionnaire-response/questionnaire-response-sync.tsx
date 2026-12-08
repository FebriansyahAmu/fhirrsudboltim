"use client";

import type { SyncExtension } from "@/app/components/sync/extension";
import { QuestionnaireResponseTools } from "./QuestionnaireResponseTools";

/**
 * Panel QuestionnaireResponse: alat "Periksa pengkajian" (baca saja) +
 * "Segarkan referensi" (UPDATE send terkunci, tulis ke-9), chip "Kosong" untuk
 * pasien & apoteker (log: 1.096 × source wajib), dan "Gunakan untuk PUT".
 */
export const QUESTIONNAIRE_RESPONSE_EXTENSION: SyncExtension = {
  tools: {
    title: "Alat pengkajian",
    description: "Periksa kesiapan kirim · segarkan referensi yang basi — dikonfirmasi dulu",
    count: 2,
    Component: QuestionnaireResponseTools,
  },
  putAutofill: true,
  requiredCells: {
    Pasien: "pasien & source wajib, kiriman akan ditolak",
    Apoteker: "apoteker (author) wajib, kiriman akan ditolak",
  },
};
