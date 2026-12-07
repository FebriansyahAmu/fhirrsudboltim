/**
 * lib/schemas/procedure.schema.ts
 *
 * Validasi form Procedure (Kirim manual).
 * Referensi FHIR: https://www.hl7.org/fhir/procedure.html
 * Contoh payload: Postman "00. FHIR Resource - Contoh Penggunaan" →
 *   Resource → Procedure.
 *
 * Waktu berupa jam dinding WITA ("YYYY-MM-DDTHH:mm"), diubah ke dateTime
 * ber-offset saat payload dirakit (lihat lib/datetime-wita.ts).
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** ID IHS (Patient / Practitioner): huruf, angka, strip. */
const IHS_ID_REGEX = /^[A-Za-z0-9-]{1,64}$/;
/** ICD-9-CM prosedur: 2 angka, opsional titik + 1–2 angka (mis. 87, 99.1, 87.44). */
const ICD9CM_REGEX = /^\d{2}(\.\d{1,2})?$/;
/** ICD-10: huruf kapital + 2 angka, opsional titik + 1–2 angka (mis. I10, A15.0). */
const ICD10_REGEX = /^[A-Z]\d{2}(\.\d{1,2})?$/;
/** SNOMED CT: 6–18 digit. */
const SNOMED_REGEX = /^\d{6,18}$/;

export const PROCEDURE_STATUSES = [
  "preparation",
  "in-progress",
  "not-done",
  "on-hold",
  "stopped",
  "completed",
  "entered-in-error",
  "unknown",
] as const;
export type ProcedureStatusCode = (typeof PROCEDURE_STATUSES)[number];

/** Value set FHIR R4 procedure-category (SNOMED CT). */
export const PROCEDURE_CATEGORY_CODES = [
  "103693007",
  "387713003",
  "409063005",
  "409073007",
  "24642003",
  "410606002",
] as const;
export type ProcedureCategoryCode = (typeof PROCEDURE_CATEGORY_CODES)[number];

