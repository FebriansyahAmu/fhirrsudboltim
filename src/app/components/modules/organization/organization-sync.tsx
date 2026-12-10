"use client";

import type { SyncExtension } from "@/app/components/sync/extension";
import { OrganizationTools } from "./OrganizationTools";

/**
 * Panel Organization: alat "Periksa organisasi" (baca saja) + "Gunakan untuk
 * PUT" (memperbarui unit yang statusnya basi). `active` live dari master &
 * identifier kode unit dilengkapi saat rakit payload (lib/ihs/organization-
 * payload.ts). Setelah kirim sukses, route menyetel send=0 → SIMGOS membuat
 * baris Location ruangan (lib/dal/organization-writeback.ts).
 */
export const ORGANIZATION_EXTENSION: SyncExtension = {
  tools: {
    title: "Alat organisasi",
    description: "Periksa cakupan unit per jenjang, unit tertahan, status basi, baris Location, dan sinkron SIMGOS — baca saja",
    count: 1,
    Component: OrganizationTools,
  },
  putAutofill: true,
};
