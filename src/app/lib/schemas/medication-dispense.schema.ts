/**
 * lib/schemas/medication-dispense.schema.ts
 *
 * Validasi form MedicationDispense (penyerahan obat).
 * Referensi FHIR: https://www.hl7.org/fhir/medicationdispense.html
 *
 * Data SIMGOS (trigger `medication_dispanse_before_update`): 100% `completed`
 * + kategori `outpatient`, apoteker (performer), lokasi depo farmasi, jumlah +
 * satuan BZA, lama pakai (daysSupply), jadwal & dosis dari signa, dan resep
 * (authorizingPrescription — wajib, Rule 10393). Satuan tanpa sistem ditolak
 * (Rule 10050 jumlah / 10357 dosis) → form selalu memakai satuan bersistem.
 *
 * Waktu disiapkan/diserahkan berupa jam dinding WITA ("YYYY-MM-DDTHH:mm"),
 * diubah ke dateTime ber-offset saat payload dirakit (lib/datetime-wita.ts).
 */

import * as Yup from "yup";
import { parseWallClock, toWallClock } from "@/app/lib/datetime-wita";
import {
  IHS_ID_REGEX,
  UUID_REGEX,
  dosageFormFields,
  optionalIhs,
  optionalUuid,
  parseDecimal,
  parsePositiveInt,
  type PeriodUnit,
} from "./medication-request.schema";

export const MD_STATUSES = [
  "preparation",
  "in-progress",
  "cancelled",
  "on-hold",
  "completed",
  "entered-in-error",
  "stopped",
  "declined",
  "unknown",
] as const;
export type MdStatus = (typeof MD_STATUSES)[number];

export const MD_CATEGORIES = ["outpatient", "inpatient", "community", "discharge"] as const;
export type MdCategory = (typeof MD_CATEGORIES)[number];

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

export const medicationDispenseFormSchema = Yup.object({
  medicationDispenseId: optionalUuid("ID MedicationDispense"),

  // ── Identifikasi ──
  prescriptionNo: Yup.string().trim().default("").max(64, "Maksimal 64 karakter"),
  itemNo: Yup.string().trim().default("").max(64, "Maksimal 64 karakter"),

  // ── Rujukan ──
  medicationId: requiredUuid("ID Medication", "obat penyerahan harus terkirim dulu"),
  medicationDisplay: Yup.string().trim().default("").max(300, "Maksimal 300 karakter"),
  patientId: requiredIhs("ID pasien", "subject"),
  patientDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),
  encounterId: requiredUuid("ID Encounter", "context kunjungan"),
  requestId: requiredUuid("ID MedicationRequest", "resep wajib (Rule 10393)"),

  // ── Penyerahan ──
  performerId: requiredIhs("ID apoteker", "performer"),
  performerDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),
  locationId: optionalUuid("ID lokasi"),
  locationDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),
  status: Yup.string()
    .oneOf(MD_STATUSES as unknown as string[], "Pilih status")
    .required("Pilih status"),
  category: Yup.string()
    .oneOf(MD_CATEGORIES as unknown as string[], "Pilih kategori")
    .required("Pilih kategori"),
  whenPrepared: wallClock("Waktu disiapkan"),
  handedSame: Yup.boolean().default(true),
  whenHandedOver: Yup.string()
    .default("")
    .when("handedSame", {
      is: false,
      then: () =>
        wallClock("Waktu diserahkan").test(
          "after-prepared",
          "Waktu diserahkan tidak boleh sebelum waktu disiapkan",
          function (v) {
            const prepared = parseWallClock(this.parent.whenPrepared);
            const handed = parseWallClock(v);
            // "YYYY-MM-DDTHH:mm" ternormalisasi → urutan leksikal = urutan waktu.
            return !prepared || !handed || toWallClock(handed) >= toWallClock(prepared);
          },
        ),
    }),
  quantityValue: Yup.string()
    .trim()
    .required("Jumlah wajib diisi")
    .test("decimal", "Jumlah berupa angka, mis. 10 atau 0,5", (v) => {
      const n = parseDecimal(v);
      return n !== null && n > 0;
    }),
  quantityUnit: Yup.string().required("Pilih satuan jumlah"),
  supplyDays: Yup.string()
    .trim()
    .default("")
    .test("int", "Lama pemakaian berupa bilangan bulat ≥ 1", (v) => !v || parsePositiveInt(v) !== null),

  // ── Aturan pakai ──
  ...dosageFormFields,
});

export interface MedicationDispenseFormValues {
  medicationDispenseId: string;
  prescriptionNo: string;
  itemNo: string;
  medicationId: string;
  medicationDisplay: string;
  patientId: string;
  patientDisplay: string;
  encounterId: string;
  requestId: string;
  performerId: string;
  performerDisplay: string;
  locationId: string;
  locationDisplay: string;
  status: MdStatus;
  category: MdCategory;
  whenPrepared: string;
  handedSame: boolean;
  whenHandedOver: string;
  quantityValue: string;
  quantityUnit: string;
  supplyDays: string;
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
// GET (ID, atau pasien / resep)
// ─────────────────────────────────────────────

export const medicationDispenseGetSchema = Yup.object({
  medicationDispenseId: optionalUuid("ID MedicationDispense"),
  patientId: optionalIhs("ID pasien"),
  requestId: optionalUuid("ID MedicationRequest"),
});

export interface MedicationDispenseGetValues {
  medicationDispenseId: string;
  patientId: string;
  requestId: string;
}
