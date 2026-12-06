/**
 * lib/schemas/condition.schema.ts
 *
 * Yup validation schema untuk form Condition.
 * Pola konsisten dengan specimen.schema.ts & allergy-intolerance.schema.ts.
 *
 * Referensi FHIR: https://www.hl7.org/fhir/condition.html
 * Contoh payload: Postman "00. FHIR Resource - Contoh Penggunaan" → Condition.
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Kode ICD-10: huruf + 2 angka, subkategori opsional ("E11", "K35.8", "S72.00"). */
const ICD10_REGEX = /^[A-Z][0-9]{2}(\.[0-9A-Z]{1,4})?$/;
/** Konsep SNOMED CT: 6–18 digit. */
const SNOMED_REGEX = /^[0-9]{6,18}$/;

/** Jam dinding WITA "YYYY-MM-DDTHH:mm" dari DateTimeField — wajib bila waktu disertakan. */
const optionalWallClock = (label: string) =>
  Yup.string()
    .default("")
    .when("withTime", {
      is: true,
      then: (s) =>
        s
          .required(`${label} wajib diisi`)
          .test("wall-clock", `${label} tidak valid`, (v) => parseWallClock(v) !== null),
    });

const optionalUuid = (label: string) =>
  Yup.string()
    .optional()
    .default(undefined)
    .test(`uuid-if-present-${label}`, `${label} harus dalam format UUID`, (v) => {
      if (!v) return true;
      return UUID_REGEX.test(v);
    })
    .trim();

// ─────────────────────────────────────────────
// Schema: POST / PUT / PATCH
// ─────────────────────────────────────────────

export const conditionFormSchema = Yup.object({
  // Identifikasi resource (hanya untuk PUT/PATCH)
  conditionId: optionalUuid("Condition ID"),

  // Status klinis
  clinicalStatusCode: Yup.string()
    .oneOf(
      ["active", "recurrence", "relapse", "inactive", "remission", "resolved"],
      "Status klinis tidak valid",
    )
    .required("Status klinis wajib dipilih"),

  // Kategori
  categoryCode: Yup.string()
    .oneOf(
      ["encounter-diagnosis", "problem-list-item"],
      "Kategori tidak valid",
    )
    .required("Kategori wajib dipilih"),

  // Sistem kode diagnosis
  codeSystem: Yup.string()
    .oneOf(["icd-10", "snomed"], "Sistem kode tidak valid")
    .required("Sistem kode wajib dipilih"),

  codeValue: Yup.string()
    .trim()
    .required("Kode diagnosis wajib diisi")
    .when("codeSystem", {
      is: "snomed",
      then: (s) => s.matches(SNOMED_REGEX, "Kode SNOMED CT berupa 6–18 digit angka"),
      otherwise: (s) =>
        s.matches(ICD10_REGEX, "Format ICD-10: huruf + 2 angka, subkategori setelah titik (mis. K35.8)"),
    }),

  codeDisplay: Yup.string()
    .required("Nama diagnosis wajib diisi")
    .max(300, "Nama diagnosis maksimal 300 karakter")
    .trim(),

  // Referensi Pasien
  subjectPatientId: Yup.string().required("Pasien wajib diisi").trim(),
  subjectDisplay: Yup.string()
    .required("Nama pasien wajib diisi")
    .max(200, "Nama pasien maksimal 200 karakter")
    .trim(),

  // Referensi Encounter — Condition dikirim dalam konteks kunjungan
  encounterId: Yup.string().required("Kunjungan wajib diisi").trim(),
  encounterDisplay: Yup.string()
    .optional()
    .default(undefined)
    .max(300, "Keterangan kunjungan maksimal 300 karakter")
    .trim(),

  // Waktu (opsional) — onsetDateTime & recordedDate, jam dinding WITA.
  withTime: Yup.boolean().default(false),
  onsetDateTime: optionalWallClock("Waktu mulai"),
  recordedDate: optionalWallClock("Waktu dicatat").when(["withTime", "onsetDateTime"], {
    is: (withTime: boolean, onset: string) => withTime && parseWallClock(onset) !== null,
    then: (s) =>
      s.test(
        "after-onset",
        "Waktu dicatat tidak boleh sebelum waktu mulai",
        // Format sama & zona sama → urutan string = urutan waktu.
        function (v) {
          return !v || v >= (this.parent as { onsetDateTime: string }).onsetDateTime;
        },
      ),
  }),
});

export type ConditionFormValues = {
  conditionId?: string;
  clinicalStatusCode:
    | "active"
    | "recurrence"
    | "relapse"
    | "inactive"
    | "remission"
    | "resolved";
  categoryCode: "encounter-diagnosis" | "problem-list-item";
  codeSystem: "icd-10" | "snomed";
  codeValue: string;
  codeDisplay: string;
  subjectPatientId: string;
  subjectDisplay: string;
  encounterId: string;
  encounterDisplay?: string;
  /** Sertakan onsetDateTime & recordedDate di payload. */
  withTime: boolean;
  onsetDateTime: string;
  recordedDate: string;
};

// ─────────────────────────────────────────────
// Schema: GET (parameter query saja)
// ─────────────────────────────────────────────

export const conditionGetSchema = Yup.object({
  /** ID spesifik — jika diisi, filter lain diabaikan */
  conditionId: optionalUuid("Condition ID").default(undefined),

  /** Filter berdasarkan Patient (subject) */
  patientId: Yup.string().optional().default(undefined).trim(),

  /** Filter berdasarkan Encounter */
  encounterId: Yup.string().optional().default(undefined).trim(),
});

export type ConditionGetValues = {
  conditionId?: string;
  patientId?: string;
  encounterId?: string;
};
