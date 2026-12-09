/**
 * Opsi form AllergyIntolerance (alergi pasien).
 *
 * Sistem & nilai persis seperti SIMGOS (368 alergi terkirim): status klinis
 * `allergyintolerance-clinical`, verifikasi `allergyintolerance-verification`,
 * identifier `http://sys-ids.kemkes.go.id/allergy/{org}`, alergen obat = KFA,
 * selain itu SNOMED CT. Templat alergen = kode yang pernah diterima Satu Sehat.
 */

import {
  CircleCheckIcon,
  CircleDotIcon,
  CirclePauseIcon,
  FileXIcon,
  PillIcon,
  ShieldCheckIcon,
  ShieldQuestionMarkIcon,
  ShieldXIcon,
  SyringeIcon,
  TreesIcon,
  UtensilsIcon,
  type LucideIcon,
} from "lucide-react";
import type { AiCategory, AiClinical, AiCodeSystem, AiVerification } from "@/app/lib/schemas/allergy-intolerance.schema";

export const CLINICAL_SYSTEM = "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical";
export const VERIFICATION_SYSTEM = "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification";
export const SNOMED_SYSTEM = "http://snomed.info/sct";
export const KFA_SYSTEM = "http://sys-ids.kemkes.go.id/kfa";

/**
 * Org ID fasilitas untuk identifier — dari `NEXT_PUBLIC_SATU_SEHAT_ORG_ID` saat
 * build (bukan rahasia). SIMGOS: `http://sys-ids.kemkes.go.id/allergy/{org}`.
 */
export const ORG_ID = process.env.NEXT_PUBLIC_SATU_SEHAT_ORG_ID ?? "";
export const identifierSystem = () => `http://sys-ids.kemkes.go.id/allergy/${ORG_ID || "{org_id}"}`;

interface Opt<V extends string> {
  value: V;
  label: string;
  hint: string;
  icon?: LucideIcon;
}

export const CATEGORY_OPTIONS: readonly (Opt<AiCategory> & { system: AiCodeSystem })[] = [
  { value: "medication", label: "Obat", icon: PillIcon, system: "kfa", hint: "Alergi obat — kode alergen dari KFA." },
  { value: "food", label: "Makanan", icon: UtensilsIcon, system: "snomed", hint: "Alergi makanan — kode SNOMED CT." },
  {
    value: "environment",
    label: "Lingkungan",
    icon: TreesIcon,
    system: "snomed",
    hint: "Debu, tungau, udara dingin, dan sejenisnya — kode SNOMED CT.",
  },
  {
    value: "biologic",
    label: "Biologis",
    icon: SyringeIcon,
    system: "snomed",
    hint: "Vaksin, produk darah, dsb. SIMGOS juga memakainya untuk “tidak ada alergi”.",
  },
];

export const CODE_SYSTEM_OPTIONS: readonly Opt<AiCodeSystem>[] = [
  { value: "snomed", label: "SNOMED CT", hint: SNOMED_SYSTEM },
  { value: "kfa", label: "KFA", hint: `${KFA_SYSTEM} — kode bahan aktif obat` },
];

export const CLINICAL_OPTIONS: readonly (Opt<AiClinical> & { display: string })[] = [
  { value: "active", label: "Aktif", display: "Active", icon: CircleDotIcon, hint: "Alergi masih berlaku — nilai SIMGOS (100% data)." },
  { value: "inactive", label: "Tidak aktif", display: "Inactive", icon: CirclePauseIcon, hint: "Tidak lagi relevan secara klinis." },
  { value: "resolved", label: "Sembuh", display: "Resolved", icon: CircleCheckIcon, hint: "Reaksi tidak lagi terjadi." },
];

