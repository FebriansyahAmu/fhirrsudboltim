/**
 * Opsi form MedicationRequest (resep obat).
 *
 * Sistem & kode rute disalin dari data SIMGOS yang DITERIMA Satu Sehat (14.122
 * resep terkirim): identifier `prescription` / `prescription-item` (http), rute
 * ATC `http://www.whocc.no/atc`, tipe dosis `ordered`. SIMGOS tidak pernah
 * mengisi jadwal (timing) / dosis (doseQuantity) / jumlah serah — form ini
 * menambahkannya secara opsional mengikuti FHIR R4.
 */

import {
  CircleCheckIcon,
  CircleDashedIcon,
  CircleHelpIcon,
  CirclePauseIcon,
  CirclePlayIcon,
  CircleStopIcon,
  CircleXIcon,
  FileXIcon,
  type LucideIcon,
} from "lucide-react";
import type {
  MrCategory,
  MrCourse,
  MrIntent,
  MrPriority,
  MrStatus,
  PeriodUnit,
} from "@/app/lib/schemas/medication-request.schema";

export const CATEGORY_SYSTEM = "http://terminology.hl7.org/CodeSystem/medicationrequest-category";
export const COURSE_SYSTEM = "http://terminology.hl7.org/CodeSystem/medicationrequest-course-of-therapy";
export const ROUTE_SYSTEM = "http://www.whocc.no/atc";
export const DOSE_RATE_SYSTEM = "http://terminology.hl7.org/CodeSystem/dose-rate-type";
export const ICD10_SYSTEM = "http://hl7.org/fhir/sid/icd-10";
export const UCUM = "http://unitsofmeasure.org";
export const DRUG_FORM_SYSTEM = "http://terminology.hl7.org/CodeSystem/v3-orderableDrugForm";

/** ID Organization Satu Sehat (sistem identifier & performer penyerahan). Boleh terbuka di klien. */
export const ORG_ID = process.env.NEXT_PUBLIC_SATU_SEHAT_ORG_ID ?? "";
const org = (id: string) => id || "ORG_ID_NOT_SET";
/** Sistem identifier resep & item resep — sama persis dengan SIMGOS. */
export const prescriptionSystem = (id: string) => `http://sys-ids.kemkes.go.id/prescription/${org(id)}`;
export const prescriptionItemSystem = (id: string) => `http://sys-ids.kemkes.go.id/prescription-item/${org(id)}`;

// ─────────────────────────────────────────────
// Status, intent, kategori, prioritas, terapi
// ─────────────────────────────────────────────

interface Opt<V extends string> {
  value: V;
  label: string;
  hint: string;
  icon?: LucideIcon;
}

export const STATUS_OPTIONS: readonly Opt<MrStatus>[] = [
  { value: "active", label: "Aktif", icon: CirclePlayIcon, hint: "Resep berlaku dan sedang dijalankan." },
  { value: "on-hold", label: "Ditahan", icon: CirclePauseIcon, hint: "Resep ditunda sementara." },
  {
    value: "completed",
    label: "Selesai",
    icon: CircleCheckIcon,
    hint: "Resep sudah dilayani seluruhnya — nilai SIMGOS (100% data).",
  },
  { value: "cancelled", label: "Dibatalkan", icon: CircleXIcon, hint: "Resep dibatalkan sebelum dilayani." },
  { value: "stopped", label: "Dihentikan", icon: CircleStopIcon, hint: "Resep dihentikan di tengah terapi." },
  { value: "draft", label: "Draf", icon: CircleDashedIcon, hint: "Resep belum final." },
  { value: "entered-in-error", label: "Salah input", icon: FileXIcon, hint: "Resep keliru dan dibatalkan." },
  { value: "unknown", label: "Tidak diketahui", icon: CircleHelpIcon, hint: "Status tidak diketahui." },
];

