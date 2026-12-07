import {
  BanIcon,
  BrainIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  CirclePauseIcon,
  CirclePlayIcon,
  CircleStopIcon,
  FileXIcon,
  GraduationCapIcon,
  HandHeartIcon,
  ListTodoIcon,
  MessagesSquareIcon,
  ScanSearchIcon,
  ScissorsIcon,
  type LucideIcon,
} from "lucide-react";
import type { ProcedureCategoryCode, ProcedureStatusCode } from "@/app/lib/schemas/procedure.schema";

export const SNOMED_SYSTEM = "http://snomed.info/sct";
export const ICD10_SYSTEM = "http://hl7.org/fhir/sid/icd-10";

export const CODE_SYSTEMS = {
  "icd-9-cm": { label: "ICD-9-CM", uri: "http://hl7.org/fhir/sid/icd-9-cm" },
  snomed: { label: "SNOMED CT", uri: SNOMED_SYSTEM },
} as const;
export type ProcedureCodeSystem = keyof typeof CODE_SYSTEMS;

/** Label sistem dari URI (untuk ringkasan); "Kode" bila tidak dikenal. */
export const systemLabel = (uri: string | null | undefined) => {
  if (uri === ICD10_SYSTEM) return "ICD-10";
  return Object.values(CODE_SYSTEMS).find((s) => s.uri === uri)?.label ?? "Kode";
};

/**
 * Kategori tindakan — value set FHIR R4 `procedure-category` (SNOMED CT),
 * tanpa Chiropractic manipulation. SIMGOS selalu memakai Diagnostic procedure.
 */
export const CATEGORIES = [
  { value: "103693007", display: "Diagnostic procedure", label: "Diagnostik", icon: ScanSearchIcon },
  { value: "387713003", display: "Surgical procedure", label: "Bedah", icon: ScissorsIcon },
  { value: "409063005", display: "Counselling", label: "Konseling", icon: MessagesSquareIcon },
  { value: "409073007", display: "Education", label: "Edukasi", icon: GraduationCapIcon },
  { value: "24642003", display: "Psychiatry procedure or service", label: "Psikiatri", icon: BrainIcon },
  { value: "410606002", display: "Social service procedure", label: "Layanan sosial", icon: HandHeartIcon },
] as const satisfies readonly { value: ProcedureCategoryCode; display: string; label: string; icon: LucideIcon }[];
export const categoryOf = (code: string | null | undefined) => CATEGORIES.find((c) => c.value === code);

export const STATUS_OPTIONS: readonly { value: ProcedureStatusCode; label: string; icon: LucideIcon }[] = [
  { value: "completed", label: "Selesai", icon: CircleCheckIcon },
  { value: "in-progress", label: "Berlangsung", icon: CirclePlayIcon },
  { value: "preparation", label: "Persiapan", icon: ListTodoIcon },
  { value: "on-hold", label: "Ditunda", icon: CirclePauseIcon },
  { value: "stopped", label: "Dihentikan", icon: CircleStopIcon },
  { value: "not-done", label: "Tidak dilakukan", icon: BanIcon },
  { value: "entered-in-error", label: "Salah input", icon: FileXIcon },
  { value: "unknown", label: "Tidak diketahui", icon: CircleHelpIcon },
];

export const STATUS_LABEL: Record<string, string> = Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, o.label]));

export const STATUS_HINT: Record<ProcedureStatusCode, string> = {
  completed: "Tindakan sudah selesai dikerjakan.",
  "in-progress": "Tindakan sedang berlangsung.",
  preparation: "Tahap persiapan sebelum tindakan dimulai.",
  "on-hold": "Tindakan dijeda sementara, akan dilanjutkan.",
  stopped: "Tindakan dimulai lalu dihentikan sebelum selesai.",
  "not-done": "Tindakan tidak jadi dilakukan.",
  "entered-in-error": "Data salah input — tandai agar diabaikan.",
  unknown: "Status tindakan tidak diketahui.",
};

/**
 * Templat cepat ICD-9-CM — kode yang paling sering dikirim SIMGOS, ditambah
 * Rontgen dada (contoh resmi Satu Sehat). Hanya mengisi kode & nama.
 */
export interface ProcedurePreset {
  key: string;
  label: string;
  code: string;
  display: string;
}

export const PROCEDURE_PRESETS: readonly ProcedurePreset[] = [
  { key: "infus-elektrolit", label: "Infus elektrolit", code: "99.18", display: "Injection or infusion of electrolytes" },
  { key: "konsultasi", label: "Konsultasi singkat", code: "89.01", display: "Interview and evaluation, described as brief" },
  { key: "antiplatelet", label: "Infus antiplatelet", code: "99.20", display: "Injection or infusion of platelet inhibitor" },
  { key: "ekg", label: "EKG", code: "89.52", display: "Electrocardiogram" },
  { key: "monitor-ekg", label: "Monitor EKG", code: "89.54", display: "Electrographic monitoring" },
  { key: "pungsi-vena", label: "Pungsi vena", code: "38.99", display: "Other puncture of vein" },
  {
    key: "injeksi",
    label: "Injeksi terapeutik",
    code: "99.29",
    display: "Injection or infusion of other therapeutic or prophylactic substance",
  },
  { key: "rontgen-dada", label: "Rontgen dada", code: "87.44", display: "Routine chest x-ray, so described" },
  { key: "fisioterapi", label: "Fisioterapi", code: "93.39", display: "Other physical therapy" },
];

export const CUSTOM_PRESET = "lainnya";
export const presetOf = (key: string) => PROCEDURE_PRESETS.find((p) => p.key === key);
/** Templat dengan kode ICD-9-CM tertentu (untuk judul ringkasan). */
export const presetForCode = (system: string | null | undefined, code: string | null | undefined) =>
  system === CODE_SYSTEMS["icd-9-cm"].uri ? PROCEDURE_PRESETS.find((p) => p.code === code) : undefined;