export const VERIFICATION_OPTIONS: readonly (Opt<AiVerification> & { display: string })[] = [
  {
    value: "confirmed",
    label: "Terkonfirmasi",
    display: "Confirmed",
    icon: ShieldCheckIcon,
    hint: "Dipastikan klinis — nilai SIMGOS (100% data).",
  },
  { value: "unconfirmed", label: "Belum pasti", display: "Unconfirmed", icon: ShieldQuestionMarkIcon, hint: "Dugaan, belum dipastikan." },
  { value: "refuted", label: "Terbantah", display: "Refuted", icon: ShieldXIcon, hint: "Terbukti bukan alergi." },
  {
    value: "entered-in-error",
    label: "Salah input",
    display: "Entered in Error",
    icon: FileXIcon,
    hint: "Catatan keliru — status klinis tidak boleh dikirim (invarian ait-2).",
  },
];

export interface AllergenTemplate {
  key: string;
  label: string;
  category: AiCategory;
  system: AiCodeSystem;
  code: string;
  display: string;
}

/** "Tidak ada alergi" — kode SNOMED yang dipakai SIMGOS & diterima Satu Sehat. */
export const NO_KNOWN_ALLERGY: AllergenTemplate = {
  key: "nka",
  label: "Tidak ada alergi",
  category: "biologic",
  system: "snomed",
  code: "160244002",
  display: "No known allergies",
};

/** Alergen per kategori — kode yang pernah terkirim sukses dari SIMGOS. */
export const ALLERGEN_TEMPLATES: readonly AllergenTemplate[] = [
  { key: "amox", label: "Amoxicillin", category: "medication", system: "kfa", code: "91000237", display: "Amoxicillin" },
  { key: "rani", label: "Ranitidine", category: "medication", system: "kfa", code: "91000375", display: "Ranitidine" },
  { key: "keto", label: "Ketorolac", category: "medication", system: "kfa", code: "91000603", display: "Ketorolac" },
  { key: "meta", label: "Metamizole", category: "medication", system: "kfa", code: "91000428", display: "Metamizole Sodium" },
  { key: "para", label: "Paracetamol", category: "medication", system: "kfa", code: "91000101", display: "Paracetamol" },
  { key: "ceft", label: "Ceftriaxone", category: "medication", system: "kfa", code: "91000138", display: "Ceftriaxone" },
  { key: "seafood", label: "Makanan laut", category: "food", system: "snomed", code: "44027008", display: "Seafood" },
  { key: "peanut", label: "Kacang tanah", category: "food", system: "snomed", code: "75413007", display: "Peanut" },
  { key: "milk", label: "Susu sapi", category: "food", system: "snomed", code: "3718001", display: "Cow's milk" },
  { key: "egg", label: "Telur", category: "food", system: "snomed", code: "102263004", display: "Eggs (edible)" },
  { key: "chicken", label: "Ayam", category: "food", system: "snomed", code: "2022008", display: "Chicken" },
  { key: "mite", label: "Tungau debu", category: "environment", system: "snomed", code: "18536001", display: "House dust mite" },
  { key: "dust", label: "Debu", category: "environment", system: "snomed", code: "33008008", display: "Dust" },
  { key: "coldair", label: "Udara dingin", category: "environment", system: "snomed", code: "256234008", display: "Cold air" },
  { key: "coldweather", label: "Cuaca dingin", category: "environment", system: "snomed", code: "45893009", display: "Cold weather" },
];

/** Kode "tidak ada alergi" yang muncul di data SIMGOS (termasuk qualifier "Nothing"). */
export const NO_KNOWN_ALLERGY_CODES: readonly string[] = ["160244002", "137650007", "716186003", "260414001"];

export const categoryMeta = (v: string | null | undefined) => CATEGORY_OPTIONS.find((c) => c.value === v);
export const clinicalMeta = (v: string | null | undefined) => CLINICAL_OPTIONS.find((c) => c.value === v);
export const verificationMeta = (v: string | null | undefined) => VERIFICATION_OPTIONS.find((c) => c.value === v);
export const codeSystemUrl = (s: AiCodeSystem | string | undefined) => (s === "kfa" ? KFA_SYSTEM : SNOMED_SYSTEM);
