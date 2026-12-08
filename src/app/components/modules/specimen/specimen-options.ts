import {
  BanIcon,
  CircleCheckIcon,
  CircleOffIcon,
  FileXIcon,
  type LucideIcon,
} from "lucide-react";
import type { FastingCode, SpecimenStatusCode } from "@/app/lib/schemas/specimen.schema";

export const SNOMED_SYSTEM = "http://snomed.info/sct";
export const FASTING_SYSTEM = "http://terminology.hl7.org/CodeSystem/v2-0916";
export const COLLECTOR_ORG_URL = "https://fhir.kemkes.go.id/r4/StructureDefinition/CollectorOrganization";

/** ID Organization RS (kosong di pratinjau / env belum diisi). */
export const ORG_ID = process.env.NEXT_PUBLIC_SATU_SEHAT_ORG_ID ?? "";
export const specimenIdSystem = (org: string) => `http://sys-ids.kemkes.go.id/specimen/${org || "ORG_ID"}`;

export const CUSTOM = "__custom__";

export interface SpecimenTypeTemplate {
  key: string;
  label: string;
  code: string;
  display: string;
  hint?: string;
}

/**
 * Jenis spesimen (SNOMED CT, hierarki Specimen). Darah = 100% data SIMGOS;
 * sisanya kode SNOMED standar untuk kiriman manual.
 */
export const TYPE_TEMPLATES: readonly SpecimenTypeTemplate[] = [
  { key: "blood", label: "Darah", code: "119297000", display: "Blood specimen", hint: "Dipakai SIMGOS untuk semua order lab" },
  { key: "serum", label: "Serum", code: "119364003", display: "Serum specimen" },
  { key: "plasma", label: "Plasma", code: "119361006", display: "Plasma specimen" },
  { key: "urine", label: "Urin", code: "122575003", display: "Urine specimen" },
  { key: "stool", label: "Feses", code: "119339001", display: "Stool specimen" },
  { key: "sputum", label: "Sputum", code: "119334006", display: "Sputum specimen" },
];

export const typeTemplateOf = (code: string | null | undefined) =>
  code ? TYPE_TEMPLATES.find((t) => t.code === code.trim()) : undefined;

/** Metode pengambilan (opsional). */
export const BLOOD_COLLECTION = { code: "82078001", display: "Collection of blood specimen for laboratory" } as const;

export const STATUS_OPTIONS: readonly { value: SpecimenStatusCode; label: string; icon: LucideIcon }[] = [
  { value: "available", label: "Tersedia", icon: CircleCheckIcon },
  { value: "unavailable", label: "Tidak tersedia", icon: CircleOffIcon },
  { value: "unsatisfactory", label: "Tidak layak", icon: BanIcon },
  { value: "entered-in-error", label: "Salah input", icon: FileXIcon },
];

export const STATUS_LABEL: Record<string, string> = Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, o.label]));

export const STATUS_HINT: Record<SpecimenStatusCode, string> = {
  available: "Spesimen ada dan bisa diperiksa — nilai SIMGOS untuk semua spesimen.",
  unavailable: "Spesimen sudah habis, dibuang, atau hilang.",
  unsatisfactory: "Spesimen tidak layak periksa (mis. hemolisis, volume kurang).",
  "entered-in-error": "Data salah input — tandai agar diabaikan.",
};

export const FASTING_OPTIONS: readonly { value: FastingCode; label: string; display: string }[] = [
  { value: "F", label: "Puasa", display: "Patient was fasting prior to the procedure." },
  { value: "NF", label: "Tidak puasa", display: "The patient indicated they did not fast prior to the procedure." },
  { value: "NG", label: "Tidak ditanyakan", display: "Not Given - Patient was not asked at the time of the procedure." },
  { value: "FNA", label: "Tidak perlu puasa", display: "Fasting not asked of the patient at time of procedure." },
];

export const fastingOf = (code: string | null | undefined) => FASTING_OPTIONS.find((f) => f.value === code);

export function systemLabel(system: string | null | undefined): string {
  if (system === SNOMED_SYSTEM) return "SNOMED";
  if (system === FASTING_SYSTEM) return "v2-0916";
  return system ? (system.split("/").pop() ?? system) : "Kode";
}
