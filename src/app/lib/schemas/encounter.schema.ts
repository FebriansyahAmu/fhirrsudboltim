/**
 * lib/schemas/encounter.schema.ts
 *
 * Validasi form Encounter (Kirim manual).
 * Referensi FHIR: https://www.hl7.org/fhir/encounter.html
 * Contoh payload: Postman "00. FHIR Resource - Contoh Penggunaan" →
 *   Resource → Encounter (statusHistory arrived → in-progress → finished).
 *
 * Waktu berupa jam dinding WITA ("YYYY-MM-DDTHH:mm"), diubah ke dateTime
 * ber-offset saat payload dirakit (lihat lib/datetime-wita.ts).
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** ID IHS (Patient / Practitioner): huruf, angka, strip. */
const IHS_ID_REGEX = /^[A-Za-z0-9-]{1,64}$/;
/** Nomor kunjungan lokal: huruf, angka, strip, garis bawah. */
const LOCAL_ID_REGEX = /^[A-Za-z0-9_-]{1,50}$/;

export const ENCOUNTER_STATUS_VALUES = [
  "planned",
  "arrived",
  "triaged",
  "in-progress",
  "onleave",
  "finished",
  "cancelled",
  "entered-in-error",
] as const;
export type EncounterStatusValue = (typeof ENCOUNTER_STATUS_VALUES)[number];

/** AMB rawat jalan, IMP rawat inap, EMER IGD, VR virtual, HH kunjungan rumah (v3-ActCode). */
export const ENCOUNTER_CLASS_CODES = ["AMB", "EMER", "IMP", "VR", "HH"] as const;
export type EncounterClassCode = (typeof ENCOUNTER_CLASS_CODES)[number];

/** Peran praktisi (v3-ParticipationType). */
export const PARTICIPANT_TYPE_CODES = ["ATND", "PPRF", "SPRF", "CON", "PART"] as const;
export type ParticipantTypeCode = (typeof PARTICIPANT_TYPE_CODES)[number];

/** Peran diagnosis (diagnosis-role). */
export const DIAGNOSIS_ROLE_CODES = ["DD", "AD", "CC", "CM"] as const;
export type DiagnosisRoleCode = (typeof DIAGNOSIS_ROLE_CODES)[number];

/** Kelas layanan lokasi (locationServiceClass-Inpatient / -Outpatient). */
export const SERVICE_CLASS_CODES = ["1", "2", "3", "vip", "vvip", "reguler", "eksekutif"] as const;
export type ServiceClassCode = (typeof SERVICE_CLASS_CODES)[number];

/** Penanda perubahan kelas (locationUpgradeClass). */
export const UPGRADE_CLASS_CODES = ["kelas-tetap", "naik-kelas", "turun-kelas", "titip-rawat"] as const;
export type UpgradeClassCode = (typeof UPGRADE_CLASS_CODES)[number];

/** Status yang memakai waktu kedua (mulai dilayani / triase / izin keluar). */
export const SECOND_TIME_STATUSES: readonly EncounterStatusValue[] = ["triaged", "in-progress", "onleave", "finished"];
/** Status yang punya waktu selesai lewat sakelar (Selesai selalu wajib). */
export const needsSecondTime = (s: string | undefined) => SECOND_TIME_STATUSES.includes(s as EncounterStatusValue);

const wallClock = (label: string) =>
  Yup.string()
    .default("")
    .test("wall-clock", `${label} tidak valid`, (v) => parseWallClock(v) !== null);

/** Format jam dinding sama panjang → urutan string = urutan waktu. */
const notBefore = (v: string | undefined, other: unknown) =>
  !v || typeof other !== "string" || !parseWallClock(other) || v >= other;

const ihsId = (label: string) =>
  Yup.string()
    .trim()
    .required(`ID ${label} wajib diisi`)
    .matches(IHS_ID_REGEX, `ID ${label} hanya huruf, angka, dan strip`);

const diagnosisItem = Yup.object({
  conditionId: Yup.string()
    .trim()
    .required("ID Condition wajib diisi")
    .matches(UUID_REGEX, "ID Condition harus UUID (36 karakter)"),
  conditionDisplay: Yup.string().trim().default("").max(300, "Maksimal 300 karakter"),
  role: Yup.string()
    .oneOf(DIAGNOSIS_ROLE_CODES as unknown as string[], "Pilih peran diagnosis")
    .required("Pilih peran diagnosis"),
});

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

