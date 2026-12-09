"use client";

import type { SyncExtension } from "@/app/components/sync/extension";
import { PractitionerTools } from "./PractitionerTools";

/**
 * Panel Practitioner: mode CARI — Practitioner adalah master nasional (SISDMK),
 * jadi baris dicari by NIK (GET), bukan dikirim. Ditemukan → ID & data nakes
 * ditulis balik ke SIMGOS (write-back tersanksi, kolom kosong saja); tidak
 * ditemukan → catatan kuning otomatis di DB aplikasi. Alat "Periksa tenaga
 * kesehatan" (baca saja).
 */
export const PRACTITIONER_EXTENSION: SyncExtension = {
  resolve: {
    identifierSystem: "https://fhir.kemkes.go.id/id/nik",
    keyPattern: /^\d{16}$/,
    invalidLabel: "NIK tidak valid",
    noun: "NIK",
    foundNote: "Bila ditemukan, ID & data nakes yang masih kosong ditulis balik ke SIMGOS.",
  },
  tools: {
    title: "Alat tenaga kesehatan",
    description: "Periksa cakupan ID nakes dan penyebab yang belum punya ID (baca saja)",
    count: 1,
    Component: PractitionerTools,
  },
};