/** Intent yang lazim — skema tetap menerima seluruh kode FHIR (mis. dari JSON mentah). */
export const INTENT_OPTIONS: readonly Opt<MrIntent>[] = [
  { value: "order", label: "Order", hint: "Perintah resep dari dokter — nilai SIMGOS (100% data)." },
  { value: "original-order", label: "Order asli", hint: "Order awal sebelum diubah/diturunkan." },
  { value: "plan", label: "Rencana", hint: "Rencana terapi, belum menjadi perintah." },
  { value: "proposal", label: "Usulan", hint: "Usulan terapi (mis. dari apoteker)." },
];

export const CATEGORY_OPTIONS: readonly (Opt<MrCategory> & { display: string })[] = [
  { value: "outpatient", label: "Rawat jalan", display: "Outpatient", hint: "Obat untuk pasien rawat jalan — nilai SIMGOS (100% data)." },
  { value: "inpatient", label: "Rawat inap", display: "Inpatient", hint: "Obat yang diberikan selama rawat inap." },
  { value: "discharge", label: "Pulang", display: "Discharge", hint: "Obat pulang setelah rawat inap." },
  { value: "community", label: "Komunitas", display: "Community", hint: "Obat yang dipakai di rumah/komunitas." },
];

export const PRIORITY_OPTIONS: readonly Opt<MrPriority>[] = [
  { value: "routine", label: "Rutin", hint: "Resep biasa — SIMGOS: order resep non-CITO." },
  { value: "urgent", label: "Segera", hint: "SIMGOS: order resep CITO." },
  { value: "asap", label: "Secepatnya", hint: "Secepat mungkin, di atas segera." },
  { value: "stat", label: "Segera sekali", hint: "Gawat — layani saat itu juga." },
];

export const COURSE_OPTIONS: readonly (Opt<MrCourse> & { display: string })[] = [
  { value: "", label: "Tidak diisi", display: "", hint: "SIMGOS tidak mengisi jenis terapi." },
  { value: "acute", label: "Akut", display: "Short course (acute) therapy", hint: "Terapi jangka pendek." },
  { value: "continuous", label: "Jangka panjang", display: "Continuing long term therapy", hint: "Terapi rutin berkelanjutan (mis. obat kronis, OAT)." },
  { value: "seasonal", label: "Musiman", display: "Seasonal", hint: "Terapi pada musim tertentu." },
];

// ─────────────────────────────────────────────
// Rute (ATC) — persis set yang dipakai & diterima di data SIMGOS
// ─────────────────────────────────────────────

export const ROUTE_OPTIONS: readonly { code: string; label: string; display: string }[] = [
  { code: "O", label: "Oral", display: "Oral" },
  { code: "P", label: "Parenteral", display: "Parenteral" },
  { code: "inj.intravenous", label: "Injeksi IV", display: "Injection Intravenous" },
  { code: "ointment", label: "Salep", display: "Ointment" },
  { code: "lamella", label: "Lamela", display: "Lamella" },
  { code: "ocular", label: "Mata", display: "Ocular" },
  { code: "R", label: "Rektal", display: "Rectal" },
  { code: "Inhal", label: "Inhalasi", display: "Inhalation" },
  { code: "otic", label: "Telinga", display: "Otic" },
];

// ─────────────────────────────────────────────
// Satuan
// ─────────────────────────────────────────────

export interface UnitOption {
  code: string;
  label: string;
  system: string;
}

/** Satuan dosis & jumlah: bentuk sediaan (drug-form) atau UCUM. */
export const QTY_UNITS: readonly UnitOption[] = [
  { code: "TAB", label: "Tablet", system: DRUG_FORM_SYSTEM },
  { code: "CAP", label: "Kapsul", system: DRUG_FORM_SYSTEM },
  { code: "mL", label: "mL", system: UCUM },
  { code: "mg", label: "mg", system: UCUM },
  { code: "g", label: "g", system: UCUM },
];

export const PERIOD_OPTIONS: readonly { value: PeriodUnit; label: string; per: string }[] = [
  { value: "d", label: "hari", per: "sehari" },
  { value: "h", label: "jam", per: "jam" },
  { value: "wk", label: "minggu", per: "seminggu" },
];

