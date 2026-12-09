/**
 * lib/schemas/medication-statement.schema.ts
 *
 * Validasi form MedicationStatement (riwayat pemakaian obat).
 * Referensi FHIR: https://www.hl7.org/fhir/medicationstatement.html
 *
 * Data SIMGOS (trigger `medication_statement_before_insert/_update`): 100%
 * `completed` + kategori `outpatient`, obat (Medication) & Encounter (context)
 * wajib, waktu pakai = waktu dicatat (tgl. keluar kunjungan), sumber informasi
 * = pasien, aturan pakai berupa teks + jadwal dari signa (tanpa dosis/rute).
 *
 * Waktu pakai/dicatat berupa jam dinding WITA ("YYYY-MM-DDTHH:mm"), diubah ke
 * dateTime ber-offset saat payload dirakit (lib/datetime-wita.ts).
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";
import {
  IHS_ID_REGEX,
  UUID_REGEX,
  dosageFormFields,
  optionalIhs,
  optionalUuid,
  type PeriodUnit,
} from "./medication-request.schema";

export const MS_STATUSES = [
  "active",
  "completed",
  "intended",
  "on-hold",
  "stopped",
  "not-taken",
  "entered-in-error",
  "unknown",
] as const;
export type MsStatus = (typeof MS_STATUSES)[number];

export const MS_CATEGORIES = ["outpatient", "inpatient", "community", "patientspecified"] as const;
export type MsCategory = (typeof MS_CATEGORIES)[number];

/** Sumber informasi: pasien sendiri (seperti SIMGOS) atau tenaga kesehatan. */
export const MS_SOURCES = ["patient", "practitioner"] as const;
export type MsSource = (typeof MS_SOURCES)[number];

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

export const medicationStatementFormSchema = Yup.object({
  medicationStatementId: optionalUuid("ID MedicationStatement"),

  // ── Rujukan ──
  medicationId: requiredUuid("ID Medication", "obat harus terkirim dulu"),
  medicationDisplay: Yup.string().trim().default("").max(300, "Maksimal 300 karakter"),
  patientId: requiredIhs("ID pasien", "subject"),
  patientDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),
  encounterId: requiredUuid("ID Encounter", "context kunjungan"),

  // ── Pernyataan ──
  status: Yup.string()
    .oneOf(MS_STATUSES as unknown as string[], "Pilih status")
    .required("Pilih status"),
  category: Yup.string()
    .oneOf(MS_CATEGORIES as unknown as string[], "Pilih kategori")
    .required("Pilih kategori"),
  effectiveAt: wallClock("Waktu pakai"),
  assertedSame: Yup.boolean().default(true),
  assertedAt: Yup.string()
    .default("")
    .when("assertedSame", { is: false, then: () => wallClock("Waktu dicatat") }),
  source: Yup.string()
    .oneOf(MS_SOURCES as unknown as string[], "Pilih sumber informasi")
    .required("Pilih sumber informasi"),
  sourcePractitionerId: Yup.string()
    .trim()
    .default("")
    .when("source", {
      is: "practitioner",
      then: () => requiredIhs("ID tenaga kesehatan", "sumber informasi"),
    }),

  // ── Aturan pakai ──
  ...dosageFormFields,
});

export interface MedicationStatementFormValues {
  medicationStatementId: string;
  medicationId: string;
  medicationDisplay: string;
  patientId: string;
  patientDisplay: string;
  encounterId: string;
  status: MsStatus;
  category: MsCategory;
  effectiveAt: string;
  assertedSame: boolean;
  assertedAt: string;
  source: MsSource;
  sourcePractitionerId: string;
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
}

// ─────────────────────────────────────────────
// GET (ID, atau pasien / Encounter)
// ─────────────────────────────────────────────

export const medicationStatementGetSchema = Yup.object({
  medicationStatementId: optionalUuid("ID MedicationStatement"),
  patientId: optionalIhs("ID pasien"),
  encounterId: optionalUuid("ID Encounter"),
});

export interface MedicationStatementGetValues {
  medicationStatementId: string;
  patientId: string;
  encounterId: string;
}
