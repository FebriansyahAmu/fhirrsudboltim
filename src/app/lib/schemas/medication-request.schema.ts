/**
 * lib/schemas/medication-request.schema.ts
 *
 * Validasi form MedicationRequest (resep obat).
 * Referensi FHIR: https://www.hl7.org/fhir/medicationrequest.html
 *
 * Data SIMGOS (trigger `medication_request_before_update`): 100% `completed` +
 * `order` + kategori `outpatient`, prioritas routine/urgent (CITO), identifier
 * resep + item resep, dosis hanya teks + rute ATC (tanpa jadwal/dosis),
 * dispenseRequest hanya performer. Satu Sehat mewajibkan subject (Rule 10136).
 *
 * Waktu resep berupa jam dinding WITA ("YYYY-MM-DDTHH:mm"), diubah ke dateTime
 * ber-offset saat payload dirakit (lihat lib/datetime-wita.ts).
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** ID IHS (Patient / Practitioner): huruf, angka, strip. */
export const IHS_ID_REGEX = /^[A-Za-z0-9-]{1,64}$/;
/** Kode ICD-10, mis. A15.0 / I10. */
const ICD10_REGEX = /^[A-Z]\d{2}(?:\.\d{1,2})?$/;

export const MR_STATUSES = [
  "active",
  "on-hold",
  "completed",
  "cancelled",
  "stopped",
  "draft",
  "entered-in-error",
  "unknown",
] as const;
export type MrStatus = (typeof MR_STATUSES)[number];

export const MR_INTENTS = [
  "order",
  "original-order",
  "plan",
  "proposal",
  "reflex-order",
  "filler-order",
  "instance-order",
  "option",
] as const;
export type MrIntent = (typeof MR_INTENTS)[number];

export const MR_CATEGORIES = ["outpatient", "inpatient", "community", "discharge"] as const;
export type MrCategory = (typeof MR_CATEGORIES)[number];

export const MR_PRIORITIES = ["routine", "urgent", "asap", "stat"] as const;
export type MrPriority = (typeof MR_PRIORITIES)[number];

/** "" = tidak diisi. */
export const MR_COURSES = ["", "acute", "continuous", "seasonal"] as const;
export type MrCourse = (typeof MR_COURSES)[number];

export const PERIOD_UNITS = ["h", "d", "wk"] as const;
export type PeriodUnit = (typeof PERIOD_UNITS)[number];

/** "" = tanpa rute (mis. racikan). */
export const ROUTE_NONE = "";

/** "500" / "0,5" / "1.5" → angka; selain itu null. */
export function parseDecimal(v: string | undefined | null): number | null {
  const s = (v ?? "").trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(s)) return null;
  return Number(s.replace(",", "."));
}

