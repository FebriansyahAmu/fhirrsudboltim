/**
 * Opsi form Medication (definisi obat / KFA).
 *
 * Kode & struktur disalin dari data SIMGOS yang DITERIMA Satu Sehat (5.848 × 201):
 * kode obat KFA produk (93…), bahan KFA (91…), bentuk sediaan BSxxx, dan
 * extension MedicationType (99,98% NC). Kekuatan pada templat ditulis per satuan
 * sediaan (mis. 500 mg / 1 TAB) — SIMGOS menulisnya "500 mg / 500 mg" (tetap
 * diterima, tetapi tidak bermakna sebagai rasio).
 */

import {
  CircleCheckIcon,
  CircleOffIcon,
  FileXIcon,
  FlaskConicalIcon,
  PillIcon,
  SplitIcon,
  type LucideIcon,
} from "lucide-react";
import type { MedStatus, MedType } from "@/app/lib/schemas/medication.schema";

export const KFA_SYSTEM = "http://sys-ids.kemkes.go.id/kfa";
export const FORM_SYSTEM = "http://terminology.kemkes.go.id/CodeSystem/medication-form";
export const MED_PROFILE = "https://fhir.kemkes.go.id/r4/StructureDefinition/Medication";
/** URL extension persis seperti SIMGOS (http) — diterima Satu Sehat. */
export const TYPE_URL = "http://fhir.kemkes.go.id/r4/StructureDefinition/MedicationType";
export const TYPE_SYSTEM = "http://terminology.kemkes.go.id/CodeSystem/medication-type";
export const UCUM = "http://unitsofmeasure.org";
export const DRUG_FORM_SYSTEM = "http://terminology.hl7.org/CodeSystem/v3-orderableDrugForm";

/** ID Organization Satu Sehat (sistem identifier). Boleh terbuka di klien. */
export const ORG_ID = process.env.NEXT_PUBLIC_SATU_SEHAT_ORG_ID ?? "";
/** Sistem identifier obat lokal — sama dengan SIMGOS. */
export const identifierSystem = (orgId: string) => `https://sys-ids.kemkes.go.id/medication/${orgId || "ORG_ID_NOT_SET"}`;

// ─────────────────────────────────────────────
// Status & tipe
// ─────────────────────────────────────────────

export const STATUS_OPTIONS: readonly { value: MedStatus; label: string; icon: LucideIcon; hint: string }[] = [
  { value: "active", label: "Aktif", icon: CircleCheckIcon, hint: "Obat dapat dipakai — nilai SIMGOS (100% data)." },
  { value: "inactive", label: "Nonaktif", icon: CircleOffIcon, hint: "Obat tidak lagi dipakai." },
  { value: "entered-in-error", label: "Salah input", icon: FileXIcon, hint: "Data obat keliru dan dibatalkan." },
];

export const statusMeta = (v: string | null | undefined) => STATUS_OPTIONS.find((s) => s.value === v);

/** Tipe obat (extension MedicationType). Display mengikuti CodeSystem Satu Sehat. */
export const TYPE_OPTIONS: readonly {
  value: MedType;
  label: string;
  display: string;
  icon: LucideIcon;
  hint: string;
}[] = [
  {
    value: "NC",
    label: "Non-racikan",
    display: "Non-compound",
    icon: PillIcon,
    hint: "Obat jadi — 99,98% data SIMGOS.",
  },
  {
    value: "SD",
    label: "Racikan per dosis",
    display: "Gives of such doses",
    icon: FlaskConicalIcon,
    hint: "Racikan, tiap bungkus berisi dosis yang ditulis. Wajib mencantumkan bahan.",
  },
  {
    value: "EP",
    label: "Racikan dibagi",
    display: "Divide into equal parts",
    icon: SplitIcon,
    hint: "Racikan dicampur lalu dibagi sama rata. Wajib mencantumkan bahan.",
  },
];

export const typeMeta = (v: string | null | undefined) => TYPE_OPTIONS.find((t) => t.value === v);

// ─────────────────────────────────────────────
// Bentuk sediaan — 7 terbanyak di data SIMGOS
// ─────────────────────────────────────────────

export const FORM_OPTIONS: readonly { code: string; display: string }[] = [
  { code: "BS066", display: "Tablet" },
  { code: "BS034", display: "Larutan Injeksi" },
  { code: "BS035", display: "Infus" },
  { code: "BS077", display: "Tablet Salut Selaput" },
  { code: "BS019", display: "Kapsul" },
  { code: "BS050", display: "Serbuk Injeksi Liofilisasi" },
  { code: "BS073", display: "Tablet Dispersibel" },
];

