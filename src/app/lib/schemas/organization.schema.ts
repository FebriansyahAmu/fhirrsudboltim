/**
 * lib/schemas/organization.schema.ts
 *
 * Validasi form Organization (unit / departemen fasilitas).
 * Referensi FHIR: https://www.hl7.org/fhir/organization.html
 *
 * Data SIMGOS (trigger `organization_before_insert/_update`): nama dari
 * master.ruangan, active dari STATUS ruangan, type `dept` (Hospital
 * Department), partOf = Organization unit induk (kode tanpa 2 digit terakhir).
 * Identifier, kontak, dan alamat tidak diisi SIMGOS — opsional di sini.
 *
 * Kode pos & kode wilayah diisi sebagai teks angka (bukan `type=number`) agar
 * nol di depan tidak hilang.
 */

import * as Yup from "yup";
import { IHS_ID_REGEX, optionalUuid } from "./medication-request.schema";

// ─────────────────────────────────────────────
// Kode tipe & jenjang
// ─────────────────────────────────────────────

/** Tipe organisasi (organization-type) yang relevan untuk rumah sakit. */
export const ORG_TYPE_CODES = ["dept", "prov", "team", "govt", "other"] as const;
export type OrgTypeCode = (typeof ORG_TYPE_CODES)[number];

/** Jenjang unit SIMGOS (panjang kode master.ruangan.ID). Bukan field FHIR. */
export const ORG_LEVELS = ["rs", "bidang", "instalasi", "unit", "ruangan"] as const;
export type OrgLevel = (typeof ORG_LEVELS)[number];

/** Identifier lokal (SIMGOS: kode unit, mis. 10105). */
const LOCAL_ID_REGEX = /^[A-Za-z0-9._-]{1,64}$/;

const digits = (label: string, pattern: RegExp, example: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("code", `${label} berupa angka, mis. ${example}`, (v) => !v || pattern.test(v));

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

export const organizationFormSchema = Yup.object({
  organizationId: optionalUuid("ID Organization"),
  level: Yup.string().oneOf(ORG_LEVELS, "Pilih jenjang").required("Pilih jenjang"),
  name: Yup.string().trim().required("Nama unit wajib diisi").max(150, "Nama maksimal 150 karakter"),
  identifierValue: Yup.string()
    .trim()
    .required("Kode unit wajib diisi — nilai identifier di sistem fasilitas")
    .matches(LOCAL_ID_REGEX, "Hanya huruf, angka, titik, strip, dan garis bawah"),
  active: Yup.boolean().required(),
  typeCode: Yup.string().oneOf(ORG_TYPE_CODES, "Pilih tipe organisasi").required("Pilih tipe organisasi"),
  partOfId: Yup.string()
    .trim()
    .default("")
    .test("ihs", "ID Organization induk hanya huruf, angka, dan strip", (v) => !v || IHS_ID_REGEX.test(v))
    .when("level", ([level], s) =>
      level === "rs" ? s : s.required("Organization induk wajib untuk unit di bawah rumah sakit — partOf"),
    ),
  partOfDisplay: Yup.string().trim().default("").max(150, "Maksimal 150 karakter"),
  telecomPhone: Yup.string()
    .trim()
    .default("")
    .test("phone", "Nomor telepon hanya angka, spasi, +, atau strip (6–20 karakter)", (v) => !v || /^[+\d][\d\s-]{5,19}$/.test(v)),
  telecomEmail: Yup.string().trim().default("").email("Format email tidak valid, mis. unit@rsud.go.id").max(100),
  telecomUrl: Yup.string().trim().default("").max(200, "URL maksimal 200 karakter"),
  addressLine: Yup.string().trim().default("").max(300, "Alamat maksimal 300 karakter"),
  city: Yup.string().trim().default("").max(100, "Maksimal 100 karakter"),
  postalCode: digits("Kode pos", /^\d{5}$/, "95783 (5 digit)"),
  province: digits("Kode provinsi", /^\d{2}$/, "71 (2 digit)"),
  cityCode: digits("Kode kabupaten/kota", /^\d{4}$/, "7110 (4 digit)"),
  district: digits("Kode kecamatan", /^\d{6}$/, "711001 (6 digit)"),
  village: digits("Kode desa/kelurahan", /^\d{8,10}$/, "7110012001 (8–10 digit)"),
}).test("admin-chain", "", function (v) {
  // Kode wilayah berjenjang: tiap kode diawali kode di atasnya.
  const chain = [
    ["province", v.province],
    ["cityCode", v.cityCode],
    ["district", v.district],
    ["village", v.village],
  ] as const;
  let prev = "";
  for (const [path, raw] of chain) {
    const code = (raw ?? "").trim();
    if (!code) continue;
    if (prev && !code.startsWith(prev)) {
      return this.createError({ path, message: `Harus diawali kode wilayah di atasnya (${prev})` });
    }
    prev = code;
  }
  return true;
});

export type OrganizationFormValues = {
  organizationId: string;
  level: OrgLevel;
  name: string;
  identifierValue: string;
  active: boolean;
  typeCode: OrgTypeCode;
  partOfId: string;
  partOfDisplay: string;
  telecomPhone: string;
  telecomEmail: string;
  telecomUrl: string;
  addressLine: string;
  city: string;
  postalCode: string;
  province: string;
  cityCode: string;
  district: string;
  village: string;
};

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

export const ORG_SEARCH_MODES = ["id", "identifier", "name", "partof"] as const;
export type OrgSearchMode = (typeof ORG_SEARCH_MODES)[number];

export const organizationGetSchema = Yup.object({
  mode: Yup.string().oneOf(ORG_SEARCH_MODES).required(),
  value: Yup.string()
    .trim()
    .when("mode", ([mode], s) => {
      switch (mode as OrgSearchMode) {
        case "id":
          return s.required("Isi ID Organization").matches(IHS_ID_REGEX, "ID Organization hanya huruf, angka, dan strip");
        case "identifier":
          return s.required("Isi kode unit").matches(LOCAL_ID_REGEX, "Hanya huruf, angka, titik, strip, dan garis bawah");
        case "name":
          return s.required("Isi nama unit").min(2, "Minimal 2 huruf").max(150);
        default:
          return s.required("Isi ID Organization induk").matches(IHS_ID_REGEX, "ID Organization hanya huruf, angka, dan strip");
      }
    }),
});

export type OrganizationGetValues = { mode: OrgSearchMode; value: string };
