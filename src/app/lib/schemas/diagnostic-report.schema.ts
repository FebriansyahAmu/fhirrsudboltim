/**
 * lib/schemas/diagnostic-report.schema.ts
 *
 * Validasi form DiagnosticReport (laporan hasil laboratorium).
 * Referensi FHIR: https://www.hl7.org/fhir/diagnosticreport.html
 *
 * Data SIMGOS (prosedur `catatanHasilLabToDignosticReport`, 7.938 terkirim):
 * status selalu `final`, kategori v2-0074 (CH/HM/IMM), kode LOINC panel/tes,
 * identifier `diagnostic/{org}/lab` = ID tindakan medis, subject + Encounter,
 * basedOn ServiceRequest, specimen, result[] Observation lab yang SUDAH terkirim,
 * performer [Organization, dokter] — wajib (Rule 10384), waktu pemeriksaan =
 * waktu terbit, kesimpulan opsional.
 *
 * Waktu berupa jam dinding WITA ("YYYY-MM-DDTHH:mm"), diubah ke dateTime
 * ber-offset saat payload dirakit (lib/datetime-wita.ts).
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";
import { IHS_ID_REGEX, UUID_REGEX, optionalIhs, optionalUuid } from "./medication-request.schema";

export const DR_CATEGORIES = ["CH", "HM", "IMM", "MB"] as const;
export type DrCategory = (typeof DR_CATEGORIES)[number];

export const DR_STATUSES = ["final", "preliminary", "amended", "corrected", "cancelled", "entered-in-error"] as const;
export type DrStatus = (typeof DR_STATUSES)[number];

/** Kode LOINC: angka + strip + digit pemeriksa, mis. 2345-7 / 58410-2. */
export const LOINC_REGEX = /^\d{1,7}-\d$/;
/** Identifier lokal (SIMGOS: ID tindakan medis). */
const LOCAL_ID_REGEX = /^[A-Za-z0-9._-]{1,64}$/;

const requiredUuid = (label: string, why: string) =>
  Yup.string()
    .trim()
    .required(`${label} wajib diisi — ${why}`)
    .matches(UUID_REGEX, `${label} harus UUID (36 karakter) dari Satu Sehat`);

const requiredIhs = (label: string, why: string) =>
  Yup.string()
    .trim()
    .required(`${label} wajib diisi — ${why}`)
    .matches(IHS_ID_REGEX, `${label} hanya huruf, angka, dan strip`);

const wallClock = (label: string) =>
  Yup.string()
    .default("")
    .required(`${label} wajib diisi`)
    .test("wall-clock", `${label} tidak valid`, (v) => parseWallClock(v) !== null);

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

export const diagnosticReportFormSchema = Yup.object({
  diagnosticReportId: optionalUuid("ID DiagnosticReport"),
  identifierValue: Yup.string()
    .trim()
    .required("Nomor identifier wajib diisi — ID tindakan lab di SIMGOS")
    .matches(LOCAL_ID_REGEX, "Hanya huruf, angka, titik, strip, dan garis bawah"),

  // ── Pemeriksaan ──
  category: Yup.string()
    .oneOf(DR_CATEGORIES as unknown as string[], "Pilih kategori pemeriksaan")
    .required("Pilih kategori pemeriksaan"),
  code: Yup.string().trim().required("Kode LOINC wajib diisi").matches(LOINC_REGEX, "Format LOINC: angka-digit, mis. 2345-7"),
  codeDisplay: Yup.string().trim().required("Nama pemeriksaan wajib diisi").max(300, "Maksimal 300 karakter"),
  status: Yup.string()
    .oneOf(DR_STATUSES as unknown as string[], "Pilih status laporan")
    .required("Pilih status laporan"),

  // ── Hasil ──
  results: Yup.array()
    .of(
      Yup.object({
        id: Yup.string()
          .trim()
          .required("ID Observation wajib diisi — atau hapus barisnya")
          .matches(UUID_REGEX, "ID Observation harus UUID (36 karakter)"),
      }),
    )
    .min(1, "Minimal satu hasil Observation yang sudah terkirim")
    .required(),
  conclusion: Yup.string().trim().default("").max(2000, "Maksimal 2000 karakter"),

  // ── Rujukan ──
  patientId: requiredIhs("ID pasien", "subject"),
  patientDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),
  encounterId: requiredUuid("ID Encounter", "kunjungan tempat pemeriksaan"),
  serviceRequestId: optionalUuid("ID ServiceRequest"),
  specimenId: optionalUuid("ID Specimen"),

  // ── Pelaksana & waktu ──
  organizationId: optionalIhs("ID Organization"),
  practitionerId: requiredIhs("ID dokter", "performer wajib (Rule 10384)"),
  practitionerDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),
  effectiveAt: wallClock("Waktu pemeriksaan"),
  issuedSame: Yup.boolean().default(true),
  issuedAt: Yup.string()
    .default("")
    .when("issuedSame", {
      is: false,
      then: () => wallClock("Waktu terbit"),
    }),
});

export interface DiagnosticReportFormValues {
  diagnosticReportId: string;
  identifierValue: string;
  category: DrCategory;
  code: string;
  codeDisplay: string;
  status: DrStatus;
  results: { id: string }[];
  conclusion: string;
  patientId: string;
  patientDisplay: string;
  encounterId: string;
  serviceRequestId: string;
  specimenId: string;
  organizationId: string;
  practitionerId: string;
  practitionerDisplay: string;
  effectiveAt: string;
  issuedSame: boolean;
  issuedAt: string;
}

// ─────────────────────────────────────────────
// GET (ID, atau pasien / kunjungan)
// ─────────────────────────────────────────────

export const diagnosticReportGetSchema = Yup.object({
  diagnosticReportId: optionalUuid("ID DiagnosticReport"),
  patientId: optionalIhs("ID pasien"),
  encounterId: optionalUuid("ID Encounter"),
});

export interface DiagnosticReportGetValues {
  diagnosticReportId: string;
  patientId: string;
  encounterId: string;
}