const optionalUuid = (label: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("uuid", `${label} harus UUID (36 karakter)`, (v) => !v || UUID_REGEX.test(v));

const optionalIhsId = (message: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("ihs-id", message, (v) => !v || IHS_ID_REGEX.test(v));

const wallClock = (label: string) =>
  Yup.string()
    .default("")
    .test("wall-clock", `${label} tidak valid`, (v) => parseWallClock(v) !== null);

/**
 * Pasangan kode + nama yang opsional: keduanya kosong, atau keduanya terisi.
 * `pair` = nama field pasangannya.
 */
const pairedCode = (regex: RegExp, format: string, displayField: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("format", format, (v) => !v || regex.test(v))
    .test("pair", "Isi kodenya juga, atau kosongkan namanya", function (v) {
      return !!v || !String(this.parent[displayField] ?? "").trim();
    });
const pairedDisplay = (codeField: string) =>
  Yup.string()
    .trim()
    .default("")
    .max(300, "Maksimal 300 karakter")
    .test("pair", "Isi namanya juga, atau kosongkan kodenya", function (v) {
      return !!v || !String(this.parent[codeField] ?? "").trim();
    });

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

export const procedureFormSchema = Yup.object({
  procedureId: optionalUuid("ID Procedure"),
  status: Yup.string()
    .oneOf(PROCEDURE_STATUSES as unknown as string[], "Pilih status")
    .required("Pilih status"),
  categoryCode: Yup.string()
    .oneOf(PROCEDURE_CATEGORY_CODES as unknown as string[], "Pilih kategori")
    .required("Pilih kategori"),
  codeSystem: Yup.string().oneOf(["icd-9-cm", "snomed"], "Pilih sistem kode").required("Pilih sistem kode"),
  codeValue: Yup.string()
    .trim()
    .required("Kode tindakan wajib diisi")
    .test("code-format", function (v) {
      if (!v) return true;
      const icd = this.parent.codeSystem === "icd-9-cm";
      if (icd ? ICD9CM_REGEX.test(v) : SNOMED_REGEX.test(v)) return true;
      return this.createError({
        message: icd ? "Format ICD-9-CM: 2 angka, opsional .1–2 angka, mis. 87.44" : "Kode SNOMED CT berupa 6–18 digit",
      });
    }),
  codeDisplay: Yup.string()
    .trim()
    .required("Nama tindakan wajib diisi")
    .max(300, "Nama tindakan maksimal 300 karakter"),

  performedSet: Yup.boolean().default(true),
  performedStart: Yup.string()
    .default("")
    .when("performedSet", {
      is: true,
      then: () => wallClock("Waktu mulai").required("Waktu mulai wajib diisi"),
    }),
  performedEndSet: Yup.boolean().default(false),
  performedEnd: Yup.string()
    .default("")
    .when(["performedSet", "performedEndSet"], {
      is: (set: boolean, endSet: boolean) => set && endSet,
      then: () =>
        wallClock("Waktu selesai")
          .required("Waktu selesai wajib diisi")
          .test("after-start", "Waktu selesai tidak boleh sebelum waktu mulai", function (v) {
            const start = this.parent.performedStart as string;
            // Format jam dinding sama panjang → urutan string = urutan waktu.
            return !v || !parseWallClock(start) || v >= start;
          }),
    }),

  reasonCode: pairedCode(ICD10_REGEX, "Format ICD-10: huruf kapital + 2 angka, mis. I10 atau A15.0", "reasonDisplay"),
  reasonDisplay: pairedDisplay("reasonCode"),
  bodySiteCode: pairedCode(SNOMED_REGEX, "Kode SNOMED CT berupa 6–18 digit", "bodySiteDisplay"),
  bodySiteDisplay: pairedDisplay("bodySiteCode"),

  subjectPatientId: Yup.string()
    .trim()
    .required("ID pasien wajib diisi")
    .matches(IHS_ID_REGEX, "ID pasien hanya huruf, angka, dan strip"),
  subjectDisplay: Yup.string().trim().default("").max(200, "Nama pasien maksimal 200 karakter"),
  encounterId: Yup.string()
    .trim()
    .required("Kunjungan wajib diisi")
    .matches(UUID_REGEX, "ID kunjungan harus UUID (36 karakter)"),
  performerId: optionalIhsId("ID nakes hanya huruf, angka, dan strip"),
  performerDisplay: Yup.string()
    .trim()
    .default("")
    .max(200, "Nama pelaksana maksimal 200 karakter")
    .test("needs-id", "Isi ID pelaksana, atau kosongkan namanya", function (v) {
      return !v || !!String(this.parent.performerId ?? "").trim();
    }),
  note: Yup.string().trim().default("").max(1000, "Catatan maksimal 1.000 karakter"),
});

export interface ProcedureFormValues {
  procedureId: string;
  status: ProcedureStatusCode;
  categoryCode: ProcedureCategoryCode;
  codeSystem: "icd-9-cm" | "snomed";
  codeValue: string;
  codeDisplay: string;
  performedSet: boolean;
  performedStart: string;
  performedEndSet: boolean;
  performedEnd: string;
  reasonCode: string;
  reasonDisplay: string;
  bodySiteCode: string;
  bodySiteDisplay: string;
  subjectPatientId: string;
  subjectDisplay: string;
  encounterId: string;
  performerId: string;
  performerDisplay: string;
  note: string;
}

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

export const procedureGetSchema = Yup.object({
  procedureId: optionalUuid("ID Procedure"),
  patientId: optionalIhsId("ID pasien hanya huruf, angka, dan strip"),
  encounterId: optionalUuid("ID kunjungan"),
});

export interface ProcedureGetValues {
  procedureId: string;
  patientId: string;
  encounterId: string;
}
