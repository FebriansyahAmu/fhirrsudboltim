/**
 * lib/schemas/episode-of-care.schema.ts
 *
 * Validasi form EpisodeOfCare (Kirim manual).
 * Referensi FHIR: https://www.hl7.org/fhir/episodeofcare.html
 *
 * Data SIMGOS: 100% jenis `cancer` (Cancer Management Care), status `active`,
 * `period` hanya `start`, `statusHistory` = `waitlist` (mulai episode → mulai
 * aktif) lalu `active` (sejak mulai aktif). Tanpa diagnosis / careManager.
 * Satu Sehat menolak episode aktif kedua berjenis sama untuk pasien yang sama.
 *
 * Waktu berupa jam dinding WITA ("YYYY-MM-DDTHH:mm"), diubah ke dateTime
 * ber-offset saat payload dirakit (lihat lib/datetime-wita.ts). Format jam
 * dinding sama panjang → perbandingan string = perbandingan waktu.
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** ID IHS (Patient / Practitioner): huruf, angka, strip. */
const IHS_ID_REGEX = /^[A-Za-z0-9-]{1,64}$/;
/** Nomor episode lokal: huruf, angka, titik, strip, garis bawah. */
const LOCAL_NO_REGEX = /^[A-Za-z0-9._-]{1,64}$/;
/** Kode jenis episode (CodeSystem episodeofcare-type), mis. cancer, TB-SO. */
const TYPE_CODE_REGEX = /^[A-Za-z0-9._-]{2,40}$/;

export const EPISODE_STATUSES = [
  "planned",
  "waitlist",
  "active",
  "onhold",
  "finished",
  "cancelled",
  "entered-in-error",
] as const;
export type EpisodeStatusCode = (typeof EPISODE_STATUSES)[number];

/** Status yang menutup episode → tanggal selesai wajib. */
export const CLOSED_STATUSES: readonly EpisodeStatusCode[] = ["finished", "cancelled"];
/** Status yang bisa didahului masa daftar tunggu. */
export const AFTER_WAITLIST: readonly EpisodeStatusCode[] = ["active", "onhold", "finished", "cancelled"];

/** HL7 diagnosis-role yang lazim untuk episode. */
export const DIAGNOSIS_ROLES = ["DD", "AD", "CM", "CC"] as const;
export type DiagnosisRoleCode = (typeof DIAGNOSIS_ROLES)[number];

const optionalUuid = (label: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("uuid", `${label} harus UUID (36 karakter)`, (v) => !v || UUID_REGEX.test(v));

const optionalIhs = (label: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("ihs-id", `${label} hanya huruf, angka, dan strip`, (v) => !v || IHS_ID_REGEX.test(v));

const wallClock = (label: string) =>
  Yup.string()
    .default("")
    .test("wall-clock", `${label} tidak valid`, (v) => parseWallClock(v) !== null);

const usesWaitlist = (set: boolean, status: string) =>
  set && (AFTER_WAITLIST as readonly string[]).includes(status);

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

export const episodeOfCareFormSchema = Yup.object({
  episodeId: optionalUuid("ID EpisodeOfCare"),

  identifierValue: Yup.string()
    .trim()
    .required("No. episode wajib diisi")
    .matches(LOCAL_NO_REGEX, "Hanya huruf, angka, titik, strip, atau garis bawah (maks. 64)"),
  typeCode: Yup.string()
    .trim()
    .required("Kode jenis episode wajib diisi")
    .matches(TYPE_CODE_REGEX, "Kode 2–40 karakter: huruf, angka, titik, strip"),
  typeDisplay: Yup.string().trim().required("Nama jenis episode wajib diisi").max(200, "Maksimal 200 karakter"),
  status: Yup.string()
    .oneOf(EPISODE_STATUSES as unknown as string[], "Pilih status")
    .required("Pilih status"),

  periodStart: wallClock("Mulai episode").required("Mulai episode wajib diisi"),
  waitlistSet: Yup.boolean().default(false),
  statusStart: Yup.string()
    .default("")
    .when(["waitlistSet", "status"], {
      is: (set: boolean, status: string) => usesWaitlist(set, status),
      then: () =>
        wallClock("Mulai status sekarang")
          .required("Isi kapan daftar tunggu berakhir")
          .test("after-start", "Tidak boleh sebelum mulai episode", function (v) {
            const start = this.parent.periodStart as string;
            return !v || !parseWallClock(start) || v >= start;
          }),
    }),
  periodEnd: Yup.string()
    .default("")
    .test("wall-clock", "Tanggal selesai tidak valid", (v) => !v || parseWallClock(v) !== null)
    .test("closed", "Wajib diisi untuk episode Selesai atau Batal", function (v) {
      return !!v || !(CLOSED_STATUSES as readonly string[]).includes(this.parent.status);
    })
    .test("after-start", "Tidak boleh sebelum mulai", function (v) {
      const { periodStart, statusStart, waitlistSet, status } = this.parent as {
        periodStart: string;
        statusStart: string;
        waitlistSet: boolean;
        status: string;
      };
      const from = usesWaitlist(waitlistSet, status) && statusStart ? statusStart : periodStart;
      return !v || !parseWallClock(from) || v >= from;
    }),

  diagnosisSet: Yup.boolean().default(false),
  conditionId: Yup.string()
    .default("")
    .when("diagnosisSet", {
      is: true,
      then: () =>
        Yup.string()
          .trim()
          .required("ID Condition wajib diisi")
          .matches(UUID_REGEX, "ID Condition harus UUID (36 karakter) dari Satu Sehat"),
    }),
  conditionDisplay: Yup.string().trim().default("").max(300, "Maksimal 300 karakter"),
  diagnosisRole: Yup.string()
    .default("DD")
    .oneOf(DIAGNOSIS_ROLES as unknown as string[], "Pilih peran diagnosis"),
  diagnosisRank: Yup.number()
    .transform((v, raw) => (raw === "" || raw == null ? undefined : v))
    .typeError("Rank berupa angka")
    .integer("Rank bilangan bulat")
    .min(1, "Rank minimal 1")
    .max(99, "Rank maksimal 99")
    .default(1),

  patientId: Yup.string()
    .trim()
    .required("ID pasien wajib diisi")
    .matches(IHS_ID_REGEX, "ID pasien hanya huruf, angka, dan strip"),
  patientDisplay: Yup.string().trim().default("").max(200, "Nama pasien maksimal 200 karakter"),
  careManagerId: optionalIhs("ID care manager"),
  careManagerDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),
});

export interface EpisodeOfCareFormValues {
  episodeId: string;
  identifierValue: string;
  typeCode: string;
  typeDisplay: string;
  status: EpisodeStatusCode;
  periodStart: string;
  waitlistSet: boolean;
  statusStart: string;
  periodEnd: string;
  diagnosisSet: boolean;
  conditionId: string;
  conditionDisplay: string;
  diagnosisRole: DiagnosisRoleCode;
  diagnosisRank: number;
  patientId: string;
  patientDisplay: string;
  careManagerId: string;
  careManagerDisplay: string;
}

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

export const episodeOfCareGetSchema = Yup.object({
  episodeId: optionalUuid("ID EpisodeOfCare"),
  patientId: optionalIhs("ID pasien"),
  status: Yup.string()
    .default("")
    .test("status", "Status tidak valid", (v) => !v || (EPISODE_STATUSES as readonly string[]).includes(v)),
});

export interface EpisodeOfCareGetValues {
  episodeId: string;
  patientId: string;
  status: "" | EpisodeStatusCode;
}
