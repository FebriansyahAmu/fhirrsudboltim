/**
 * lib/schemas/observation.schema.ts
 *
 * Validasi form Observation (Kirim manual).
 * Referensi FHIR: https://www.hl7.org/fhir/observation.html
 * Contoh payload: Postman "00. FHIR Resource - Contoh Penggunaan" →
 *   Resource → Observation - TTV.
 *
 * Waktu berupa jam dinding WITA ("YYYY-MM-DDTHH:mm"), diubah ke dateTime
 * ber-offset saat payload dirakit (lihat lib/datetime-wita.ts).
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** ID IHS (Patient / Practitioner): huruf, angka, strip. */
const IHS_ID_REGEX = /^[A-Za-z0-9-]{1,64}$/;
/** LOINC: angka + digit cek, mis. 8867-4. */
const LOINC_REGEX = /^\d{1,7}-\d$/;
/** SNOMED CT: 6–18 digit. */
const SNOMED_REGEX = /^\d{6,18}$/;
/** Angka desimal; koma atau titik sebagai pemisah. */
const DECIMAL_REGEX = /^-?\d+([.,]\d+)?$/;

export const OBSERVATION_STATUSES = [
  "registered",
  "preliminary",
  "final",
  "amended",
  "corrected",
  "cancelled",
  "entered-in-error",
  "unknown",
] as const;
export type ObservationStatusCode = (typeof OBSERVATION_STATUSES)[number];

export const OBSERVATION_CATEGORY_CODES = [
  "vital-signs",
  "laboratory",
  "exam",
  "survey",
  "social-history",
  "imaging",
  "procedure",
  "therapy",
  "activity",
] as const;
export type ObservationCategoryCode = (typeof OBSERVATION_CATEGORY_CODES)[number];

const optionalUuid = (label: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("uuid", `${label} harus UUID (36 karakter)`, (v) => !v || UUID_REGEX.test(v));

const wallClock = (label: string) =>
  Yup.string()
    .default("")
    .test("wall-clock", `${label} tidak valid`, (v) => parseWallClock(v) !== null);

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

export const observationFormSchema = Yup.object({
  observationId: optionalUuid("ID Observation"),
  status: Yup.string()
    .oneOf(OBSERVATION_STATUSES as unknown as string[], "Pilih status")
    .required("Pilih status"),
  categoryCode: Yup.string()
    .oneOf(OBSERVATION_CATEGORY_CODES as unknown as string[], "Pilih kategori")
    .required("Pilih kategori"),
  codeSystem: Yup.string().oneOf(["loinc", "snomed"], "Pilih sistem kode").required("Pilih sistem kode"),
  codeValue: Yup.string()
    .trim()
    .required("Kode observasi wajib diisi")
    .test("code-format", function (v) {
      if (!v) return true;
      const loinc = this.parent.codeSystem === "loinc";
      if (loinc ? LOINC_REGEX.test(v) : SNOMED_REGEX.test(v)) return true;
      return this.createError({
        message: loinc ? "Format LOINC: angka-digit cek, mis. 8867-4" : "Kode SNOMED CT berupa 6–18 digit",
      });
    }),
  codeDisplay: Yup.string()
    .trim()
    .required("Nama observasi wajib diisi")
    .max(300, "Nama observasi maksimal 300 karakter"),

  valueType: Yup.string().oneOf(["quantity", "string"]).required(),
  valueNumber: Yup.string()
    .trim()
    .default("")
    .when("valueType", {
      is: "quantity",
      then: (s) => s.required("Nilai wajib diisi").matches(DECIMAL_REGEX, "Nilai harus angka, mis. 80 atau 36,5"),
    }),
  valueUnit: Yup.string()
    .trim()
    .default("")
    .max(50, "Satuan maksimal 50 karakter")
    .when("valueType", { is: "quantity", then: (s) => s.required("Satuan wajib diisi") }),
  valueUcumCode: Yup.string()
    .trim()
    .default("")
    .max(50, "Kode UCUM maksimal 50 karakter")
    .when("valueType", { is: "quantity", then: (s) => s.required("Kode UCUM wajib diisi") }),
  valueString: Yup.string()
    .trim()
    .default("")
    .max(1000, "Teks hasil maksimal 1.000 karakter")
    .when("valueType", { is: "string", then: (s) => s.required("Teks hasil wajib diisi") }),

  effectiveDateTime: wallClock("Waktu periksa").required("Waktu periksa wajib diisi"),
  issuedSame: Yup.boolean().default(true),
  issued: Yup.string()
    .default("")
    .when("issuedSame", {
      is: false,
      then: () =>
        wallClock("Waktu hasil")
          .required("Waktu hasil wajib diisi")
          .test("after-effective", "Waktu hasil tidak boleh sebelum waktu periksa", function (v) {
            const eff = this.parent.effectiveDateTime as string;
            // Format jam dinding sama panjang → urutan string = urutan waktu.
            return !v || !parseWallClock(eff) || v >= eff;
          }),
    }),

  subjectPatientId: Yup.string()
    .trim()
    .required("ID pasien wajib diisi")
    .matches(IHS_ID_REGEX, "ID pasien hanya huruf, angka, dan strip"),
  subjectDisplay: Yup.string().trim().default("").max(200, "Nama pasien maksimal 200 karakter"),
  encounterId: Yup.string()
    .trim()
    .required("Kunjungan wajib diisi")
    .matches(UUID_REGEX, "ID kunjungan harus UUID (36 karakter)"),
  performerId: Yup.string()
    .trim()
    .default("")
    .test("ihs-id", "ID nakes hanya huruf, angka, dan strip", (v) => !v || IHS_ID_REGEX.test(v)),
});

export interface ObservationFormValues {
  observationId: string;
  status: ObservationStatusCode;
  categoryCode: ObservationCategoryCode;
  codeSystem: "loinc" | "snomed";
  codeValue: string;
  codeDisplay: string;
  valueType: "quantity" | "string";
  valueNumber: string;
  valueUnit: string;
  valueUcumCode: string;
  valueString: string;
  effectiveDateTime: string;
  issuedSame: boolean;
  issued: string;
  subjectPatientId: string;
  subjectDisplay: string;
  encounterId: string;
  performerId: string;
}

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

export const observationGetSchema = Yup.object({
  observationId: optionalUuid("ID Observation"),
  patientId: Yup.string()
    .trim()
    .default("")
    .test("ihs-id", "ID pasien hanya huruf, angka, dan strip", (v) => !v || IHS_ID_REGEX.test(v)),
  encounterId: optionalUuid("ID kunjungan"),
  basedOnId: optionalUuid("ID ServiceRequest"),
});

export interface ObservationGetValues {
  observationId: string;
  patientId: string;
  encounterId: string;
  basedOnId: string;
}