/** Bilangan bulat positif ("3") → 3; selain itu null. */
export function parsePositiveInt(v: string | undefined | null): number | null {
  const s = (v ?? "").trim();
  if (!/^\d{1,4}$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

export const optionalUuid = (label: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("uuid", `${label} harus UUID (36 karakter)`, (v) => !v || UUID_REGEX.test(v));

export const optionalIhs = (label: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("ihs-id", `${label} hanya huruf, angka, dan strip`, (v) => !v || IHS_ID_REGEX.test(v));

/** Angka desimal > 0, wajib bila `flag` aktif. */
const decimalWhen = (flag: string, label: string) =>
  Yup.string()
    .default("")
    .when(flag, {
      is: true,
      then: () =>
        Yup.string()
          .trim()
          .required(`${label} wajib diisi`)
          .test("decimal", `${label} berupa angka, mis. 1 atau 0,5`, (v) => {
            const n = parseDecimal(v);
            return n !== null && n > 0;
          }),
    });

/** Bilangan bulat > 0, wajib bila `flag` aktif. */
const intWhen = (flag: string, label: string) =>
  Yup.string()
    .default("")
    .when(flag, {
      is: true,
      then: () =>
        Yup.string()
          .trim()
          .required(`${label} wajib diisi`)
          .test("int", `${label} berupa bilangan bulat ≥ 1`, (v) => parsePositiveInt(v) !== null),
    });

/**
 * Isian aturan pakai bersama (resep & penyerahan) — pasangan komponen
 * `DosageFields`. Jadwal/dosis hanya wajib bila switch-nya aktif.
 */
export const dosageFormFields = {
  route: Yup.string().default(ROUTE_NONE),
  dosageText: Yup.string().trim().default("").max(500, "Maksimal 500 karakter"),
  patientInstruction: Yup.string().trim().default("").max(500, "Maksimal 500 karakter"),
  timingSet: Yup.boolean().default(false),
  frequency: intWhen("timingSet", "Frekuensi"),
  period: intWhen("timingSet", "Periode"),
  periodUnit: Yup.string().oneOf(PERIOD_UNITS as unknown as string[], "Pilih satuan periode").required(),
  doseSet: Yup.boolean().default(false),
  doseValue: decimalWhen("doseSet", "Dosis"),
  doseUnit: Yup.string().default("TAB"),
};

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

export const medicationRequestFormSchema = Yup.object({
  medicationRequestId: optionalUuid("ID MedicationRequest"),

  // ── Resep ──
  prescriptionNo: Yup.string().trim().default("").max(64, "Maksimal 64 karakter"),
  itemNo: Yup.string().trim().default("").max(64, "Maksimal 64 karakter"),
  status: Yup.string()
    .oneOf(MR_STATUSES as unknown as string[], "Pilih status")
    .required("Pilih status"),
  intent: Yup.string()
    .oneOf(MR_INTENTS as unknown as string[], "Pilih intent")
    .required("Pilih intent"),
  category: Yup.string()
    .oneOf(MR_CATEGORIES as unknown as string[], "Pilih kategori")
    .required("Pilih kategori"),
  priority: Yup.string()
    .oneOf(MR_PRIORITIES as unknown as string[], "Pilih prioritas")
    .required("Pilih prioritas"),
  course: Yup.string()
    .default("")
    .oneOf(MR_COURSES as unknown as string[], "Pilihan tidak dikenal"),

  // ── Rujukan ──
  medicationId: Yup.string()
    .trim()
    .required("ID Medication wajib diisi — obat harus terkirim dulu")
    .matches(UUID_REGEX, "ID Medication harus UUID (36 karakter) dari Satu Sehat"),
  medicationDisplay: Yup.string().trim().default("").max(300, "Maksimal 300 karakter"),
  patientId: Yup.string()
    .trim()
    .required("ID pasien wajib diisi (Rule 10136)")
    .matches(IHS_ID_REGEX, "ID pasien hanya huruf, angka, dan strip"),
  patientDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),
  encounterId: Yup.string()
    .trim()
    .required("ID Encounter wajib diisi")
    .matches(UUID_REGEX, "ID Encounter harus UUID (36 karakter) dari Satu Sehat"),
  requesterId: Yup.string()
    .trim()
    .required("ID dokter peresep wajib diisi")
    .matches(IHS_ID_REGEX, "ID dokter hanya huruf, angka, dan strip"),
  requesterDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),
  authoredOn: Yup.string()
    .default("")
    .required("Waktu resep wajib diisi")
    .test("wall-clock", "Waktu resep tidak valid", (v) => parseWallClock(v) !== null),

  // ── Aturan pakai ──
  ...dosageFormFields,

  // ── Penyerahan ──
  dispenseSet: Yup.boolean().default(false),
  quantityValue: decimalWhen("dispenseSet", "Jumlah"),
  quantityUnit: Yup.string().default("TAB"),
  supplyDays: Yup.string()
    .trim()
    .default("")
    .test("int", "Lama pemakaian berupa bilangan bulat ≥ 1", (v) => !v || parsePositiveInt(v) !== null),

  // ── Alasan ──
  reasonSet: Yup.boolean().default(false),
  reasonCode: Yup.string()
    .default("")
    .when("reasonSet", {
      is: true,
      then: () =>
        Yup.string()
          .trim()
          .transform((v: string) => v.toUpperCase())
          .required("Kode ICD-10 wajib diisi")
          .matches(ICD10_REGEX, "Format ICD-10, mis. I10 atau A15.0"),
    }),
  reasonDisplay: Yup.string()
    .default("")
    .when("reasonSet", {
      is: true,
      then: () => Yup.string().trim().required("Nama diagnosis wajib diisi").max(200, "Maksimal 200 karakter"),
    }),
});

export interface MedicationRequestFormValues {
  medicationRequestId: string;
  prescriptionNo: string;
  itemNo: string;
  status: MrStatus;
  intent: MrIntent;
  category: MrCategory;
  priority: MrPriority;
  course: MrCourse;
  medicationId: string;
  medicationDisplay: string;
  patientId: string;
  patientDisplay: string;
  encounterId: string;
  requesterId: string;
  requesterDisplay: string;
  authoredOn: string;
  route: string;
  dosageText: string;
  patientInstruction: string;
  timingSet: boolean;
  frequency: string;
  period: string;
  periodUnit: PeriodUnit;
  doseSet: boolean;
  doseValue: string;
  doseUnit: string;
  dispenseSet: boolean;
  quantityValue: string;
  quantityUnit: string;
  supplyDays: string;
  reasonSet: boolean;
  reasonCode: string;
  reasonDisplay: string;
}

// ─────────────────────────────────────────────
// GET (ID, atau pasien / Encounter)
// ─────────────────────────────────────────────

export const medicationRequestGetSchema = Yup.object({
  medicationRequestId: optionalUuid("ID MedicationRequest"),
  patientId: optionalIhs("ID pasien"),
  encounterId: optionalUuid("ID Encounter"),
});

export interface MedicationRequestGetValues {
  medicationRequestId: string;
  patientId: string;
  encounterId: string;
}