export const encounterFormSchema = Yup.object({
  encounterId: Yup.string()
    .trim()
    .default("")
    .test("uuid", "ID Encounter harus UUID (36 karakter)", (v) => !v || UUID_REGEX.test(v)),

  classCode: Yup.string()
    .oneOf(ENCOUNTER_CLASS_CODES as unknown as string[], "Pilih kelas kunjungan")
    .required("Pilih kelas kunjungan"),
  status: Yup.string()
    .oneOf(ENCOUNTER_STATUS_VALUES as unknown as string[], "Pilih status")
    .required("Pilih status"),
  identifierValue: Yup.string()
    .trim()
    .required("No. kunjungan wajib diisi")
    .matches(LOCAL_ID_REGEX, "Hanya huruf, angka, strip, atau garis bawah (maks. 50)"),

  arrivedAt: wallClock("Waktu tiba").required("Waktu tiba wajib diisi"),
  inProgressAt: Yup.string()
    .default("")
    .when("status", {
      is: needsSecondTime,
      then: () =>
        wallClock("Waktu ini")
          .required("Waktu ini wajib diisi")
          .test("after-arrived", "Tidak boleh sebelum waktu tiba", function (v) {
            return notBefore(v, this.parent.arrivedAt);
          }),
    }),
  endSet: Yup.boolean().default(false),
  finishedAt: Yup.string()
    .default("")
    .when(["status", "endSet"], {
      is: (status: string, endSet: boolean) => status === "finished" || endSet,
      then: () =>
        wallClock("Waktu selesai")
          .required("Waktu selesai wajib diisi")
          .test("after-start", "Tidak boleh sebelum waktu sebelumnya", function (v) {
            const p = this.parent as { status: string; arrivedAt: string; inProgressAt: string };
            return notBefore(v, p.arrivedAt) && (!needsSecondTime(p.status) || notBefore(v, p.inProgressAt));
          }),
    }),

  patientId: ihsId("pasien"),
  patientDisplay: Yup.string().trim().default("").max(200, "Nama pasien maksimal 200 karakter"),
  participantType: Yup.string()
    .oneOf(PARTICIPANT_TYPE_CODES as unknown as string[], "Pilih peran praktisi")
    .required("Pilih peran praktisi"),
  practitionerId: ihsId("praktisi"),
  practitionerDisplay: Yup.string().trim().default("").max(200, "Nama praktisi maksimal 200 karakter"),

  locationId: Yup.string()
    .trim()
    .required("ID lokasi wajib diisi")
    .matches(UUID_REGEX, "ID lokasi harus UUID (36 karakter)"),
  locationDisplay: Yup.string().trim().default("").max(300, "Nama lokasi maksimal 300 karakter"),
  serviceClassSet: Yup.boolean().default(false),
  serviceClass: Yup.string()
    .default("")
    .when("serviceClassSet", {
      is: true,
      then: () =>
        Yup.string()
          .oneOf(SERVICE_CLASS_CODES as unknown as string[], "Pilih kelas layanan")
          .required("Pilih kelas layanan"),
    }),
  upgradeClass: Yup.string()
    .default("kelas-tetap")
    .oneOf(UPGRADE_CLASS_CODES as unknown as string[], "Pilih penanda kelas"),

  diagnoses: Yup.array()
    .of(diagnosisItem)
    .default([])
    .when("status", {
      is: "finished",
      then: (s) => s.min(1, "Kunjungan Selesai wajib punya minimal satu diagnosis (Rule 10457)"),
    }),
});

export interface EncounterDiagnosisValues {
  conditionId: string;
  conditionDisplay: string;
  role: DiagnosisRoleCode;
}

export interface EncounterFormValues {
  encounterId: string;
  classCode: EncounterClassCode;
  status: EncounterStatusValue;
  identifierValue: string;
  arrivedAt: string;
  inProgressAt: string;
  endSet: boolean;
  finishedAt: string;
  patientId: string;
  patientDisplay: string;
  participantType: ParticipantTypeCode;
  practitionerId: string;
  practitionerDisplay: string;
  locationId: string;
  locationDisplay: string;
  serviceClassSet: boolean;
  serviceClass: ServiceClassCode | "";
  upgradeClass: UpgradeClassCode;
  diagnoses: EncounterDiagnosisValues[];
}

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

export const encounterGetSchema = Yup.object({
  encounterId: Yup.string()
    .trim()
    .default("")
    .test("uuid", "ID Encounter harus UUID (36 karakter)", (v) => !v || UUID_REGEX.test(v)),
  patientId: Yup.string()
    .trim()
    .default("")
    .test("ihs-id", "ID pasien hanya huruf, angka, dan strip", (v) => !v || IHS_ID_REGEX.test(v)),
});

export interface EncounterGetValues {
  encounterId: string;
  patientId: string;
}
