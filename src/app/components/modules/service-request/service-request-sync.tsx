"use client";

import { ShieldCheckIcon } from "lucide-react";
import type { SyncExtension } from "@/app/components/sync/extension";
import { ServiceRequestTools } from "./ServiceRequestTools";

const PERFORMER = "pelaksana wajib (Rule 10377), kiriman akan ditolak";
const REQUESTER = "peminta wajib, kiriman akan ditolak";

/**
 * Tab Laboratorium: sakelar performer default (read-side, 2026+), alat
 * "Bangun Specimen & ImagingStudy", chip "Kosong" untuk petugas yang kosong.
 */
export const SR_LAB_EXTENSION: SyncExtension = {
  payloadSwitch: {
    param: "performerDefault",
    label: "Performer default",
    hint: "Untuk order lab tanpa petugas: isi pelaksana dengan dr. Iswanto Korompot, Sp.PK dan analis yang mengerjakan tindakan. Hanya data 2026+; berlaku untuk Payload, Kirim antrian, dan Auto kirim. Tidak menulis ke SIMGOS.",
    icon: ShieldCheckIcon,
  },
  tools: {
    title: "Alat laboratorium",
    description: "Bangun Specimen & ImagingStudy yang tertinggal — dikonfirmasi dulu",
    count: 1,
    Component: ServiceRequestTools,
  },
  putAutofill: true,
  requiredCells: { Petugas: PERFORMER },
};

export const SR_KONTROL_EXTENSION: SyncExtension = {
  putAutofill: true,
  requiredCells: { Dokter: PERFORMER },
};

export const SR_EKG_EXTENSION: SyncExtension = {
  putAutofill: true,
  requiredCells: { Petugas: PERFORMER },
};

export const SR_RANAP_EXTENSION: SyncExtension = {
  putAutofill: true,
  requiredCells: { "Dokter pengirim": REQUESTER },
};