export const formByCode = (code: string | null | undefined) => FORM_OPTIONS.find((f) => f.code === code);

// ─────────────────────────────────────────────
// Satuan kekuatan
// ─────────────────────────────────────────────

export interface UnitOption {
  code: string;
  label: string;
  system: string;
}

/** Pembilang: jumlah bahan (UCUM). */
export const NUM_UNITS: readonly UnitOption[] = [
  { code: "mg", label: "mg", system: UCUM },
  { code: "g", label: "g", system: UCUM },
  { code: "ug", label: "mcg", system: UCUM },
  { code: "mL", label: "mL", system: UCUM },
  { code: "[iU]", label: "IU", system: UCUM },
];

/** Penyebut: per satuan sediaan (tablet/kapsul) atau per volume/berat. */
export const DEN_UNITS: readonly UnitOption[] = [
  { code: "TAB", label: "Tablet", system: DRUG_FORM_SYSTEM },
  { code: "CAP", label: "Kapsul", system: DRUG_FORM_SYSTEM },
  { code: "mL", label: "mL", system: UCUM },
  { code: "g", label: "g", system: UCUM },
];

export const unitOf = (units: readonly UnitOption[], code: string | null | undefined) =>
  units.find((u) => u.code === code);

// ─────────────────────────────────────────────
// Templat obat — 6 terbanyak di data SIMGOS
// ─────────────────────────────────────────────

export interface IngredientTemplate {
  code: string;
  display: string;
  num: number;
  numUnit: string;
  den: number;
  denUnit: string;
}

export interface MedicationTemplate {
  key: string;
  label: string;
  code: string;
  display: string;
  form: string;
  ingredients: readonly IngredientTemplate[];
}

export const TEMPLATES: readonly MedicationTemplate[] = [
  {
    key: "paracetamol",
    label: "Paracetamol 500 mg",
    code: "93007093",
    display: "Paracetamol 500 mg Tablet (TRIFA RAYA LABORATORIES)",
    form: "BS066",
    ingredients: [{ code: "91000101", display: "Paracetamol", num: 500, numUnit: "mg", den: 1, denUnit: "TAB" }],
  },
  {
    key: "ranitidine",
    label: "Ranitidin inj 25 mg/mL",
    code: "93015730",
    display: "Ranitidine Hydrochloride 25 mg/mL Injeksi (PROMEDRAHARDJO FARMASI INDUSTRI)",
    form: "BS034",
    ingredients: [
      { code: "91000376", display: "Ranitidine Hydrochloride", num: 25, numUnit: "mg", den: 1, denUnit: "mL" },
    ],
  },
  {
    key: "ringer-lactate",
    label: "Ringer laktat 500 mL",
    code: "93004897",
    display: "Ringer Lactate (500 mL, SATORIA ANEKA INDUSTRI)",
    form: "BS035",
    ingredients: [
      { code: "91000171", display: "Sodium Chloride", num: 3000, numUnit: "mg", den: 500, denUnit: "mL" },
      { code: "91000198", display: "Potassium Chloride", num: 150, numUnit: "mg", den: 500, denUnit: "mL" },
      { code: "91000265", display: "Sodium Lactate", num: 1550, numUnit: "mg", den: 500, denUnit: "mL" },
      { code: "91000438", display: "Calcium Chloride Dihydrate", num: 100, numUnit: "mg", den: 500, denUnit: "mL" },
    ],
  },
  {
    key: "ondansetron",
    label: "Ondansetron inj 2 mg/mL",
    code: "93010938",
    display: "Ondansetron Hydrochloride 2 mg/mL Injeksi (2 mL, BERNOFARM)",
    form: "BS034",
    ingredients: [
      { code: "91001031", display: "Ondansetron Hydrochloride", num: 2, numUnit: "mg", den: 1, denUnit: "mL" },
    ],
  },
  {
    key: "zinc",
    label: "Zinc 20 mg dispersibel",
    code: "93006523",
    display: "Zinc Sulfate Monohydrate 20 mg Tablet Dispersible (NOVAPHARIN)",
    form: "BS073",
    ingredients: [{ code: "91000201", display: "Zinc Sulfate", num: 20, numUnit: "mg", den: 1, denUnit: "TAB" }],
  },
  {
    key: "amoxicillin",
    label: "Amoksisilin 500 mg",
    code: "93013607",
    display: "Amoxicillin Trihydrate 500 mg Tablet (STRIP, TROPICA MAS PHARMACEUTICALS)",
    form: "BS066",
    ingredients: [{ code: "91000237", display: "Amoxicillin", num: 500, numUnit: "mg", den: 1, denUnit: "TAB" }],
  },
];

export const MAX_INGREDIENTS = 10;
