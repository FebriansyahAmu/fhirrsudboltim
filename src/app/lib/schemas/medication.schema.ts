/**
 * lib/schemas/medication.schema.ts
 *
 * Validasi form Medication (definisi obat / KFA).
 * Referensi FHIR: https://www.hl7.org/fhir/medication.html
 *
 * Data SIMGOS: 100% `active`, kode obat KFA produk (93…), bentuk sediaan
 * BSxxx, extension MedicationType NC (racikan SD/EP sangat jarang), batch &
 * pabrik tidak pernah diisi. Galat kiriman terbanyak: kode tanpa sistem KFA
 * (Rule 10027 / 10030) dan kode KFA tak dikenal (Rule 10024).
 */

import * as Yup from "yup";

export const MED_STATUSES = ["active", "inactive", "entered-in-error"] as const;
export type MedStatus = (typeof MED_STATUSES)[number];
export const MED_TYPES = ["NC", "SD", "EP"] as const;
export type MedType = (typeof MED_TYPES)[number];
/** Pilihan bentuk: isi kode sendiri / tanpa bentuk sediaan. */
export const FORM_CUSTOM = "custom";
export const FORM_NONE = "none";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Kode KFA: angka (produk 93…, bahan 91…). */
const KFA_REGEX = /^\d{5,12}$/;
/** Kode bentuk sediaan Satu Sehat, mis. BS066. */
const FORM_REGEX = /^BS\d{3}$/;
/** ID Organization Satu Sehat: huruf, angka, strip. */
const IHS_ID_REGEX = /^[A-Za-z0-9-]{1,64}$/;
/** Angka positif, desimal boleh dengan koma atau titik. */
const DECIMAL_REGEX = /^\d+(?:[.,]\d+)?$/;

/** "2,5" / "2.5" → 2.5; selain angka desimal → null. */
export const parseDecimal = (v: string | null | undefined): number | null => {
  const s = (v ?? "").trim();
  return DECIMAL_REGEX.test(s) ? Number(s.replace(",", ".")) : null;
};

const positive = (label: string) =>
  Yup.string()
    .trim()
    .default("")
    .required(`${label} wajib diisi`)
    .test("positive", `${label} harus angka lebih dari 0`, (v) => {
      const n = parseDecimal(v);
      return n !== null && n > 0;
    });

const ingredientSchema = Yup.object({
  kfaCode: Yup.string().trim().required("Kode KFA bahan wajib diisi").matches(KFA_REGEX, "Kode KFA berupa angka (5–12 digit)"),
  kfaDisplay: Yup.string().trim().required("Nama bahan wajib diisi").max(200, "Maksimal 200 karakter"),
  isActive: Yup.boolean().default(true),
  strengthSet: Yup.boolean().default(true),
  numValue: Yup.string()
    .default("")
    .when("strengthSet", { is: true, then: () => positive("Jumlah bahan") }),
  numUnit: Yup.string()
    .default("")
    .when("strengthSet", { is: true, then: (s) => s.required("Pilih satuan") }),
  denValue: Yup.string()
    .default("")
    .when("strengthSet", { is: true, then: () => positive("Per jumlah sediaan") }),
  denUnit: Yup.string()
    .default("")
    .when("strengthSet", { is: true, then: (s) => s.required("Pilih satuan") }),
});

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

export const medicationFormSchema = Yup.object({
  medicationId: Yup.string()
    .trim()
    .default("")
    .test("uuid", "ID Medication harus UUID (36 karakter)", (v) => !v || UUID_REGEX.test(v)),
  status: Yup.string()
    .oneOf(MED_STATUSES as unknown as string[], "Pilih status")
    .required("Pilih status"),
  kfaCode: Yup.string().trim().required("Kode KFA obat wajib diisi").matches(KFA_REGEX, "Kode KFA berupa angka (5–12 digit)"),
  kfaDisplay: Yup.string().trim().required("Nama obat wajib diisi").max(500, "Maksimal 500 karakter"),
  formChoice: Yup.string().default(""),
  formCode: Yup.string()
    .trim()
    .default("")
    .when("formChoice", {
      is: FORM_CUSTOM,
      then: (s) => s.required("Kode bentuk sediaan wajib diisi"),
    })
    .test("form", "Kode bentuk sediaan berformat BS + 3 angka, mis. BS066", (v) => !v || FORM_REGEX.test(v)),
  formDisplay: Yup.string()
    .trim()
    .default("")
    .max(200, "Maksimal 200 karakter")
    .when("formCode", {
      is: (v: string) => Boolean(v?.trim()),
      then: (s) => s.required("Nama bentuk sediaan wajib diisi"),
    }),
  medType: Yup.string()
    .oneOf(MED_TYPES as unknown as string[], "Pilih tipe obat")
    .required("Pilih tipe obat"),
  identifierValue: Yup.string().trim().default("").max(100, "Maksimal 100 karakter"),
  manufacturerSet: Yup.boolean().default(false),
  manufacturerId: Yup.string()
    .default("")
    .when("manufacturerSet", {
      is: true,
      then: () =>
        Yup.string().trim().required("ID Organization pabrik wajib diisi").matches(IHS_ID_REGEX, "Hanya huruf, angka, dan strip"),
    }),
  ingredients: Yup.array()
    .of(ingredientSchema)
    .default([])
    .when("medType", {
      is: (v: string) => v === "SD" || v === "EP",
      then: (s) => s.min(1, "Obat racikan wajib mencantumkan minimal satu bahan"),
    }),
});

export interface MedicationIngredientValues {
  kfaCode: string;
  kfaDisplay: string;
  isActive: boolean;
  strengthSet: boolean;
  numValue: string;
  numUnit: string;
  denValue: string;
  denUnit: string;
}

export interface MedicationFormValues {
  medicationId: string;
  status: MedStatus;
  kfaCode: string;
  kfaDisplay: string;
  /** Kode bentuk dari pilihan, FORM_CUSTOM = isi sendiri, FORM_NONE = tanpa bentuk. */
  formChoice: string;
  formCode: string;
  formDisplay: string;
  medType: MedType;
  identifierValue: string;
  manufacturerSet: boolean;
  manufacturerId: string;
  ingredients: MedicationIngredientValues[];
}

// ─────────────────────────────────────────────
// GET — Medication diambil berdasarkan ID
// ─────────────────────────────────────────────

export const medicationGetSchema = Yup.object({
  medicationId: Yup.string()
    .trim()
    .required("ID Medication wajib diisi")
    .matches(UUID_REGEX, "ID Medication harus UUID (36 karakter)"),
});

export interface MedicationGetValues {
  medicationId: string;
}
