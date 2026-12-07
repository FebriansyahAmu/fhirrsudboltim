/**
 * lib/schemas/composition.schema.ts
 *
 * Yup schema form Composition (dokumen klinis, mis. resume medis). Form hanya
 * menyusun dokumen NARASI sederhana: tiap bagian = judul + kode LOINC opsional
 * + teks. Resume SIMGOS (bagian bertingkat berisi referensi) tetap lewat JSON.
 *
 * Referensi FHIR: https://www.hl7.org/fhir/composition.html
 * Contoh payload: Postman "00. FHIR Resource - Contoh Penggunaan" → Composition.
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Kode LOINC ("18842-5") atau LOINC Part ("LP173421-1"). */
export const LOINC_REGEX = /^(LP)?[0-9]{1,8}-[0-9]$/;

export const COMPOSITION_STATUSES = ["preliminary", "final", "amended", "entered-in-error"] as const;
export type CompositionStatus = (typeof COMPOSITION_STATUSES)[number];

/** Batas teks satu bagian — narasi panjang tetap muat, payload tidak membengkak. */
export const NARRATIVE_MAX = 5000;

const optionalUuid = (label: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("uuid-if-present", `${label} harus dalam format UUID`, (v) => !v || UUID_REGEX.test(v));

// ─────────────────────────────────────────────
// Bagian dokumen
// ─────────────────────────────────────────────

const sectionSchema = Yup.object({
  title: Yup.string().trim().required("Judul bagian wajib diisi").max(200, "Judul bagian maksimal 200 karakter"),
  // Kode & nama kode opsional, tetapi harus berpasangan.
  code: Yup.string()
    .trim()
    .default("")
    .test("loinc", "Format LOINC: angka-digit cek, mis. 42344-2", (v) => !v || LOINC_REGEX.test(v))
    .test("paired", "Isi kode LOINC, atau kosongkan nama kode", function (v) {
      return !!v || !(this.parent as { display?: string }).display?.trim();
    }),
  display: Yup.string()
    .trim()
    .default("")
    .max(200, "Nama kode maksimal 200 karakter")
    .test("paired", "Nama kode wajib bila kode LOINC diisi", function (v) {
      return !!v || !(this.parent as { code?: string }).code?.trim();
    }),
  // cmp-1: section wajib punya teks, entri, atau sub-bagian — form hanya teks.
  narrative: Yup.string()
    .trim()
    .required("Isi bagian wajib diisi — bagian kosong ditolak (aturan cmp-1)")
    .max(NARRATIVE_MAX, `Isi bagian maksimal ${NARRATIVE_MAX.toLocaleString("id-ID")} karakter`),
});

// ─────────────────────────────────────────────
// Schema: POST / PUT
// ─────────────────────────────────────────────

export const compositionFormSchema = Yup.object({
  // Hanya untuk PUT (diperiksa di form).
  compositionId: optionalUuid("ID Composition"),

  title: Yup.string().trim().required("Judul dokumen wajib diisi").max(200, "Judul dokumen maksimal 200 karakter"),
  status: Yup.string().oneOf(COMPOSITION_STATUSES, "Status tidak valid").required("Status wajib dipilih"),
  date: Yup.string()
    .required("Tanggal dokumen wajib diisi")
    .test("wall-clock", "Tanggal dokumen tidak valid", (v) => parseWallClock(v) !== null),
  typeCode: Yup.string()
    .trim()
    .required("Kode jenis dokumen wajib diisi")
    .matches(LOINC_REGEX, "Format LOINC: angka-digit cek, mis. 18842-5"),
  typeDisplay: Yup.string().trim().required("Nama jenis dokumen wajib diisi").max(200, "Maksimal 200 karakter"),
  identifierValue: Yup.string()
    .trim()
    .default("")
    .max(64, "No. dokumen maksimal 64 karakter")
    .matches(/^[A-Za-z0-9._/-]*$/, "No. dokumen hanya huruf, angka, titik, garis miring, dan tanda hubung"),

  subjectPatientId: Yup.string().trim().required("Pasien wajib diisi"),
  subjectDisplay: Yup.string().trim().required("Nama pasien wajib diisi").max(200, "Nama pasien maksimal 200 karakter"),
  encounterId: Yup.string().trim().required("Kunjungan wajib diisi"),
  encounterDisplay: Yup.string().trim().default("").max(300, "Keterangan kunjungan maksimal 300 karakter"),
  authorId: Yup.string().trim().required("Penulis wajib diisi"),
  authorDisplay: Yup.string().trim().required("Nama penulis wajib diisi").max(200, "Nama penulis maksimal 200 karakter"),

  sections: Yup.array().of(sectionSchema).min(1, "Dokumen minimal berisi satu bagian").required(),
});

export interface CompositionSectionValues {
  title: string;
  code: string;
  display: string;
  narrative: string;
}

export interface CompositionFormValues {
  compositionId: string;
  title: string;
  status: CompositionStatus;
  /** Jam dinding WITA "YYYY-MM-DDTHH:mm" dari DateTimeField. */
  date: string;
  typeCode: string;
  typeDisplay: string;
  identifierValue: string;
  subjectPatientId: string;
  subjectDisplay: string;
  encounterId: string;
  encounterDisplay: string;
  authorId: string;
  authorDisplay: string;
  sections: CompositionSectionValues[];
}

// ─────────────────────────────────────────────
// Schema: GET
// ─────────────────────────────────────────────

export const compositionGetSchema = Yup.object({
  compositionId: optionalUuid("ID Composition"),
  status: Yup.string().oneOf(["all", ...COMPOSITION_STATUSES]).default("all"),
  patientId: Yup.string().trim().default(""),
});

export interface CompositionGetValues {
  compositionId: string;
  status: "all" | CompositionStatus;
  patientId: string;
}
