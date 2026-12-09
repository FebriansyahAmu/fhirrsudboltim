/**
 * lib/schemas/allergy-intolerance.schema.ts
 *
 * Validasi form AllergyIntolerance (alergi pasien).
 * Referensi FHIR: https://www.hl7.org/fhir/allergyintolerance.html
 *
 * Data SIMGOS (trigger `allergy_intolerance_before_insert/_update`): status
 * klinis/verifikasi selalu active/confirmed, identifier `allergy/{org}` =
 * refId riwayat alergi, kode SNOMED (makanan/lingkungan/"tidak ada alergi")
 * atau KFA (obat), kategori dari JENIS (kosong → ditolak Rule 10075), pasien,
 * Encounter (Rule 10374), waktu dicatat, dan pencatat (Practitioner) wajib.
 *
 * Waktu dicatat berupa jam dinding WITA ("YYYY-MM-DDTHH:mm"), diubah ke
 * dateTime ber-offset saat payload dirakit (lib/datetime-wita.ts).
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";
import { IHS_ID_REGEX, UUID_REGEX, optionalIhs, optionalUuid } from "./medication-request.schema";

export const AI_CATEGORIES = ["medication", "food", "environment", "biologic"] as const;
export type AiCategory = (typeof AI_CATEGORIES)[number];

export const AI_CLINICAL = ["active", "inactive", "resolved"] as const;
export type AiClinical = (typeof AI_CLINICAL)[number];

export const AI_VERIFICATION = ["unconfirmed", "confirmed", "refuted", "entered-in-error"] as const;
export type AiVerification = (typeof AI_VERIFICATION)[number];

/** Sistem kode alergen: SNOMED CT (makanan, lingkungan, "tidak ada alergi") atau KFA (obat). */
export const AI_CODE_SYSTEMS = ["snomed", "kfa"] as const;
export type AiCodeSystem = (typeof AI_CODE_SYSTEMS)[number];

/** Kode SNOMED CT / KFA: angka saja. */
const CODE_REGEX = /^\d{5,18}$/;
/** Identifier lokal (SIMGOS: refId riwayat alergi). */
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

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

export const allergyIntoleranceFormSchema = Yup.object({
  allergyIntoleranceId: optionalUuid("ID AllergyIntolerance"),
  identifierValue: Yup.string()
    .trim()
    .required("Nomor identifier wajib diisi — nomor riwayat alergi di SIMGOS")
    .matches(LOCAL_ID_REGEX, "Hanya huruf, angka, titik, strip, dan garis bawah"),

  // ── Alergen ──
  category: Yup.string()
    .oneOf(AI_CATEGORIES as unknown as string[], "Pilih kategori — tanpa kategori ditolak (Rule 10075)")
    .required("Pilih kategori — tanpa kategori ditolak (Rule 10075)"),
  codeSystem: Yup.string()
    .oneOf(AI_CODE_SYSTEMS as unknown as string[], "Pilih sistem kode")
    .required("Pilih sistem kode"),
  code: Yup.string().trim().required("Kode alergen wajib diisi").matches(CODE_REGEX, "Kode hanya angka (5–18 digit)"),
  codeDisplay: Yup.string().trim().required("Nama alergen wajib diisi").max(200, "Maksimal 200 karakter"),
  codeText: Yup.string().trim().default("").max(500, "Maksimal 500 karakter"),

  // ── Status ──
  clinicalStatus: Yup.string()
    .oneOf(AI_CLINICAL as unknown as string[], "Pilih status klinis")
    .required("Pilih status klinis"),
  verificationStatus: Yup.string()
    .oneOf(AI_VERIFICATION as unknown as string[], "Pilih status verifikasi")
    .required("Pilih status verifikasi"),

  // ── Rujukan & pencatatan ──
  patientId: requiredIhs("ID pasien", "patient"),
  patientDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),
  encounterId: requiredUuid("ID Encounter", "wajib Satu Sehat (Rule 10374)"),
  recordedAt: Yup.string()
    .default("")
    .required("Waktu dicatat wajib diisi")
    .test("wall-clock", "Waktu dicatat tidak valid", (v) => parseWallClock(v) !== null),
  recorderId: requiredIhs("ID pencatat", "Practitioner yang mencatat"),
});

export interface AllergyIntoleranceFormValues {
  allergyIntoleranceId: string;
  identifierValue: string;
  category: AiCategory;
  codeSystem: AiCodeSystem;
  code: string;
  codeDisplay: string;
  codeText: string;
  clinicalStatus: AiClinical;
  verificationStatus: AiVerification;
  patientId: string;
  patientDisplay: string;
  encounterId: string;
  recordedAt: string;
  recorderId: string;
}

// ─────────────────────────────────────────────
// GET (ID, atau pasien + saringan)
// ─────────────────────────────────────────────

export const allergyIntoleranceGetSchema = Yup.object({
  allergyIntoleranceId: optionalUuid("ID AllergyIntolerance"),
  patientId: optionalIhs("ID pasien"),
  clinicalStatus: Yup.string().default(""),
  category: Yup.string().default(""),
});

export interface AllergyIntoleranceGetValues {
  allergyIntoleranceId: string;
  patientId: string;
  /** "" = semua. */
  clinicalStatus: "" | AiClinical;
  category: "" | AiCategory;
}
