"use client";

import { ShieldCheckIcon } from "lucide-react";
import type { SyncExtension } from "@/app/components/sync/extension";
import { DiagnosticReportTools } from "./DiagnosticReportTools";

/**
 * Panel DiagnosticReport: sakelar Performer default (read-side, 2026+), alat
 * "Periksa laporan" (baca saja) + rantai lab, chip "Kosong" untuk Pelaksana
 * (catatan hasil lab tanpa dokter → ditolak Rule 10384), dan "Gunakan untuk PUT".
 */
export const DIAGNOSTIC_REPORT_EXTENSION: SyncExtension = {
  payloadSwitch: {
    param: "performerDefault",
    label: "Performer default",
    hint: "Untuk laporan tanpa pelaksana (kunjungan lab tanpa catatan hasil): sisipkan Organization RS dan dr. Iswanto Korompot, Sp.PK. Hanya data 2026+; berlaku untuk Payload, Kirim antrian, dan Auto kirim. Tidak menulis ke SIMGOS.",
    icon: ShieldCheckIcon,
  },
  tools: {
    title: "Alat laporan",
    description: "Periksa laporan yang siap dikirim, hasil belum lengkap, pelaksana kosong, catatan, isi data, dan galat kirim — baca saja",
    count: 1,
    Component: DiagnosticReportTools,
  },
  putAutofill: true,
  requiredCells: {
    Pelaksana: "dokter kosong di SIMGOS, kiriman akan ditolak (Rule 10384) — aktifkan Performer default untuk data 2026",
  },
};
