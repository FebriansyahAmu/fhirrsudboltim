/**
 * lib/schemas/location.schema.ts
 *
 * Validasi form Location (ruangan, kamar, tempat tidur).
 * Referensi FHIR: https://www.hl7.org/fhir/location.html
 *
 * Data SIMGOS (trigger `location*_before_insert/_update`): identifier
 * `location/{org}`, nama, status, tipe fisik (si/ro/bd), managingOrganization,
 * partOf (lokasi induk), dan — untuk kamar & tempat tidur — kelas layanan
 * (extension LocationServiceClass). Tempat tidur membawa hunian
 * (operationalStatus v2-0116).
 *
 * Koordinat diisi sebagai teks desimal (bukan `type=number`) agar tidak
 * berubah oleh roda gulir/spinner dan tetap menerima tanda minus.
 */

import * as Yup from "yup";
import { IHS_ID_REGEX, UUID_REGEX, optionalUuid } from "./medication-request.schema";

export const LOCATION_STATUS_VALUES = ["active", "suspended", "inactive"] as const;
export type LocationStatus = (typeof LOCATION_STATUS_VALUES)[number];

export const LOCATION_MODE_VALUES = ["instance", "kind"] as const;
export type LocationMode = (typeof LOCATION_MODE_VALUES)[number];

/** Tipe fisik (location-physical-type) yang relevan untuk rumah sakit. */
export const LOCATION_PHYSICAL_TYPE_CODES = ["si", "bu", "wi", "lvl", "wa", "ro", "bd"] as const;
export type LocationPhysicalTypeCode = (typeof LOCATION_PHYSICAL_TYPE_CODES)[number];

/** Hunian tempat tidur (v2-0116); "" = tidak dikirim. */
export const LOCATION_OPERATIONAL_CODES = ["U", "O", "C", "H", "I", "K"] as const;
export type LocationOperationalCode = (typeof LOCATION_OPERATIONAL_CODES)[number];

/** Kelas layanan rawat inap (locationServiceClass-Inpatient); "" = tidak dikirim. */
export const LOCATION_SERVICE_CLASSES = ["1", "2", "3", "vip", "vvip"] as const;
export type LocationServiceClass = (typeof LOCATION_SERVICE_CLASSES)[number];

/** Identifier lokal (SIMGOS: `<id>-<induk>` atau kode ruangan). */
const LOCAL_ID_REGEX = /^[A-Za-z0-9._-]{1,64}$/;
/** Angka desimal bertanda, mis. 0.7234 atau -124.512. */
const DECIMAL_REGEX = /^-?\d{1,3}(\.\d{1,10})?$/;

const optionalDecimal = (label: string, min: number, max: number) =>
  Yup.string()
    .trim()
    .default("")
    .test("decimal", `${label} berupa angka desimal, pakai titik — mis. ${min < -90 ? "124.512" : "0.723"}`, (v) => !v || DECIMAL_REGEX.test(v))
    .test("range", `${label} antara ${min} dan ${max}`, (v) => !v || !DECIMAL_REGEX.test(v) || (Number(v) >= min && Number(v) <= max));

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

