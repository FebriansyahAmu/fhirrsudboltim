import {
  CalendarClockIcon,
  CircleCheckIcon,
  CirclePauseIcon,
  CirclePlayIcon,
  CircleXIcon,
  FileXIcon,
  HourglassIcon,
  type LucideIcon,
} from "lucide-react";
import type { EncounterTone } from "@/app/components/modules/encounter/encounter-options";
import type { DiagnosisRoleCode, EpisodeStatusCode } from "@/app/lib/schemas/episode-of-care.schema";

export const EOC_TYPE_SYSTEM = "http://terminology.kemkes.go.id/CodeSystem/episodeofcare-type";
export const DIAGNOSIS_ROLE_SYSTEM = "http://terminology.hl7.org/CodeSystem/diagnosis-role";

/** ID Organization RS (kosong di pratinjau / env belum diisi). */
export const ORG_ID = process.env.NEXT_PUBLIC_SATU_SEHAT_ORG_ID ?? "";
export const episodeIdSystem = (org: string) => `http://sys-ids.kemkes.go.id/episode-of-care/${org || "ORG_ID"}`;

export const CUSTOM = "__custom__";

export interface EpisodeTypeTemplate {
  key: string;
  label: string;
  code: string;
  display: string;
  hint?: string;
}

/**
 * Jenis episode (CodeSystem Kemkes `episodeofcare-type`). Kanker = 100% data
 * SIMGOS (dari 619 kode ICD di `diagnosa_to_eof`); sisanya untuk kiriman manual.
 */
export const TYPE_TEMPLATES: readonly EpisodeTypeTemplate[] = [
  {
    key: "cancer",
    label: "Kanker",
    code: "cancer",
    display: "Cancer Management Care",
    hint: "Dibangun SIMGOS dari diagnosis utama kanker",
  },
  { key: "tb-so", label: "TB sensitif obat", code: "TB-SO", display: "Tuberculosis Drug Sensitive" },
  { key: "tb-ro", label: "TB resisten obat", code: "TB-RO", display: "Tuberculosis Drug Resistant" },
  { key: "anc", label: "Antenatal", code: "ANC", display: "Antenatal Care" },
];

export const typeTemplateOf = (code: string | null | undefined) =>
  code ? TYPE_TEMPLATES.find((t) => t.code.toLowerCase() === code.trim().toLowerCase()) : undefined;

export interface EpisodeStatusMeta {
  value: EpisodeStatusCode;
  label: string;
  icon: LucideIcon;
  tone: EncounterTone;
  hint: string;
}

export const STATUS_OPTIONS: readonly EpisodeStatusMeta[] = [
  { value: "planned", label: "Direncanakan", icon: CalendarClockIcon, tone: "muted", hint: "Episode sudah direncanakan, perawatan belum dimulai." },
  { value: "waitlist", label: "Daftar tunggu", icon: HourglassIcon, tone: "info", hint: "Pasien menunggu dimulainya perawatan." },
  {
    value: "active",
    label: "Aktif",
    icon: CirclePlayIcon,
    tone: "running",
    hint: "Perawatan sedang berjalan — nilai SIMGOS. Satu pasien hanya boleh punya satu episode aktif per jenis.",
  },
  { value: "onhold", label: "Ditunda", icon: CirclePauseIcon, tone: "warning", hint: "Perawatan dihentikan sementara." },
  { value: "finished", label: "Selesai", icon: CircleCheckIcon, tone: "success", hint: "Perawatan tuntas — isi tanggal selesai." },
  { value: "cancelled", label: "Batal", icon: CircleXIcon, tone: "danger", hint: "Episode dibatalkan — isi tanggal batal." },
  { value: "entered-in-error", label: "Salah input", icon: FileXIcon, tone: "muted", hint: "Data salah input — tandai agar diabaikan." },
];

export const statusMeta = (v: string | null | undefined) => STATUS_OPTIONS.find((o) => o.value === v);

export const DIAGNOSIS_ROLE_OPTIONS: readonly { value: DiagnosisRoleCode; label: string; display: string }[] = [
  { value: "DD", label: "Diagnosis keluar", display: "Discharge diagnosis" },
  { value: "AD", label: "Diagnosis masuk", display: "Admission diagnosis" },
  { value: "CM", label: "Komorbid", display: "Comorbidity diagnosis" },
  { value: "CC", label: "Keluhan utama", display: "Chief complaint" },
];

export const diagnosisRoleOf = (code: string | null | undefined) => DIAGNOSIS_ROLE_OPTIONS.find((r) => r.value === code);
