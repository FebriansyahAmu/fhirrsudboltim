"use client";

import type { SyncExtension } from "@/app/components/sync/extension";
import { SpecimenTools } from "./SpecimenTools";

/**
 * Panel Specimen: alat "Tautkan ServiceRequest" + "Bangun Observation" (endpoint
 * lama, tanpa tulisan SIMGOS baru) dan "Gunakan untuk PUT" untuk baris terkirim.
 */
export const SPECIMEN_EXTENSION: SyncExtension = {
  tools: {
    title: "Alat spesimen",
    description: "Tautkan ServiceRequest · bangun Observation yang tertinggal — dikonfirmasi dulu",
    count: 2,
    Component: SpecimenTools,
  },
  putAutofill: true,
};
