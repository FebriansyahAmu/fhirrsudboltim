/**
 * lib/schemas/patient.schema.ts
 *
 * Validasi form Patient (Create by NIK, PUT, GET).
 * Referensi FHIR: https://www.hl7.org/fhir/patient.html
 *
 * Bentuk payload mengikuti trigger SIMGOS `patient_before_update` (5.359
 * terkirim): identifier NIK (system /id/nik, use official), name[{use
 * official, text}], gender male/female, birthDate YYYY-MM-DD, address dari
 * master (line, country ID, postalCode, extension administrativeCode
 * province/city/district/village/rt/rw), telecom HP, maritalStatus
 * v3-MaritalStatus, multipleBirthInteger 0, communication (jarang).
 *
 * Tanggal lahir = tanggal kalender (tanpa jam/zona) → disimpan sebagai tiga
 * angka dan diperiksa dengan aritmetika bilangan bulat, tidak lewat `Date`
 * (yang bergeser zona waktu). "Hari ini" = tanggal dinding WITA.
 */

import * as Yup from "yup";
import { nowWallClock, parseWallClock } from "@/app/lib/datetime-wita";
import { IHS_ID_REGEX } from "./medication-request.schema";

export const NIK_REGEX = /^\d{16}$/;
const POSTAL_REGEX = /^\d{5}$/;
const DIGITS_REGEX = /^\d+$/;
const PHONE_REGEX = /^\+?\d{8,15}$/;

export const PATIENT_ID_KINDS = ["nik", "nik-ibu"] as const;
export type PatientIdKind = (typeof PATIENT_ID_KINDS)[number];

export const PATIENT_GENDERS = ["male", "female"] as const;
export type PatientGenderChoice = (typeof PATIENT_GENDERS)[number];

/** "" = tidak diisi. */
export const MARITAL_CODES = ["", "S", "M", "D", "W"] as const;
export type MaritalCode = (typeof MARITAL_CODES)[number];

export const MULTIPLE_BIRTH = ["0", "1", "2", "3"] as const;
export type MultipleBirth = (typeof MULTIPLE_BIRTH)[number];

// ─────────────────────────────────────────────
// Tanggal kalender (tanpa Date)
// ─────────────────────────────────────────────