export const locationFormSchema = Yup.object({
  locationId: optionalUuid("ID Location"),
  identifierValue: Yup.string()
    .trim()
    .required("Kode lokasi wajib diisi — nilai identifier di sistem fasilitas")
    .matches(LOCAL_ID_REGEX, "Hanya huruf, angka, titik, strip, dan garis bawah"),
  physicalType: Yup.string()
    .oneOf(LOCATION_PHYSICAL_TYPE_CODES, "Pilih tipe fisik")
    .required("Pilih tipe fisik"),
  name: Yup.string().trim().required("Nama lokasi wajib diisi").max(150, "Nama maksimal 150 karakter"),
  description: Yup.string().trim().default("").max(500, "Deskripsi maksimal 500 karakter"),
  status: Yup.string().oneOf(LOCATION_STATUS_VALUES, "Pilih status").required("Pilih status"),
  mode: Yup.string().oneOf(LOCATION_MODE_VALUES, "Pilih mode").required("Pilih mode"),
  operationalStatus: Yup.string()
    .default("")
    .oneOf(["", ...LOCATION_OPERATIONAL_CODES], "Hunian tidak dikenal"),
  serviceClass: Yup.string()
    .default("")
    .oneOf(["", ...LOCATION_SERVICE_CLASSES], "Kelas layanan tidak dikenal"),
  partOfId: Yup.string()
    .trim()
    .default("")
    .test("uuid", "ID lokasi induk harus UUID (36 karakter) dari Satu Sehat", (v) => !v || UUID_REGEX.test(v)),
  partOfDisplay: Yup.string().trim().default("").max(150, "Maksimal 150 karakter"),
  managingOrganizationId: Yup.string()
    .trim()
    .required("Organisasi pengelola wajib diisi — unit yang mengelola lokasi ini")
    .matches(IHS_ID_REGEX, "ID Organization hanya huruf, angka, dan strip"),
  telecomPhone: Yup.string()
    .trim()
    .default("")
    .test("phone", "Nomor telepon hanya angka, spasi, +, atau strip (6–20 karakter)", (v) => !v || /^[+\d][\d\s-]{5,19}$/.test(v)),
  telecomEmail: Yup.string().trim().default("").email("Format email tidak valid, mis. ruang@rsud.go.id").max(100),
  telecomUrl: Yup.string().trim().default("").max(200, "URL maksimal 200 karakter"),
  latitude: optionalDecimal("Latitude", -90, 90),
  longitude: optionalDecimal("Longitude", -180, 180),
  altitude: Yup.string()
    .trim()
    .default("")
    .test("alt", "Altitude berupa angka, mis. 0 atau 12.5", (v) => !v || /^-?\d{1,5}(\.\d{1,4})?$/.test(v)),
}).test("position-pair", "", function (v) {
  // Koordinat harus berpasangan: latitude & longitude sama-sama diisi atau kosong.
  const lat = (v.latitude ?? "").trim();
  const lng = (v.longitude ?? "").trim();
  if (Boolean(lat) === Boolean(lng)) return true;
  return this.createError({
    path: lat ? "longitude" : "latitude",
    message: "Isi latitude dan longitude bersamaan — atau kosongkan keduanya",
  });
});

export type LocationFormValues = {
  locationId: string;
  identifierValue: string;
  physicalType: LocationPhysicalTypeCode;
  name: string;
  description: string;
  status: LocationStatus;
  mode: LocationMode;
  operationalStatus: "" | LocationOperationalCode;
  serviceClass: "" | LocationServiceClass;
  partOfId: string;
  partOfDisplay: string;
  managingOrganizationId: string;
  telecomPhone: string;
  telecomEmail: string;
  telecomUrl: string;
  latitude: string;
  longitude: string;
  altitude: string;
};

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

export const LOCATION_SEARCH_MODES = ["id", "identifier", "name", "organization", "partof"] as const;
export type LocationSearchMode = (typeof LOCATION_SEARCH_MODES)[number];

export const locationGetSchema = Yup.object({
  mode: Yup.string().oneOf(LOCATION_SEARCH_MODES).required(),
  value: Yup.string()
    .trim()
    .when("mode", ([mode], s) => {
      switch (mode as LocationSearchMode) {
        case "id":
          return s.required("Isi ID Location").matches(UUID_REGEX, "ID Location harus UUID (36 karakter)");
        case "identifier":
          return s.required("Isi kode lokasi").matches(LOCAL_ID_REGEX, "Hanya huruf, angka, titik, strip, dan garis bawah");
        case "name":
          return s.required("Isi nama lokasi").min(2, "Minimal 2 huruf").max(150);
        case "organization":
          return s.required("Isi ID Organization").matches(IHS_ID_REGEX, "ID Organization hanya huruf, angka, dan strip");
        default:
          return s.required("Isi ID lokasi induk").matches(UUID_REGEX, "ID lokasi induk harus UUID (36 karakter)");
      }
    }),
});

export type LocationGetValues = { mode: LocationSearchMode; value: string };
