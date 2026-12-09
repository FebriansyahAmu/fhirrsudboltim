/**
 * Opsi form DiagnosticReport (laporan hasil laboratorium).
 *
 * Sistem & nilai persis seperti SIMGOS (7.938 laporan terkirim): kategori
 * `v2-0074` (CH/HM/IMM), kode LOINC, identifier
 * `http://sys-ids.kemkes.go.id/diagnostic/{org}/lab` = ID tindakan medis,
 * performer [Organization RS, dokter]. Templat pemeriksaan = 19 kode LOINC yang
 * pernah diterima Satu Sehat, per kategori.
 */

import {
  BugIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleXIcon,
  DropletIcon,
  FileCheckIcon,
  FilePenIcon,
  FileXIcon,
  FlaskConicalIcon,
  ShieldPlusIcon,
  type LucideIcon,
} from "lucide-react";
import { DEFAULT_PERFORMER_LEAD } from "@/app/lib/ihs/lab-performer-lead";
import type { DrCategory, DrStatus } from "@/app/lib/schemas/diagnostic-report.schema";

export const CATEGORY_SYSTEM = "http://terminology.hl7.org/CodeSystem/v2-0074";
export const LOINC_SYSTEM = "http://loinc.org";

/**
 * Org ID fasilitas — dari `NEXT_PUBLIC_SATU_SEHAT_ORG_ID` saat build (bukan
 * rahasia). SIMGOS: identifier `diagnostic/{org}/lab`, performer[0] Organization.
 */
export const ORG_ID = process.env.NEXT_PUBLIC_SATU_SEHAT_ORG_ID ?? "";
export const identifierSystem = () => `http://sys-ids.kemkes.go.id/diagnostic/${ORG_ID || "{org_id}"}/lab`;

/** Dokter PK penanggung jawab lab — pelaksana ±69% laporan terkirim. */
export const LAB_LEAD = {
  id: DEFAULT_PERFORMER_LEAD.reference.replace("Practitioner/", ""),
  display: DEFAULT_PERFORMER_LEAD.display,
} as const;

interface Opt<V extends string> {
  value: V;
  label: string;
  hint: string;
  icon: LucideIcon;
}

export const CATEGORY_OPTIONS: readonly (Opt<DrCategory> & { display: string })[] = [
  {
    value: "CH",
    label: "Kimia klinik",
    display: "Chemistry",
    icon: FlaskConicalIcon,
    hint: "Gula darah, kolesterol, fungsi ginjal & hati — 72% laporan.",
  },
  {
    value: "HM",
    label: "Hematologi",
    display: "Hematology",
    icon: DropletIcon,
    hint: "Darah lengkap (CBC) dan golongan darah.",
  },
  {
    value: "IMM",
    label: "Imunologi",
    display: "Immunology",
    icon: ShieldPlusIcon,
    hint: "Serologi: Widal/Salmonella, dengue, HBsAg, malaria, HIV.",
  },
  {
    value: "MB",
    label: "Mikrobiologi",
    display: "Microbiology",
    icon: BugIcon,
    hint: "Kultur & pewarnaan — belum ada di data SIMGOS.",
  },
];

export const STATUS_OPTIONS: readonly (Opt<DrStatus> & { display: string })[] = [
  { value: "final", label: "Final", display: "Final", icon: CircleCheckIcon, hint: "Hasil lengkap & terverifikasi — SIMGOS selalu final." },
  {
    value: "preliminary",
    label: "Sementara",
    display: "Preliminary",
    icon: CircleDashedIcon,
    hint: "Hasil awal; sebagian bisa berubah.",
  },
  { value: "amended", label: "Diubah", display: "Amended", icon: FilePenIcon, hint: "Laporan final yang diubah sesudahnya." },
  {
    value: "corrected",
    label: "Dikoreksi",
    display: "Corrected",
    icon: FileCheckIcon,
    hint: "Laporan final yang kesalahannya diperbaiki.",
  },
  { value: "cancelled", label: "Dibatalkan", display: "Cancelled", icon: CircleXIcon, hint: "Pemeriksaan dibatalkan sebelum selesai." },
  {
    value: "entered-in-error",
    label: "Salah input",
    display: "Entered in Error",
    icon: FileXIcon,
    hint: "Laporan ini tidak seharusnya ada.",
  },
];

