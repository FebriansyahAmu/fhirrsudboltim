/**
 * Opsi form Organization (unit / departemen fasilitas).
 *
 * Sistem & nilai persis seperti SIMGOS: type `organization-type` (dept =
 * Hospital Department), induk = Organization unit di atasnya. Identifier
 * `http://sys-ids.kemkes.go.id/organization/{org}` berisi kode unit SIMGOS
 * (panel sinkron mengisinya otomatis). Alamat memakai extension
 * administrativeCode (kode wilayah Kemendagri).
 */

import {
  Building2Icon,
  BuildingIcon,
  CircleCheckIcon,
  CircleOffIcon,
  DoorOpenIcon,
  HospitalIcon,
  LandmarkIcon,
  LayersIcon,
  type LucideIcon,
  NetworkIcon,
  ShapesIcon,
  UsersIcon,
} from "lucide-react";
import type { OrgLevel, OrgTypeCode } from "@/app/lib/schemas/organization.schema";

export const ORG_TYPE_SYSTEM = "http://terminology.hl7.org/CodeSystem/organization-type";
export const ADMIN_CODE_URL = "https://fhir.kemkes.go.id/r4/StructureDefinition/administrativeCode";

/** Org ID fasilitas untuk identifier — `NEXT_PUBLIC_SATU_SEHAT_ORG_ID` saat build (bukan rahasia). */
export const ORG_ID = process.env.NEXT_PUBLIC_SATU_SEHAT_ORG_ID ?? "";
export const identifierSystem = () => `http://sys-ids.kemkes.go.id/organization/${ORG_ID || "{org_id}"}`;

interface Opt<V extends string> {
  value: V;
  label: string;
  hint: string;
  icon?: LucideIcon;
}

export const TYPE_OPTIONS: readonly (Opt<OrgTypeCode> & { display: string })[] = [
  { value: "dept", label: "Departemen", display: "Hospital Department", icon: Building2Icon, hint: "Unit di dalam rumah sakit — SIMGOS: semua unit." },
  { value: "prov", label: "Faskes", display: "Healthcare Provider", icon: HospitalIcon, hint: "Fasilitas pelayanan kesehatan (rumah sakit induk)." },
  { value: "team", label: "Tim", display: "Organizational Team", icon: UsersIcon, hint: "Tim / kelompok kerja." },
  { value: "govt", label: "Pemerintah", display: "Government", icon: LandmarkIcon, hint: "Instansi pemerintah." },
  { value: "other", label: "Lainnya", display: "Other", icon: ShapesIcon, hint: "Tipe lain." },
];

/** Jenjang unit SIMGOS: panjang kode master.ruangan.ID (bukan field FHIR). */
export const LEVEL_OPTIONS: readonly (Opt<OrgLevel> & { digits: number; example: string })[] = [
  { value: "rs", label: "Rumah sakit", digits: 1, example: "1", icon: HospitalIcon, hint: "Induk seluruh unit — ID diberikan DTO Kemenkes, tidak dikirim dari sini." },
  { value: "bidang", label: "Bidang", digits: 3, example: "101", icon: LandmarkIcon, hint: "Bidang / direktorat — kode 3 digit, induk: rumah sakit." },
  { value: "instalasi", label: "Instalasi", digits: 5, example: "10105", icon: BuildingIcon, hint: "Instalasi — kode 5 digit, induk: bidang." },
  { value: "unit", label: "Unit", digits: 7, example: "1010501", icon: LayersIcon, hint: "Unit / sub instalasi — kode 7 digit, induk: instalasi." },
  { value: "ruangan", label: "Ruangan", digits: 9, example: "101050101", icon: DoorOpenIcon, hint: "Ruangan / poli — kode 9 digit, induk: unit." },
];

export const ACTIVE_META = {
  true: { label: "Aktif", icon: CircleCheckIcon },
  false: { label: "Nonaktif", icon: CircleOffIcon },
} as const;

const metaOf =
  <T extends { value: string }>(list: readonly T[]) =>
  (v: string | null | undefined): T | undefined =>
    list.find((o) => o.value === v);

export const typeMeta = metaOf(TYPE_OPTIONS);
export const levelMeta = metaOf(LEVEL_OPTIONS);

/** Jenjang dari panjang kode unit SIMGOS (angka saja). */
export const levelOfCode = (code: string | null | undefined) =>
  code && /^\d+$/.test(code) ? LEVEL_OPTIONS.find((l) => l.digits === code.length) : undefined;

/** Ikon generik untuk organisasi tanpa jenjang/tipe dikenal. */
export const ORG_FALLBACK_ICON = NetworkIcon;
