"use client";

import type { SyncExtension } from "@/app/components/sync/extension";
import { EpisodeOfCareTools } from "./EpisodeOfCareTools";

/**
 * Panel EpisodeOfCare: alat "Periksa episode" (baca saja) + "Bangun
 * EpisodeOfCare" (CALL proc tersanksi yang sudah ada) dan "Gunakan untuk PUT"
 * untuk baris terkirim.
 */
export const EPISODE_OF_CARE_EXTENSION: SyncExtension = {
  tools: {
    title: "Alat episode",
    description: "Periksa duplikat & tunggakan · bangun episode yang tertinggal — dikonfirmasi dulu",
    count: 2,
    Component: EpisodeOfCareTools,
  },
  putAutofill: true,
};