export interface PlainDate {
  year: number;
  month: number;
  day: number;
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeap(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Tanggal hari ini menurut jam dinding WITA. */
export function todayWita(): PlainDate {
  const p = parseWallClock(nowWallClock());
  return p ? { year: p.year, month: p.month, day: p.day } : { year: 1970, month: 1, day: 1 };
}

const toInt = (v: string | undefined) => (v && DIGITS_REGEX.test(v.trim()) ? Number(v.trim()) : null);

/** Tiga isian → tanggal valid, atau null. */
export function plainDateOf(day?: string, month?: string, year?: string): PlainDate | null {
  const d = toInt(day);
  const m = toInt(month);
  const y = toInt(year);
  if (d == null || m == null || y == null) return null;
  if (y < 1900 || m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return { year: y, month: m, day: d };
}

export const comparePlain = (a: PlainDate, b: PlainDate) => a.year - b.year || a.month - b.month || a.day - b.day;

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
export const plainToIso = (p: PlainDate) => `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;

/** "1985-03-12" → PlainDate (tanpa Date). */
export function plainFromIso(v: unknown): PlainDate | null {
  const m = typeof v === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim()) : null;
  return m ? plainDateOf(m[3], m[2], m[1]) : null;
}

/** Umur dalam tahun penuh (dan bulan bila < 1 tahun). */
export function ageOf(birth: PlainDate, today: PlainDate = todayWita()): { years: number; months: number } {
  let years = today.year - birth.year;
  let months = today.month - birth.month;
  if (today.day < birth.day) months--;
  if (months < 0) {
    years--;
    months += 12;
  }
  return { years: Math.max(0, years), months: Math.max(0, months) };
}

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

const digits = (label: string, len: number) =>
  Yup.string()
    .trim()
    .required(`${label} wajib diisi`)
    .matches(new RegExp(`^\\d{${len}}$`), `${label} harus ${len} digit angka`);

/** Kode wilayah anak harus diawali kode wilayah induknya. */
const childOf = (parent: string, label: string, parentLabel: string) =>
  function test(this: Yup.TestContext, v: string | undefined) {
    const p = String((this.parent as Record<string, unknown>)[parent] ?? "").trim();
    if (!v || !p) return true;
    return v.startsWith(p) || this.createError({ message: `${label} harus diawali kode ${parentLabel} (${p})` });
  };

export const patientFormSchema = Yup.object({
  patientId: Yup.string()
    .trim()
    .default("")
    .test("ihs-id", "ID pasien hanya huruf, angka, dan strip (mis. P02478375538)", (v) => !v || IHS_ID_REGEX.test(v)),

  idKind: Yup.string().oneOf(PATIENT_ID_KINDS).required(),
  nik: Yup.string()
    .trim()
    .required("NIK wajib diisi")
    .matches(NIK_REGEX, "NIK harus 16 digit angka")
    .test("nik-zero", "NIK tidak boleh nol semua", (v) => !v || !/^0+$/.test(v)),

  name: Yup.string().trim().required("Nama wajib diisi — sesuai KTP / Dukcapil").max(200, "Nama maksimal 200 karakter"),
  gender: Yup.string().oneOf(PATIENT_GENDERS, "Pilih jenis kelamin").required("Pilih jenis kelamin"),

  birthDay: Yup.string()
    .trim()
    .required("Tanggal lahir wajib diisi")
    .test("day", "Tanggal 1–31", (v) => {
      const d = toInt(v);
      return d != null && d >= 1 && d <= 31;
    })
    .test("day-in-month", "", function test(v) {
      const { birthMonth, birthYear } = this.parent as Record<string, string>;
      const d = toInt(v);
      const m = toInt(birthMonth);
      const y = toInt(birthYear);
      if (d == null || m == null || m < 1 || m > 12 || y == null || y < 1900) return true;
      const max = daysInMonth(y, m);
      return d <= max || this.createError({ message: `Bulan ini hanya sampai tanggal ${max}` });
    }),
  birthMonth: Yup.string()
    .trim()
    .required("Bulan lahir wajib diisi")
    .test("month", "Bulan 1–12", (v) => {
      const m = toInt(v);
      return m != null && m >= 1 && m <= 12;
    }),
  birthYear: Yup.string()
    .trim()
    .required("Tahun lahir wajib diisi")
    .matches(/^\d{4}$/, "Tahun 4 digit, mis. 1985")
    .test("year-min", "Tahun lahir paling awal 1900", (v) => (toInt(v) ?? 0) >= 1900)
    .test("not-future", "Tanggal lahir tidak boleh setelah hari ini", function test() {
      const { birthDay, birthMonth, birthYear } = this.parent as Record<string, string>;
      const p = plainDateOf(birthDay, birthMonth, birthYear);
      return !p || comparePlain(p, todayWita()) <= 0;
    }),

  active: Yup.boolean().default(true),
  deceased: Yup.boolean().default(false),
  multipleBirth: Yup.string().oneOf(MULTIPLE_BIRTH).default("0"),

  addressLine: Yup.string().trim().required("Alamat wajib diisi — Create by NIK butuh alamat").max(300, "Alamat maksimal 300 karakter"),
  postalCode: Yup.string()
    .trim()
    .default("")
    .test("postal", "Kode pos 5 digit angka", (v) => !v || POSTAL_REGEX.test(v)),
  province: digits("Kode provinsi", 2),
  city: digits("Kode kabupaten/kota", 4).test("chain", "", childOf("province", "Kode kabupaten/kota", "provinsi")),
  district: digits("Kode kecamatan", 6).test("chain", "", childOf("city", "Kode kecamatan", "kabupaten/kota")),
  village: Yup.string()
    .trim()
    .default("")
    .test("village", "Kode desa 10 digit angka", (v) => !v || /^\d{10}$/.test(v))
    .test("chain", "", childOf("district", "Kode desa", "kecamatan")),
  rt: Yup.string().trim().default("").test("rt", "RT maksimal 3 digit angka", (v) => !v || /^\d{1,3}$/.test(v)),
  rw: Yup.string().trim().default("").test("rw", "RW maksimal 3 digit angka", (v) => !v || /^\d{1,3}$/.test(v)),

  phone: Yup.string()
    .trim()
    .default("")
    .test("phone", "Nomor HP 8–15 digit, boleh diawali +", (v) => !v || PHONE_REGEX.test(v.replace(/[\s-]/g, ""))),
  marital: Yup.string().oneOf(MARITAL_CODES).default(""),
  language: Yup.boolean().default(false),
});

export type PatientFormValues = {
  patientId: string;
  idKind: PatientIdKind;
  nik: string;
  name: string;
  gender: PatientGenderChoice | "";
  birthDay: string;
  birthMonth: string;
  birthYear: string;
  active: boolean;
  deceased: boolean;
  multipleBirth: MultipleBirth;
  addressLine: string;
  postalCode: string;
  province: string;
  city: string;
  district: string;
  village: string;
  rt: string;
  rw: string;
  phone: string;
  marital: MaritalCode;
  language: boolean;
};

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

export const PATIENT_SEARCH_MODES = ["nik", "id", "nama", "nik-ibu"] as const;
export type PatientSearchMode = (typeof PATIENT_SEARCH_MODES)[number];

const when = (modes: PatientSearchMode[], schema: Yup.StringSchema) =>
  Yup.string()
    .trim()
    .default("")
    .when("mode", { is: (m: PatientSearchMode) => modes.includes(m), then: () => schema, otherwise: (s) => s });

/** Wajib untuk cari nama; opsional (bila diisi harus benar) untuk NIK ibu. */
const birthPart = (label: string, test: (v: string) => boolean, message: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("part", message, (v) => !v || test(v))
    .when("mode", {
      is: (m: PatientSearchMode) => m === "nama",
      then: (s) => s.required(`${label} wajib diisi`),
      otherwise: (s) => s,
    });

export const patientGetSchema = Yup.object({
  mode: Yup.string().oneOf(PATIENT_SEARCH_MODES).required(),
  patientId: when(
    ["id"],
    Yup.string().trim().required("ID pasien wajib diisi").matches(IHS_ID_REGEX, "ID pasien hanya huruf, angka, dan strip"),
  ),
  nik: when(
    ["nik", "nik-ibu"],
    Yup.string().trim().required("NIK wajib diisi").matches(NIK_REGEX, "NIK harus 16 digit angka"),
  ),
  name: when(["nama"], Yup.string().trim().required("Nama wajib diisi — sesuai KTP")),
  gender: when(["nama"], Yup.string().required("Pilih jenis kelamin")),
  birthDay: birthPart("Tanggal lahir", (v) => (toInt(v) ?? 0) >= 1 && (toInt(v) ?? 0) <= 31, "Tanggal 1–31"),
  birthMonth: birthPart("Bulan lahir", (v) => (toInt(v) ?? 0) >= 1 && (toInt(v) ?? 0) <= 12, "Bulan 1–12"),
  birthYear: birthPart("Tahun lahir", (v) => /^\d{4}$/.test(v) && Number(v) >= 1900, "Tahun 4 digit, mulai 1900").test(
    "valid-date",
    "",
    function test() {
      const { mode, birthDay, birthMonth, birthYear } = this.parent as Record<string, string>;
      if (mode !== "nama" && mode !== "nik-ibu") return true;
      const filled = [birthDay, birthMonth, birthYear].filter((x) => x && x.trim()).length;
      if (filled === 0) return true;
      if (filled < 3) return this.createError({ message: "Lengkapi tanggal, bulan, dan tahun lahir" });
      const p = plainDateOf(birthDay, birthMonth, birthYear);
      if (!p) return this.createError({ message: "Tanggal lahir tidak ada di kalender" });
      return comparePlain(p, todayWita()) <= 0 || this.createError({ message: "Tanggal lahir tidak boleh setelah hari ini" });
    },
  ),
});

export type PatientGetValues = {
  mode: PatientSearchMode;
  patientId: string;
  nik: string;
  name: string;
  gender: PatientGenderChoice | "";
  birthDay: string;
  birthMonth: string;
  birthYear: string;
};
