"use client";

import { LayersIcon, PackageCheckIcon, ReceiptTextIcon } from "lucide-react";
import type { SyncExtension } from "@/app/components/sync/extension";
import { MedicationTools } from "./MedicationTools";

/**
 * Panel Medication: sub-saringan Resep / Penyerahan (server `jenis=`), alat
 * periksa + sesuaikan resep + bangun Medication, chip "Kosong" untuk kode KFA
 * (log: 294 × "Invalid coding system" Rule 10027), dan "Gunakan untuk PUT".
 */
export const MEDICATION_EXTENSION: SyncExtension = {
  jenis: {
    label: "Jenis",
    options: [
      { value: "", label: "Semua", hint: "Resep & penyerahan", icon: LayersIcon },
      { value: "resep", label: "Resep", hint: "Obat dari order resep → MedicationRequest", icon: ReceiptTextIcon },
      {
        value: "penyerahan",
        label: "Penyerahan",
        hint: "Obat yang diserahkan farmasi → MedicationDispense",
        icon: PackageCheckIcon,
      },
    ],
  },
  tools: {
    title: "Alat obat",
    description: "Periksa kesiapan kirim · sesuaikan resep · bangun obat yang terlewat — dikonfirmasi dulu",
    count: 3,
    Component: MedicationTools,
  },
  putAutofill: true,
  requiredCells: {
    "Kode KFA": "obat belum dipetakan ke KFA, kiriman akan ditolak",
  },
};
