import {
  BanIcon,
  BedDoubleIcon,
  CalendarClockIcon,
  CircleCheckIcon,
  CirclePlayIcon,
  ClipboardPlusIcon,
  DoorOpenIcon,
  FileXIcon,
  FootprintsIcon,
  HouseIcon,
  LogOutIcon,
  MonitorSmartphoneIcon,
  SirenIcon,
  type LucideIcon,
} from "lucide-react";
import type {
  DiagnosisRoleCode,
  EncounterClassCode,
  EncounterStatusValue,
  ParticipantTypeCode,
  ServiceClassCode,
  UpgradeClassCode,
} from "@/app/lib/schemas/encounter.schema";

/** Nada warna chip status (pasangan token teks/latar, kontras ≥ 4,5:1). */
export type EncounterTone = "muted" | "info" | "running" | "warning" | "success" | "danger";

export const TONE_CLASS: Record<EncounterTone, string> = {
  muted: "bg-muted text-muted-foreground",
  info: "bg-info-muted text-info",
  running: "bg-running-muted text-running",
  warning: "bg-warning-muted text-warning",
  success: "bg-success-muted text-success",
  danger: "bg-danger-muted text-destructive",
};

export interface EncounterStatusMeta {
  value: EncounterStatusValue;
  label: string;
  icon: LucideIcon;
  tone: EncounterTone;
  hint: string;
}

/** Status Encounter FHIR R4 — urutan = alur kunjungan. */
export const STATUS_OPTIONS: readonly EncounterStatusMeta[] = [
  {
    value: "planned",
    label: "Direncanakan",
    icon: CalendarClockIcon,
    tone: "muted",
    hint: "Kunjungan dijadwalkan; pasien belum datang.",
  },
  {
    value: "arrived",
    label: "Tiba",
    icon: DoorOpenIcon,
    tone: "info",
    hint: "Pasien sudah datang dan terdaftar, belum dilayani.",
  },
  {
    value: "triaged",
    label: "Triase",
    icon: ClipboardPlusIcon,
    tone: "info",
    hint: "Pasien sudah dinilai triase (umumnya di IGD).",
  },
  {
    value: "in-progress",
    label: "Berlangsung",
    icon: CirclePlayIcon,
    tone: "running",
    hint: "Pasien sedang dilayani — status kiriman SIMGOS saat kunjungan dibuka.",
  },
  {
    value: "onleave",
    label: "Izin keluar",
    icon: LogOutIcon,
    tone: "warning",
    hint: "Pasien rawat inap keluar sementara dan akan kembali.",
  },
  {
    value: "finished",
    label: "Selesai",
    icon: CircleCheckIcon,
    tone: "success",
    hint: "Kunjungan selesai — wajib waktu selesai dan minimal satu diagnosis.",
  },
  {
    value: "cancelled",
    label: "Dibatalkan",
    icon: BanIcon,
    tone: "muted",
    hint: "Kunjungan dibatalkan sebelum selesai.",
  },
  {
    value: "entered-in-error",
    label: "Salah input",
    icon: FileXIcon,
    tone: "danger",
    hint: "Data dibuat karena kesalahan — tandai agar diabaikan.",
  },
];

export const statusMeta = (v: string | null | undefined) => STATUS_OPTIONS.find((o) => o.value === v);

export interface EncounterClassMeta {
  value: EncounterClassCode;
  label: string;
  /** Display resmi v3-ActCode. */
  display: string;
  icon: LucideIcon;
}

/** Kelas kunjungan (v3-ActCode). SIMGOS: IGD, rawat inap, rawat jalan. */
export const CLASS_OPTIONS: readonly EncounterClassMeta[] = [
  { value: "AMB", label: "Rawat jalan", display: "ambulatory", icon: FootprintsIcon },
  { value: "EMER", label: "IGD", display: "emergency", icon: SirenIcon },
  { value: "IMP", label: "Rawat inap", display: "inpatient encounter", icon: BedDoubleIcon },
  { value: "VR", label: "Virtual", display: "virtual", icon: MonitorSmartphoneIcon },
  { value: "HH", label: "Kunjungan rumah", display: "home health", icon: HouseIcon },
];

export const classMeta = (v: string | null | undefined) =>
  CLASS_OPTIONS.find((o) => o.value === (v ?? "").toUpperCase());

