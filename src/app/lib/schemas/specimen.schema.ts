/**
 * lib/schemas/specimen.schema.ts
 *
 * Validasi form Specimen (Kirim manual).
 * Referensi FHIR: https://www.hl7.org/fhir/specimen.html
 *
 * Data SIMGOS: 100% "Blood specimen" (SNOMED 119297000), status `available`,
 * `request` → ServiceRequest terkirim, `receivedTime` terisi, `collection`
 * tidak pernah diisi. Satu Sehat menolak ServiceRequest yang tidak ada
 * ("reference target(s) not found") → id ServiceRequest wajib UUID.
 *
 * Waktu berupa jam dinding WITA ("YYYY-MM-DDTHH:mm"), diubah ke dateTime
 * ber-offset saat payload dirakit (lihat lib/datetime-wita.ts).
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** ID IHS (Patient / Practitioner): huruf, angka, strip. */
const IHS_ID_REGEX = /^[A-Za-z0-9-]{1,64}$/;
/** SNOMED CT: 6–18 digit. */
const SNOMED_REGEX = /^\d{6,18}$/;
/** Nomor spesimen lokal: huruf, angka, titik, strip, garis bawah. */
const LOCAL_NO_REGEX = /^[A-Za-z0-9._-]{1,64}$/;

export const SPECIMEN_STATUSES = ["available", "unavailable", "unsatisfactory", "entered-in-error"] as const;
export type SpecimenStatusCode = (typeof SPECIMEN_STATUSES)[number];

/** HL7 v2-0916 (Relevant clinical information — status puasa). */
export const FASTING_CODES = ["F", "NF", "NG", "FNA"] as const;
export type FastingCode = (typeof FASTING_CODES)[number];

export const NOTE_MAX = 1000;

const optionalUuid = (label: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("uuid", `${label} harus UUID (36 karakter)`, (v) => !v || UUID_REGEX.test(v));

const wallClock = (label: string) =>
  Yup.string()
    .default("")
    .test("wall-clock", `${label} tidak valid`, (v) => parseWallClock(v) !== null);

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

export const specimenFormSchema = Yup.object({
  specimenId: optionalUuid("ID Specimen"),

  identifierValue: Yup.string()
    .trim()
    .required("No. spesimen wajib diisi")
    .matches(LOCAL_NO_REGEX, "Hanya huruf, angka, titik, strip, atau garis bawah (maks. 64)"),
  status: Yup.string()
    .oneOf(SPECIMEN_STATUSES as unknown as string[], "Pilih status")
    .required("Pilih status"),
  typeCode: Yup.string()
    .trim()
    .required("Kode jenis spesimen wajib diisi")
    .matches(SNOMED_REGEX, "Kode SNOMED CT berupa 6–18 digit"),
  typeDisplay: Yup.string()
    .trim()
    .required("Nama jenis spesimen wajib diisi")
    .max(200, "Maksimal 200 karakter"),

  receivedTime: wallClock("Waktu diterima").required("Waktu diterima wajib diisi"),

  collectionSet: Yup.boolean().default(false),
  collectedTime: Yup.string()
    .default("")
    .when("collectionSet", {
      is: true,
      then: () =>
        wallClock("Waktu ambil")
          .required("Waktu ambil wajib diisi")
          .test("before-received", "Waktu ambil tidak boleh setelah waktu diterima", function (v) {
            const received = this.parent.receivedTime as string;
            // Format jam dinding sama panjang → urutan string = urutan waktu.
            return !v || !parseWallClock(received) || v <= received;
          }),
    }),
  methodCode: Yup.string()
    .default("")
    .when("collectionSet", {
      is: true,
      then: () => pairedCode(SNOMED_REGEX, "Kode SNOMED CT berupa 6–18 digit", "methodDisplay"),
    }),
  methodDisplay: Yup.string()
    .default("")
    .when("collectionSet", { is: true, then: () => pairedDisplay("methodCode") }),
  fasting: Yup.string()
    .default("")
    .test("fasting", "Pilih status puasa", (v) => !v || (FASTING_CODES as readonly string[]).includes(v)),
  collectorId: Yup.string()
    .trim()
    .default("")
    .test("ihs-id", "ID nakes hanya huruf, angka, dan strip", (v) => !v || IHS_ID_REGEX.test(v)),
  collectorDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),

  subjectPatientId: Yup.string()
    .trim()
    .required("ID pasien wajib diisi")
    .matches(IHS_ID_REGEX, "ID pasien hanya huruf, angka, dan strip"),
  subjectDisplay: Yup.string().trim().default("").max(200, "Nama pasien maksimal 200 karakter"),
  requestId: Yup.string()
    .trim()
    .required("ServiceRequest wajib diisi — spesimen mengikuti permintaan lab yang sudah terkirim")
    .matches(UUID_REGEX, "ID ServiceRequest harus UUID (36 karakter) dari Satu Sehat"),

  note: Yup.string().trim().default("").max(NOTE_MAX, `Catatan maksimal ${NOTE_MAX} karakter`),
});

export interface SpecimenFormValues {
  specimenId: string;
  identifierValue: string;
  status: SpecimenStatusCode;
  typeCode: string;
  typeDisplay: string;
  receivedTime: string;
  collectionSet: boolean;
  collectedTime: string;
  methodCode: string;
  methodDisplay: string;
  fasting: "" | FastingCode;
  collectorId: string;
  collectorDisplay: string;
  subjectPatientId: string;
  subjectDisplay: string;
  requestId: string;
  note: string;
}

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

export const specimenGetSchema = Yup.object({
  specimenId: optionalUuid("ID Specimen"),
  patientId: Yup.string()
    .trim()
    .default("")
    .test("ihs-id", "ID pasien hanya huruf, angka, dan strip", (v) => !v || IHS_ID_REGEX.test(v)),
  requestId: optionalUuid("ID ServiceRequest"),
});

export interface SpecimenGetValues {
  specimenId: string;
  patientId: string;
  requestId: string;
}
