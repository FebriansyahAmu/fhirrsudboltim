/**
 * Opsi form Patient.
 *
 * Sistem & nilai persis seperti trigger SIMGOS `patient_before_update` dan
 * fungsi `getPatientAddress/Telecom/Communication` (5.359 pasien terkirim):
 * identifier NIK `https://fhir.kemkes.go.id/id/nik` (bayi: NIK ibu
 * `/id/nik-ibu`), status kawin v3-MaritalStatus, alamat dengan extension
 * administrativeCode (provinsi 2 · kab/kota 4 · kecamatan 6 · desa 10 digit).
 */

import {
  BabyIcon,
  FingerprintIcon,
  HashIcon,
  HeartHandshakeIcon,
  HeartIcon,
  HeartOffIcon,
  IdCardIcon,
  MarsIcon,
  UserRoundIcon,
  UserRoundSearchIcon,
  UsersRoundIcon,
  VenusIcon,
  type LucideIcon,
} from "lucide-react";
import type {
  MaritalCode,
  MultipleBirth,
  PatientGenderChoice,
  PatientIdKind,
  PatientSearchMode,
  PlainDate,
} from "@/app/lib/schemas/patient.schema";

export const PROFILE_URL = "https://fhir.kemkes.go.id/r4/StructureDefinition/Patient";
export const ADMIN_CODE_URL = "https://fhir.kemkes.go.id/r4/StructureDefinition/administrativeCode";
export const MARITAL_SYSTEM = "http://terminology.hl7.org/CodeSystem/v3-MaritalStatus";
export const LANGUAGE_SYSTEM = "urn:ietf:bcp:47";

export const ID_SYSTEM: Record<PatientIdKind, string> = {
  nik: "https://fhir.kemkes.go.id/id/nik",
  "nik-ibu": "https://fhir.kemkes.go.id/id/nik-ibu",
};

/** Kabupaten Bolaang Mongondow Timur, Sulawesi Utara — wilayah mayoritas pasien. */
export const BOLTIM = { province: "71", city: "7110" } as const;

interface Opt<V extends string> {
  value: V;
  label: string;
  hint: string;
  icon: LucideIcon;
}

export const ID_KIND_OPTIONS: readonly Opt<PatientIdKind>[] = [
  { value: "nik", label: "NIK pasien", icon: IdCardIcon, hint: "NIK KTP/KK pasien sendiri — dicocokkan ke Dukcapil." },
  {
    value: "nik-ibu",
    label: "Bayi · NIK ibu",
    icon: BabyIcon,
    hint: "Bayi baru lahir yang belum punya NIK: pakai NIK ibu (identifier nik-ibu).",
  },
];

export const GENDER_OPTIONS: readonly Opt<PatientGenderChoice>[] = [
  { value: "male", label: "Laki-laki", icon: MarsIcon, hint: "male" },
  { value: "female", label: "Perempuan", icon: VenusIcon, hint: "female" },
];

export const MARITAL_OPTIONS: readonly (Opt<MaritalCode> & { display: string })[] = [
  { value: "", label: "Tidak diisi", display: "", icon: UserRoundIcon, hint: "maritalStatus tidak disertakan (opsional)." },
  { value: "S", label: "Belum kawin", display: "Never Married", icon: UserRoundIcon, hint: "S — Never Married (34% pasien)." },
  { value: "M", label: "Kawin", display: "Married", icon: HeartIcon, hint: "M — Married (61% pasien)." },
  { value: "D", label: "Cerai hidup", display: "Divorced", icon: HeartOffIcon, hint: "D — Divorced." },
  { value: "W", label: "Cerai mati", display: "Widowed", icon: HeartHandshakeIcon, hint: "W — Widowed." },
];

export const MULTIPLE_BIRTH_OPTIONS: readonly Opt<MultipleBirth>[] = [
  { value: "0", label: "Tunggal", icon: UserRoundIcon, hint: "multipleBirthInteger 0 — seperti SIMGOS." },
  { value: "1", label: "Kembar ke-1", icon: UsersRoundIcon, hint: "Anak pertama dari kelahiran kembar." },
  { value: "2", label: "Kembar ke-2", icon: UsersRoundIcon, hint: "Anak kedua dari kelahiran kembar." },
  { value: "3", label: "Kembar ke-3", icon: UsersRoundIcon, hint: "Anak ketiga dari kelahiran kembar." },
];

export const SEARCH_MODE_OPTIONS: readonly Opt<PatientSearchMode>[] = [
  { value: "nik", label: "NIK", icon: FingerprintIcon, hint: "identifier nik — juga melengkapi ID pasien di SIMGOS bila ditemukan." },
  { value: "id", label: "ID pasien", icon: HashIcon, hint: "Ambil satu pasien berdasarkan ID IHS (mis. P02478375538)." },
  {
    value: "nama",
    label: "Nama & lahir",
    icon: UserRoundSearchIcon,
    hint: "Nama, tanggal lahir, dan jenis kelamin — saat NIK tidak ditemukan tapi pasien sudah ada (duplikat).",
  },
  { value: "nik-ibu", label: "NIK ibu", icon: BabyIcon, hint: "Bayi baru lahir yang didaftarkan dengan NIK ibu." },
];

export const genderMeta = (v: unknown) => GENDER_OPTIONS.find((o) => o.value === v) ?? null;
export const maritalMeta = (v: unknown) => MARITAL_OPTIONS.find((o) => o.value === v) ?? null;
export const searchModeMeta = (v: unknown) => SEARCH_MODE_OPTIONS.find((o) => o.value === v) ?? null;
export const idKindMeta = (v: unknown) => ID_KIND_OPTIONS.find((o) => o.value === v) ?? null;

const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

/** "12 Maret 1985" — langsung dari angka kalender (tanpa Date → tanpa geser zona). */
export const formatPlainDate = (p: PlainDate) => `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;

/** "41 tahun" / "3 bulan" / "baru lahir". */
export function formatAge({ years, months }: { years: number; months: number }): string {
  if (years > 0) return `${years} tahun`;
  if (months > 0) return `${months} bulan`;
  return "kurang dari 1 bulan";
}