export const unitOf = (code: string | null | undefined) => QTY_UNITS.find((u) => u.code === code);
export const routeOf = (code: string | null | undefined) => ROUTE_OPTIONS.find((r) => r.code === code);
export const statusMeta = (v: string | null | undefined) => STATUS_OPTIONS.find((s) => s.value === v);
export const intentMeta = (v: string | null | undefined) => INTENT_OPTIONS.find((i) => i.value === v);
export const priorityMeta = (v: string | null | undefined) => PRIORITY_OPTIONS.find((p) => p.value === v);
export const categoryMeta = (v: string | null | undefined) => CATEGORY_OPTIONS.find((c) => c.value === v);
export const courseMeta = (v: string | null | undefined) => COURSE_OPTIONS.find((c) => c.value === v);
export const periodMeta = (v: string | null | undefined) => PERIOD_OPTIONS.find((p) => p.value === v);

const fmtNum = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });

/** "3 × sehari" / "1 × tiap 8 jam" / "2 × seminggu". */
export function timingText(frequency: number, period: number, unit: string | null | undefined): string {
  const p = periodMeta(unit);
  if (!p) return `${fmtNum(frequency)} × per ${fmtNum(period)} ${unit ?? ""}`.trim();
  if (period === 1) return `${fmtNum(frequency)} × ${p.per}`;
  return `${fmtNum(frequency)} × tiap ${fmtNum(period)} ${p.label}`;
}

/** "1 Tablet" / "0,5 mL". */
export function quantityText(value: number, code: string | null | undefined): string {
  return `${fmtNum(value)} ${unitOf(code)?.label ?? code ?? ""}`.trim();
}

// ─────────────────────────────────────────────
// Templat aturan pakai
// ─────────────────────────────────────────────

export interface DosageTemplate {
  key: string;
  label: string;
  route: string;
  text: string;
  patientInstruction: string;
  /** Kosong = tanpa jadwal. */
  timing?: { frequency: number; period: number; unit: PeriodUnit };
  dose?: { value: number; unit: string };
  /** Jumlah diserahkan + lama pemakaian (hari). */
  dispense?: { value: number; unit: string; days: number };
}

export const DOSAGE_TEMPLATES: readonly DosageTemplate[] = [
  {
    key: "tab-3x1",
    label: "3×1 tablet",
    route: "O",
    text: "3 x 1 tablet sesudah makan",
    patientInstruction: "Diminum 3 kali sehari, 1 tablet, sesudah makan",
    timing: { frequency: 3, period: 1, unit: "d" },
    dose: { value: 1, unit: "TAB" },
    dispense: { value: 15, unit: "TAB", days: 5 },
  },
  {
    key: "cap-2x1",
    label: "2×1 kapsul",
    route: "O",
    text: "2 x 1 kapsul",
    patientInstruction: "Diminum 2 kali sehari, 1 kapsul, sampai habis",
    timing: { frequency: 2, period: 1, unit: "d" },
    dose: { value: 1, unit: "CAP" },
    dispense: { value: 10, unit: "CAP", days: 5 },
  },
  {
    key: "tab-1x1-malam",
    label: "1×1 tablet malam",
    route: "O",
    text: "1 x 1 tablet malam hari",
    patientInstruction: "Diminum 1 kali sehari, 1 tablet, malam hari",
    timing: { frequency: 1, period: 1, unit: "d" },
    dose: { value: 1, unit: "TAB" },
    dispense: { value: 30, unit: "TAB", days: 30 },
  },
  {
    key: "iv-12h",
    label: "Injeksi IV tiap 12 jam",
    route: "inj.intravenous",
    text: "1 g IV tiap 12 jam",
    patientInstruction: "Diberikan perawat lewat infus/IV tiap 12 jam",
    timing: { frequency: 1, period: 12, unit: "h" },
    dose: { value: 1, unit: "g" },
  },
  {
    key: "salep-2x",
    label: "Salep 2× sehari",
    route: "ointment",
    text: "Oleskan tipis 2 x sehari",
    patientInstruction: "Oleskan tipis pada kulit yang sakit pagi dan malam",
    timing: { frequency: 2, period: 1, unit: "d" },
  },
];
