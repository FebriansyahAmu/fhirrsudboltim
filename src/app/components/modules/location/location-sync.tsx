"use client";

import type { SyncExtension } from "@/app/components/sync/extension";
import { LocationTools } from "./LocationTools";

const TOOLS: SyncExtension["tools"] = {
  title: "Alat lokasi",
  description: "Periksa cakupan ruangan, kamar & tempat tidur, penyebab tertahan, hunian, dan sinkron SIMGOS — baca saja",
  count: 1,
  Component: LocationTools,
};

/**
 * Panel Location · Ruangan: alat "Periksa lokasi" (baca saja) + "Gunakan untuk
 * PUT". Status tinyint & mode kosong dilengkapi saat rakit payload
 * (lib/ihs/location-payload.ts).
 */
export const LOCATION_ROOM_EXTENSION: SyncExtension = {
  tools: TOOLS,
  putAutofill: true,
};

/** Kamar: kelas layanan (LocationServiceClass) wajib untuk kamar rawat inap. */
export const LOCATION_KAMAR_EXTENSION: SyncExtension = {
  tools: TOOLS,
  putAutofill: true,
  requiredCells: {
    Kelas: "kelas layanan kosong, SIMGOS menahan kirimnya",
  },
};

/** Tempat tidur: hunian → operationalStatus; kelas diwarisi dari kamar. */
export const LOCATION_BED_EXTENSION: SyncExtension = {
  tools: TOOLS,
  putAutofill: true,
  requiredCells: {
    Kelas: "kelas layanan kamar kosong",
  },
};