export interface LoincTemplate {
  key: string;
  category: DrCategory;
  code: string;
  display: string;
  /** Label pill singkat. */
  label: string;
}

/** Kode LOINC yang sudah diterima Satu Sehat (data SIMGOS), urut terbanyak per kategori. */
export const LOINC_TEMPLATES: readonly LoincTemplate[] = [
  { key: "glu", category: "CH", code: "2345-7", label: "Gula darah", display: "Glucose [Mass/volume] in Serum or Plasma" },
  { key: "chol", category: "CH", code: "2093-3", label: "Kolesterol", display: "Cholesterol [Mass/volume] in Serum or Plasma" },
  { key: "ua", category: "CH", code: "3084-1", label: "Asam urat", display: "Urate [Mass/volume] in Serum or Plasma" },
  { key: "cre", category: "CH", code: "2160-0", label: "Kreatinin", display: "Creatinine [Mass/volume] in Serum or Plasma" },
  { key: "tg", category: "CH", code: "2571-8", label: "Trigliserida", display: "Triglyceride [Mass/volume] in Serum or Plasma" },
  { key: "bun", category: "CH", code: "3094-0", label: "Ureum", display: "Urea nitrogen [Mass/volume] in Serum or Plasma" },
  {
    key: "ast",
    category: "CH",
    code: "1920-8",
    label: "SGOT",
    display: "Aspartate aminotransferase [Enzymatic activity/volume] in Serum or Plasma",
  },
  {
    key: "alt",
    category: "CH",
    code: "1742-6",
    label: "SGPT",
    display: "Alanine aminotransferase [Enzymatic activity/volume] in Serum or Plasma",
  },
  {
    key: "g2pp",
    category: "CH",
    code: "1521-4",
    label: "Gula 2 jam PP",
    display: "Glucose [Mass/volume] in Serum or Plasma --2 hours post meal",
  },
  { key: "ldl", category: "CH", code: "2089-1", label: "LDL", display: "Cholesterol in LDL [Mass/volume] in Serum or Plasma" },
  { key: "hdl", category: "CH", code: "2085-9", label: "HDL", display: "Cholesterol in HDL [Mass/volume] in Serum or Plasma" },
  { key: "cbc", category: "HM", code: "58410-2", label: "Darah lengkap", display: "CBC panel - Blood by Automated count" },
  { key: "abo", category: "HM", code: "34530-6", label: "Golongan darah", display: "ABO and Rh group panel - Blood" },
  { key: "widal", category: "IMM", code: "9674-3", label: "Salmonella IgM", display: "Salmonella sp IgM Ab [Units/volume] in Serum" },
  {
    key: "ns1",
    category: "IMM",
    code: "91064-6",
    label: "Dengue NS1",
    display: "Dengue virus NS1 Ag [Presence] in Serum or Plasma by Immunoassay",
  },
  {
    key: "dengue",
    category: "IMM",
    code: "87546-8",
    label: "Dengue IgG/IgM",
    display: "Dengue virus IgG and IgM panel - Serum Qualitative",
  },
  { key: "hbsag", category: "IMM", code: "5195-3", label: "HBsAg", display: "Hepatitis B virus surface Ag [Presence] in Serum" },
  {
    key: "malaria",
    category: "IMM",
    code: "70569-9",
    label: "Malaria",
    display: "Plasmodium sp Ag [Identifier] in Blood by Rapid immunoassay",
  },
  { key: "hiv", category: "IMM", code: "7918-6", label: "HIV", display: "HIV 1+2 Ab [Presence] in Serum" },
];

export const categoryMeta = (v: string | null | undefined) => CATEGORY_OPTIONS.find((o) => o.value === v);
export const statusMeta = (v: string | null | undefined) => STATUS_OPTIONS.find((o) => o.value === v);
export const templateByCode = (code: string | null | undefined) =>
  LOINC_TEMPLATES.find((t) => t.code === (code ?? "").trim());
