import {
  ActivityIcon,
  BanIcon,
  CircleCheckIcon,
  ClipboardListIcon,
  ClockIcon,
  FileXIcon,
  FlaskConicalIcon,
  FootprintsIcon,
  HeartPulseIcon,
  PencilLineIcon,
  PillIcon,
  ScanLineIcon,
  StethoscopeIcon,
  SyringeIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import type { ObservationCategoryCode, ObservationStatusCode } from "@/app/lib/schemas/observation.schema";

export const CATEGORY_SYSTEM = "http://terminology.hl7.org/CodeSystem/observation-category";
export const UCUM_SYSTEM = "http://unitsofmeasure.org";

export const CODE_SYSTEMS = {
  loinc: { label: "LOINC", uri: "http://loinc.org" },
  snomed: { label: "SNOMED CT", uri: "http://snomed.info/sct" },
} as const;
export type CodeSystemKey = keyof typeof CODE_SYSTEMS;

/** Kategori observasi FHIR (observation-category) — kode, tampilan resmi, label. */
export const CATEGORIES = [
  { value: "vital-signs", display: "Vital Signs", label: "Tanda vital", icon: HeartPulseIcon },
  { value: "laboratory", display: "Laboratory", label: "Laboratorium", icon: FlaskConicalIcon },
  { value: "exam", display: "Exam", label: "Pemeriksaan fisik", icon: StethoscopeIcon },
  { value: "survey", display: "Survey", label: "Survei / skor", icon: ClipboardListIcon },
  { value: "social-history", display: "Social History", label: "Riwayat sosial", icon: UsersIcon },
  { value: "imaging", display: "Imaging", label: "Pencitraan", icon: ScanLineIcon },
  { value: "procedure", display: "Procedure", label: "Prosedur", icon: SyringeIcon },
  { value: "therapy", display: "Therapy", label: "Terapi", icon: PillIcon },
  { value: "activity", display: "Activity", label: "Aktivitas", icon: FootprintsIcon },
] as const satisfies readonly { value: ObservationCategoryCode; display: string; label: string; icon: LucideIcon }[];
export const categoryOf = (code: string) => CATEGORIES.find((c) => c.value === code);


/** Status yang lazim dipakai (registered/unknown tetap diterima di mode JSON). */
export const STATUS_OPTIONS: readonly { value: ObservationStatusCode; label: string; icon: LucideIcon }[] = [
  { value: "final", label: "Final", icon: CircleCheckIcon },
  { value: "preliminary", label: "Pendahuluan", icon: ClockIcon },
  { value: "amended", label: "Diubah", icon: PencilLineIcon },
  { value: "corrected", label: "Dikoreksi", icon: ActivityIcon },
  { value: "cancelled", label: "Dibatalkan", icon: BanIcon },
  { value: "entered-in-error", label: "Salah input", icon: FileXIcon },
];

export const STATUS_LABEL: Record<string, string> = {
  ...Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, o.label])),
  registered: "Terdaftar",
  unknown: "Tidak diketahui",
};

export const STATUS_HINT: Partial<Record<ObservationStatusCode, string>> = {
  final: "Hasil sudah lengkap dan diverifikasi.",
  preliminary: "Hasil awal — masih bisa berubah.",
  amended: "Hasil final yang kemudian diubah.",
  corrected: "Hasil final yang dikoreksi karena salah.",
  cancelled: "Observasi dibatalkan sebelum selesai.",
  "entered-in-error": "Data salah input — tandai agar diabaikan.",
};

/**
 * Templat cepat tanda vital (kode LOINC + satuan UCUM seperti contoh TTV Satu
 * Sehat). `range` = rentang umum dewasa untuk petunjuk lunak — bukan validasi.
 */
export interface ObservationPreset {
  key: string;
  label: string;
  code: string;
  display: string;
  unit: string;
  ucum: string;
  range?: [number, number];
}

export const VITAL_PRESETS: readonly ObservationPreset[] = [
  { key: "nadi", label: "Nadi", code: "8867-4", display: "Heart rate", unit: "beats/minute", ucum: "/min", range: [60, 100] },
  { key: "napas", label: "Napas", code: "9279-1", display: "Respiratory rate", unit: "breaths/minute", ucum: "/min", range: [12, 20] },
  { key: "sistolik", label: "Sistolik", code: "8480-6", display: "Systolic blood pressure", unit: "mm[Hg]", ucum: "mm[Hg]", range: [90, 140] },
  { key: "diastolik", label: "Diastolik", code: "8462-4", display: "Diastolic blood pressure", unit: "mm[Hg]", ucum: "mm[Hg]", range: [60, 90] },
  { key: "suhu", label: "Suhu", code: "8310-5", display: "Body temperature", unit: "C", ucum: "Cel", range: [36, 37.5] },
  {
    key: "spo2",
    label: "SpO₂",
    code: "59408-5",
    display: "Oxygen saturation in Arterial blood by Pulse oximetry",
    unit: "%",
    ucum: "%",
    range: [95, 100],
  },
  { key: "berat", label: "Berat badan", code: "29463-7", display: "Body weight", unit: "kg", ucum: "kg" },
  { key: "tinggi", label: "Tinggi badan", code: "8302-2", display: "Body height", unit: "cm", ucum: "cm" },
];

export const CUSTOM_PRESET = "lainnya";
export const presetOf = (key: string) => VITAL_PRESETS.find((p) => p.key === key);

/** Templat yang cocok dengan kode LOINC tertentu (untuk ringkasan & petunjuk rentang). */
export const presetForCode = (system: string | undefined, code: string | undefined) =>
  system === CODE_SYSTEMS.loinc.uri || system === "loinc"
    ? VITAL_PRESETS.find((p) => p.code === code)
    : undefined;

/** Angka dari isian (koma desimal diterima); null bila bukan angka. */
export function parseDecimal(v: string | undefined | null): number | null {
  const s = (v ?? "").trim().replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

const num = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 4 });
export const fmtNumber = (n: number) => num.format(n);