export const CLASS_SYSTEM = "http://terminology.hl7.org/CodeSystem/v3-ActCode";
export const PARTICIPANT_SYSTEM = "http://terminology.hl7.org/CodeSystem/v3-ParticipationType";
export const DIAGNOSIS_ROLE_SYSTEM = "http://terminology.hl7.org/CodeSystem/diagnosis-role";

/** Peran praktisi (v3-ParticipationType) — SIMGOS selalu ATND. */
export const PARTICIPANT_OPTIONS: readonly { value: ParticipantTypeCode; label: string; display: string }[] = [
  { value: "ATND", label: "Penanggung jawab", display: "attender" },
  { value: "PPRF", label: "Pelaksana utama", display: "primary performer" },
  { value: "SPRF", label: "Pelaksana pendamping", display: "secondary performer" },
  { value: "CON", label: "Konsultan", display: "consultant" },
  { value: "PART", label: "Peserta", display: "participant" },
];

export const participantMeta = (v: string | null | undefined) => PARTICIPANT_OPTIONS.find((o) => o.value === v);

/** Peran diagnosis kunjungan (diagnosis-role) — SIMGOS memakai DD. */
export const DIAGNOSIS_ROLE_OPTIONS: readonly { value: DiagnosisRoleCode; label: string; display: string }[] = [
  { value: "DD", label: "Pulang", display: "Discharge diagnosis" },
  { value: "AD", label: "Masuk", display: "Admission diagnosis" },
  { value: "CC", label: "Keluhan utama", display: "Chief complaint" },
  { value: "CM", label: "Komorbid", display: "Comorbidity diagnosis" },
];

export const diagnosisRoleMeta = (v: string | null | undefined) => DIAGNOSIS_ROLE_OPTIONS.find((o) => o.value === v);

// ── Kelas layanan lokasi (ekstensi ServiceClass Satu Sehat) ──

export const SERVICE_CLASS_URL = "https://fhir.kemkes.go.id/r4/StructureDefinition/ServiceClass";
export const SERVICE_CLASS_INPATIENT = "http://terminology.kemkes.go.id/CodeSystem/locationServiceClass-Inpatient";
export const SERVICE_CLASS_OUTPATIENT = "http://terminology.kemkes.go.id/CodeSystem/locationServiceClass-Outpatient";
export const UPGRADE_CLASS_SYSTEM = "http://terminology.kemkes.go.id/CodeSystem/locationUpgradeClass";

export const SERVICE_CLASS_OPTIONS: readonly {
  value: ServiceClassCode;
  label: string;
  display: string;
  inpatient: boolean;
}[] = [
  { value: "1", label: "Kelas 1", display: "Kelas 1", inpatient: true },
  { value: "2", label: "Kelas 2", display: "Kelas 2", inpatient: true },
  { value: "3", label: "Kelas 3", display: "Kelas 3", inpatient: true },
  { value: "vip", label: "VIP", display: "Kelas VIP", inpatient: true },
  { value: "vvip", label: "VVIP", display: "Kelas VVIP", inpatient: true },
  { value: "reguler", label: "Reguler", display: "Kelas Reguler", inpatient: false },
  { value: "eksekutif", label: "Eksekutif", display: "Kelas Eksekutif", inpatient: false },
];

export const serviceClassMeta = (v: string | null | undefined) => SERVICE_CLASS_OPTIONS.find((o) => o.value === v);

export const UPGRADE_OPTIONS: readonly { value: UpgradeClassCode; label: string; display: string }[] = [
  { value: "kelas-tetap", label: "Kelas tetap", display: "Kelas Tetap Perawatan" },
  { value: "naik-kelas", label: "Naik kelas", display: "Kenaikan Kelas Perawatan" },
  { value: "turun-kelas", label: "Turun kelas", display: "Penurunan Kelas Perawatan" },
  { value: "titip-rawat", label: "Titip rawat", display: "Titip Kelas Perawatan" },
];

export const upgradeMeta = (v: string | null | undefined) => UPGRADE_OPTIONS.find((o) => o.value === v);

/** Sistem identifier kunjungan fasilitas (Org ID dari env, boleh terbuka di klien). */
export const ORG_ID = process.env.NEXT_PUBLIC_SATU_SEHAT_ORG_ID ?? "";
export const identifierSystem = (orgId: string) =>
  `http://sys-ids.kemkes.go.id/encounter/${orgId || "ORG_ID_NOT_SET"}`;
