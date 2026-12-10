/**
 * Opsi form Location (ruangan, kamar, tempat tidur).
 *
 * Sistem & nilai persis seperti SIMGOS: identifier
 * `http://sys-ids.kemkes.go.id/location/{org}`, tipe fisik
 * `location-physical-type`, kelas layanan `locationServiceClass-Inpatient`
 * (extension LocationServiceClass), hunian tempat tidur `v2-0116`.
 */

import {
  BedSingleIcon,
  BrickWallIcon,
  BuildingIcon,
  CircleCheckIcon,
  CircleOffIcon,
  CirclePauseIcon,
  DoorOpenIcon,
  LandPlotIcon,
  LayersIcon,
  LayoutPanelLeftIcon,
  type LucideIcon,
  WarehouseIcon,
} from "lucide-react";
import type {
  LocationMode,
  LocationOperationalCode,
  LocationPhysicalTypeCode,
  LocationServiceClass,
  LocationStatus,
} from "@/app/lib/schemas/location.schema";

export const PHYSICAL_TYPE_SYSTEM = "http://terminology.hl7.org/CodeSystem/location-physical-type";
export const OPERATIONAL_SYSTEM = "http://terminology.hl7.org/CodeSystem/v2-0116";
export const SERVICE_CLASS_URL = "https://fhir.kemkes.go.id/r4/StructureDefinition/LocationServiceClass";
export const SERVICE_CLASS_SYSTEM = "http://terminology.kemkes.go.id/CodeSystem/locationServiceClass-Inpatient";

/** Org ID fasilitas untuk identifier — `NEXT_PUBLIC_SATU_SEHAT_ORG_ID` saat build (bukan rahasia). */
export const ORG_ID = process.env.NEXT_PUBLIC_SATU_SEHAT_ORG_ID ?? "";
export const identifierSystem = () => `http://sys-ids.kemkes.go.id/location/${ORG_ID || "{org_id}"}`;

interface Opt<V extends string> {
  value: V;
  label: string;
  hint: string;
  icon?: LucideIcon;
}

export const PHYSICAL_TYPE_OPTIONS: readonly (Opt<LocationPhysicalTypeCode> & { display: string })[] = [
  { value: "si", label: "Area", display: "Site", icon: LandPlotIcon, hint: "Instalasi / area layanan — SIMGOS: ruangan berkode pendek." },
  { value: "bu", label: "Gedung", display: "Building", icon: BuildingIcon, hint: "Bangunan fisik." },
  { value: "wi", label: "Sayap", display: "Wing", icon: LayoutPanelLeftIcon, hint: "Sayap / blok bangunan." },
  { value: "lvl", label: "Lantai", display: "Level", icon: LayersIcon, hint: "Lantai bangunan." },
  { value: "wa", label: "Bangsal", display: "Ward", icon: WarehouseIcon, hint: "Bangsal perawatan." },
  { value: "ro", label: "Ruang", display: "Room", icon: DoorOpenIcon, hint: "Ruang / kamar — SIMGOS: poli & kamar rawat inap." },
  { value: "bd", label: "Tempat tidur", display: "Bed", icon: BedSingleIcon, hint: "Tempat tidur — sertakan hunian & kelas layanan." },
];

export const STATUS_OPTIONS: readonly Opt<LocationStatus>[] = [
  { value: "active", label: "Aktif", icon: CircleCheckIcon, hint: "Lokasi dipakai untuk layanan." },
  { value: "suspended", label: "Ditangguhkan", icon: CirclePauseIcon, hint: "Sementara tidak dipakai (renovasi, dsb.)." },
  { value: "inactive", label: "Nonaktif", icon: CircleOffIcon, hint: "Tidak dipakai lagi." },
];

export const MODE_OPTIONS: readonly Opt<LocationMode>[] = [
  { value: "instance", label: "Lokasi nyata", hint: "instance — satu lokasi fisik tertentu (SIMGOS selalu ini)." },
  { value: "kind", label: "Jenis lokasi", hint: "kind — kelompok lokasi sejenis, bukan satu tempat." },
];

export const OPERATIONAL_OPTIONS: readonly (Opt<LocationOperationalCode> & { display: string })[] = [
  { value: "U", label: "Kosong", display: "Unoccupied", hint: "Siap dipakai — SIMGOS: Kosong." },
  { value: "O", label: "Terisi", display: "Occupied", hint: "Sedang dipakai — SIMGOS: Terisi atau Reservasi." },
  { value: "C", label: "Ditutup", display: "Closed", hint: "Tidak dipakai — SIMGOS: tidak aktif." },
  { value: "H", label: "Dibersihkan", display: "Housekeeping", hint: "Sedang dibersihkan." },
  { value: "I", label: "Isolasi", display: "Isolated", hint: "Dipakai untuk isolasi." },
  { value: "K", label: "Terkontaminasi", display: "Contaminated", hint: "Terkontaminasi, belum bisa dipakai." },
];

export const SERVICE_CLASS_OPTIONS: readonly (Opt<LocationServiceClass> & { display: string })[] = [
  { value: "1", label: "Kelas 1", display: "Kelas 1", hint: "Kelas rawat inap 1." },
  { value: "2", label: "Kelas 2", display: "Kelas 2", hint: "Kelas rawat inap 2." },
  { value: "3", label: "Kelas 3", display: "Kelas 3", hint: "Kelas rawat inap 3." },
  { value: "vip", label: "VIP", display: "Kelas VIP", hint: "Kelas VIP." },
  { value: "vvip", label: "VVIP", display: "Kelas VVIP", hint: "Kelas VVIP." },
];

const metaOf =
  <T extends { value: string }>(list: readonly T[]) =>
  (v: string | null | undefined): T | undefined =>
    list.find((o) => o.value === v);

export const physicalTypeMeta = metaOf(PHYSICAL_TYPE_OPTIONS);
export const statusMeta = metaOf(STATUS_OPTIONS);
export const modeMeta = metaOf(MODE_OPTIONS);
export const operationalMeta = metaOf(OPERATIONAL_OPTIONS);
export const serviceClassMeta = metaOf(SERVICE_CLASS_OPTIONS);

/** Ikon generik untuk lokasi tanpa tipe fisik. */
export const LOCATION_FALLBACK_ICON = BrickWallIcon;
