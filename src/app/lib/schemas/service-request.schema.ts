/**
 * lib/schemas/service-request.schema.ts
 *
 * Validasi form ServiceRequest (Kirim manual). Satu form untuk lima jenis
 * permintaan yang dikirim SIMGOS — Lab, Radiologi, Kontrol, EKG, Rawat inap
 * (SPRI). Jenis menentukan kategori, kode, intent, dan isian yang wajib.
 * Referensi FHIR: https://www.hl7.org/fhir/servicerequest.html
 *
 * Waktu berupa jam dinding WITA ("YYYY-MM-DDTHH:mm"), diubah ke dateTime
 * ber-offset saat payload dirakit (lihat lib/datetime-wita.ts).
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** ID IHS (Patient / Practitioner / Organization): huruf, angka, strip. */
const IHS_ID_REGEX = /^[A-Za-z0-9-]{1,64}$/;
/** Nomor permintaan / ACSN lokal: huruf, angka, titik, strip, garis bawah, garis miring. */
const LOCAL_ID_REGEX = /^[A-Za-z0-9._/-]{1,64}$/;
/** LOINC: 1–7 angka, strip, 1 angka pemeriksa (mis. 58410-2). */
const LOINC_REGEX = /^\d{1,7}-\d$/;
/** KPTL Kemenkes, mis. 13396.PC002. */
const KPTL_REGEX = /^[A-Za-z0-9.-]{2,32}$/;
/** ICD-10: huruf kapital + 2 angka, opsional titik + 1–2 angka (mis. I10, A15.0). */
const ICD10_REGEX = /^[A-Z]\d{2}(\.\d{1,2})?$/;
/** SNOMED CT: 6–18 digit. */
const SNOMED_REGEX = /^\d{6,18}$/;
/** AE title DICOM: maks. 16 karakter, tanpa garis miring terbalik. */
const AE_TITLE_REGEX = /^[A-Za-z0-9 _.-]{1,16}$/;

export const SR_KINDS = ["lab", "radiologi", "kontrol", "ekg", "spri"] as const;
export type SrKind = (typeof SR_KINDS)[number];

/** Status yang bisa dipilih (FHIR R4 request-status, tanpa "unknown"). */
export const SR_STATUSES = ["active", "draft", "on-hold", "revoked", "completed", "entered-in-error"] as const;
export type SrStatus = (typeof SR_STATUSES)[number];

/** Intent yang dipakai fasilitas: order asli (lab/kontrol/EKG), order (SPRI), rencana, usulan. */
export const SR_INTENTS = ["original-order", "order", "plan", "proposal"] as const;
export type SrIntent = (typeof SR_INTENTS)[number];

export const SR_PRIORITIES = ["routine", "urgent", "asap", "stat"] as const;
export type SrPriority = (typeof SR_PRIORITIES)[number];

export const SR_MODALITIES = ["US", "CR", "CT", "MR", "DX", "NM", "RF"] as const;
export type SrModality = (typeof SR_MODALITIES)[number];

export const EKG_VARIANTS = ["dewasa", "pediatrik", "neonatus"] as const;
export type EkgVariant = (typeof EKG_VARIANTS)[number];

export const PERFORMER_TYPES = ["Practitioner", "Organization"] as const;
export type PerformerType = (typeof PERFORMER_TYPES)[number];

const isKind =
  (...kinds: SrKind[]) =>
  (k: SrKind) =>
    kinds.includes(k);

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

const name = (label: string) => Yup.string().trim().default("").max(200, `${label} maksimal 200 karakter`);

/** Kode + nama opsional yang berpasangan: keduanya kosong, atau keduanya terisi. */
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

const performerItem = Yup.object({
  type: Yup.string()
    .oneOf(PERFORMER_TYPES as unknown as string[], "Pilih tipe pelaksana")
    .required("Pilih tipe pelaksana"),
  id: Yup.string()
    .trim()
    .required("ID pelaksana wajib diisi")
    .matches(IHS_ID_REGEX, "ID hanya huruf, angka, dan strip"),
  display: name("Nama pelaksana"),
});

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

