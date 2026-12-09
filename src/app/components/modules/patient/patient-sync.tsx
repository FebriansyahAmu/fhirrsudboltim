"use client";

import { MapPinOffIcon } from "lucide-react";
import type { SyncExtension } from "@/app/components/sync/extension";
import { PatientTools } from "./PatientTools";

/**
 * Panel Patient: payload baris belum terkirim dirakit dari master pasien
 * (server), sakelar "Lewati kode desa ditolak" (read-side, Rule 10621), alat
 * "Periksa pasien" (baca saja), "Kirim ulang tanpa kode desa ditolak" (uji 1
 * dulu), "Cari ID by NIK", dan "Gunakan untuk PUT".
 */
export const PATIENT_EXTENSION: SyncExtension = {
  payloadSwitch: {
    param: "skipVillage",
    label: "Lewati kode desa ditolak",
    hint: "Buang kode desa yang pernah ditolak Satu Sehat (Rule 10621) dari alamat — hanya kode desa itu; provinsi, kab/kota, kecamatan, RT/RW, dan alamat tetap. Berlaku untuk Payload, Kirim antrian, dan Auto kirim. Tidak menulis ke SIMGOS.",
    icon: MapPinOffIcon,
  },
  tools: {
    title: "Alat pasien",
    description: "Periksa penyebab pasien belum punya ID Satu Sehat (baca saja), kirim ulang tanpa kode desa ditolak, dan cari ID pasien duplikat by NIK",
    count: 3,
    Component: PatientTools,
  },
  putAutofill: true,
};
