/**
 * lib/schemas/practitioner.schema.ts
 *
 * Validasi form Practitioner — hanya GET (search). Practitioner adalah data
 * master nasional (SISDMK): faskes tidak membuat/mengubahnya, hanya mencari.
 *
 * Cara cari Satu Sehat:
 *   - nik  : identifier=https://fhir.kemkes.go.id/id/nik|<NIK> (juga melengkapi
 *            ID nakes di SIMGOS bila ditemukan)
 *   - id   : GET /Practitioner/<id>
 *   - nama : name + gender + birthdate (ketiganya wajib)
 */

import * as Yup from "yup";
import { NIK_REGEX, comparePlain, plainDateOf, todayWita } from "./patient.schema";

export const PRACTITIONER_SEARCH_MODES = ["nik", "id", "nama"] as const;
export type PractitionerSearchMode = (typeof PRACTITIONER_SEARCH_MODES)[number];

/** ID IHS nakes: angka (mis. 10009880728) — huruf/strip diterima untuk sandbox. */
const IHS_ID_REGEX = /^[A-Za-z0-9-]{1,64}$/;

const when = (modes: PractitionerSearchMode[], schema: Yup.StringSchema) =>
  Yup.string()
    .trim()
    .default("")
    .when("mode", { is: (m: PractitionerSearchMode) => modes.includes(m), then: () => schema, otherwise: (s) => s });

const birthPart = (label: string, test: (v: string) => boolean, message: string) =>
  Yup.string()
    .trim()
    .default("")
    .when("mode", {
      is: (m: PractitionerSearchMode) => m === "nama",
      then: (s) => s.required(`${label} wajib diisi`).test("part", message, (v) => !v || test(v)),
      otherwise: (s) => s,
    });

const toInt = (v: string) => (/^\d+$/.test(v) ? Number(v) : null);

export const practitionerGetSchema = Yup.object({
  mode: Yup.string().oneOf(PRACTITIONER_SEARCH_MODES).required(),
  practitionerId: when(
    ["id"],
    Yup.string().trim().required("ID nakes wajib diisi").matches(IHS_ID_REGEX, "ID nakes hanya huruf, angka, dan strip"),
  ),
  nik: when(["nik"], Yup.string().trim().required("NIK wajib diisi").matches(NIK_REGEX, "NIK harus 16 digit angka")),
  name: when(["nama"], Yup.string().trim().required("Nama wajib diisi")),
  gender: when(["nama"], Yup.string().required("Pilih jenis kelamin")),
  birthDay: birthPart("Tanggal lahir", (v) => (toInt(v) ?? 0) >= 1 && (toInt(v) ?? 0) <= 31, "Tanggal 1–31"),
  birthMonth: birthPart("Bulan lahir", (v) => (toInt(v) ?? 0) >= 1 && (toInt(v) ?? 0) <= 12, "Bulan 1–12"),
  birthYear: birthPart("Tahun lahir", (v) => /^\d{4}$/.test(v) && Number(v) >= 1900, "Tahun 4 digit, mulai 1900").test(
    "valid-date",
    "",
    function test() {
      const { mode, birthDay, birthMonth, birthYear } = this.parent as Record<string, string>;
      if (mode !== "nama" || !birthDay || !birthMonth || !birthYear) return true;
      const p = plainDateOf(birthDay, birthMonth, birthYear);
      if (!p) return this.createError({ message: "Tanggal lahir tidak ada di kalender" });
      return comparePlain(p, todayWita()) <= 0 || this.createError({ message: "Tanggal lahir tidak boleh setelah hari ini" });
    },
  ),
});

export type PractitionerGetValues = {
  mode: PractitionerSearchMode;
  practitionerId: string;
  nik: string;
  name: string;
  gender: "male" | "female" | "";
  birthDay: string;
  birthMonth: string;
  birthYear: string;
};