export const serviceRequestFormSchema = Yup.object({
  serviceRequestId: optionalUuid("ID ServiceRequest"),
  kind: Yup.string()
    .oneOf(SR_KINDS as unknown as string[], "Pilih jenis permintaan")
    .required("Pilih jenis permintaan"),

  identifierValue: Yup.string()
    .trim()
    .required("No. permintaan wajib diisi — tekan Buat nomor")
    .matches(LOCAL_ID_REGEX, "Hanya huruf, angka, titik, strip, garis bawah, atau garis miring (maks. 64)"),
  acsnValue: Yup.string()
    .trim()
    .default("")
    .when("kind", {
      is: isKind("radiologi"),
      then: (s) =>
        s
          .required("ACSN wajib untuk radiologi — dipakai menautkan ImagingStudy")
          .matches(LOCAL_ID_REGEX, "Hanya huruf, angka, titik, strip, garis bawah, atau garis miring (maks. 64)"),
    }),

  status: Yup.string()
    .oneOf(SR_STATUSES as unknown as string[], "Pilih status")
    .required("Pilih status"),
  intent: Yup.string()
    .oneOf(SR_INTENTS as unknown as string[], "Pilih intent")
    .required("Pilih intent"),
  priority: Yup.string()
    .oneOf(SR_PRIORITIES as unknown as string[], "Pilih prioritas")
    .required("Pilih prioritas"),

  // Kode isian bebas hanya untuk Lab & Radiologi (LOINC); jenis lain kodenya tetap.
  codeValue: Yup.string()
    .trim()
    .default("")
    .when("kind", {
      is: isKind("lab", "radiologi"),
      then: (s) =>
        s.required("Kode LOINC wajib diisi").matches(LOINC_REGEX, "Format LOINC: angka, strip, 1 angka — mis. 58410-2"),
    }),
  codeDisplay: Yup.string()
    .trim()
    .default("")
    .max(300, "Nama pemeriksaan maksimal 300 karakter")
    .when("kind", { is: isKind("lab", "radiologi"), then: (s) => s.required("Nama pemeriksaan wajib diisi") }),
  codeText: Yup.string().trim().default("").max(200, "Nama lokal maksimal 200 karakter"),
  kptlCode: pairedCode(KPTL_REGEX, "Format KPTL, mis. 13396.PC002", "kptlDisplay"),
  kptlDisplay: pairedDisplay("kptlCode"),
  ekgVariant: Yup.string()
    .oneOf(EKG_VARIANTS as unknown as string[], "Pilih kelompok usia")
    .required("Pilih kelompok usia"),

  modalityCode: Yup.string()
    .default("")
    .when("kind", {
      is: isKind("radiologi"),
      then: (s) => s.oneOf(SR_MODALITIES as unknown as string[], "Pilih modalitas").required("Pilih modalitas"),
    }),
  aeTitle: Yup.string()
    .trim()
    .default("")
    .test("ae", "AE title maks. 16 karakter: huruf, angka, spasi, titik, strip", (v) => !v || AE_TITLE_REGEX.test(v)),
  bodySiteCode: pairedCode(SNOMED_REGEX, "Kode SNOMED CT berupa 6–18 digit", "bodySiteDisplay"),
  bodySiteDisplay: pairedDisplay("bodySiteCode"),

  authoredOn: wallClock("Waktu order").required("Waktu order wajib diisi"),
  occurrence: wallClock("Waktu pelaksanaan")
    .required("Waktu pelaksanaan wajib diisi")
    .when("kind", {
      is: isKind("kontrol"),
      then: (s) =>
        s.test("after-order", "Tanggal kontrol tidak boleh sebelum waktu order", function (v) {
          const order = this.parent.authoredOn as string;
          // Format jam dinding sama panjang → urutan string = urutan waktu.
          return !v || !parseWallClock(order) || v >= order;
        }),
    }),

  subjectPatientId: Yup.string()
    .trim()
    .required("ID pasien wajib diisi")
    .matches(IHS_ID_REGEX, "ID pasien hanya huruf, angka, dan strip"),
  subjectDisplay: name("Nama pasien"),
  encounterId: Yup.string()
    .trim()
    .required("Kunjungan wajib diisi")
    .matches(UUID_REGEX, "ID kunjungan harus UUID (36 karakter)"),
  requesterId: Yup.string()
    .trim()
    .required("Peminta wajib diisi — kiriman tanpa peminta ditolak")
    .matches(IHS_ID_REGEX, "ID nakes hanya huruf, angka, dan strip"),
  requesterDisplay: name("Nama peminta"),
  performers: Yup.array()
    .of(performerItem)
    .default([])
    .min(1, "Minimal satu pelaksana — kiriman tanpa pelaksana ditolak (Rule 10377)")
    .max(4, "Maksimal 4 pelaksana"),

  locationId: optionalUuid("ID lokasi"),
  locationDisplay: name("Nama lokasi").test("needs-id", "Isi ID lokasi, atau kosongkan namanya", function (v) {
    return !v || !!String(this.parent.locationId ?? "").trim();
  }),
  patientInstruction: Yup.string().trim().default("").max(1000, "Instruksi maksimal 1.000 karakter"),
  planText: Yup.string()
    .trim()
    .default("")
    .max(300, "Rencana tindakan maksimal 300 karakter")
    .when("kind", { is: isKind("spri"), then: (s) => s.required("Rencana tindakan wajib diisi") }),
  conditionId: optionalUuid("ID Condition"),

  reasonCode: pairedCode(ICD10_REGEX, "Format ICD-10: huruf kapital + 2 angka, mis. I10 atau A15.0", "reasonDisplay"),
  reasonDisplay: pairedDisplay("reasonCode"),
  reasonText: Yup.string().trim().default("").max(300, "Keterangan alasan maksimal 300 karakter"),
  note: Yup.string().trim().default("").max(1000, "Catatan maksimal 1.000 karakter"),
});

export interface ServiceRequestPerformerValues {
  type: PerformerType;
  id: string;
  display: string;
}

export interface ServiceRequestFormValues {
  serviceRequestId: string;
  kind: SrKind;
  identifierValue: string;
  acsnValue: string;
  status: SrStatus;
  intent: SrIntent;
  priority: SrPriority;
  codeValue: string;
  codeDisplay: string;
  codeText: string;
  kptlCode: string;
  kptlDisplay: string;
  ekgVariant: EkgVariant;
  modalityCode: SrModality | "";
  aeTitle: string;
  bodySiteCode: string;
  bodySiteDisplay: string;
  authoredOn: string;
  occurrence: string;
  subjectPatientId: string;
  subjectDisplay: string;
  encounterId: string;
  requesterId: string;
  requesterDisplay: string;
  performers: ServiceRequestPerformerValues[];
  locationId: string;
  locationDisplay: string;
  patientInstruction: string;
  planText: string;
  conditionId: string;
  reasonCode: string;
  reasonDisplay: string;
  reasonText: string;
  note: string;
}

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

export const serviceRequestGetSchema = Yup.object({
  serviceRequestId: optionalUuid("ID ServiceRequest"),
  patientId: optionalIhsId("ID pasien hanya huruf, angka, dan strip"),
  encounterId: optionalUuid("ID kunjungan"),
});

export interface ServiceRequestGetValues {
  serviceRequestId: string;
  patientId: string;
  encounterId: string;
}
