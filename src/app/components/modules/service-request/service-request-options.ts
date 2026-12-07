import {
  AlarmClockIcon,
  BanIcon,
  BedDoubleIcon,
  Building2Icon,
  CalendarClockIcon,
  CircleCheckIcon,
  CirclePauseIcon,
  CirclePlayIcon,
  ClockIcon,
  FilePenLineIcon,
  FileXIcon,
  FlaskConicalIcon,
  HeartPulseIcon,
  ScanLineIcon,
  SirenIcon,
  StethoscopeIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react";
import type {
  EkgVariant,
  PerformerType,
  SrIntent,
  SrKind,
  SrModality,
  SrPriority,
  SrStatus,
} from "@/app/lib/schemas/service-request.schema";

export const SNOMED_SYSTEM = "http://snomed.info/sct";
export const LOINC_SYSTEM = "http://loinc.org";
export const ICD9CM_SYSTEM = "http://hl7.org/fhir/sid/icd-9-cm";
export const ICD10_SYSTEM = "http://hl7.org/fhir/sid/icd-10";
export const KEMKES_SYSTEM = "http://terminology.kemkes.go.id";
export const KPTL_SYSTEM = "http://terminology.kemkes.go.id/CodeSystem/kptl";
export const DICOM_SYSTEM = "http://dicom.nema.org/resources/ontology/DCM";
export const AE_TITLE_SYSTEM = "http://sys-ids.kemkes.go.id/ae-title";
export const IDENTIFIER_TYPE_SYSTEM = "http://terminology.hl7.org/CodeSystem/v2-0203";
/** Kode tipe identifier ACSN (v2-0203) — nomor akses radiologi. */
export const ACSN_TYPE = "ACSN";

/** Org ID fasilitas dari env (boleh terbuka di klien). */
export const ORG_ID = process.env.NEXT_PUBLIC_SATU_SEHAT_ORG_ID ?? "";
export const requestIdSystem = (orgId: string) =>
  `http://sys-ids.kemkes.go.id/servicerequest/${orgId || "ORG_ID_NOT_SET"}`;
export const acsnSystem = (orgId: string) => `http://sys-ids.kemkes.go.id/acsn/${orgId || "ORG_ID_NOT_SET"}`;

/** Label sistem kode dari URI (untuk ringkasan); "Kode" bila tidak dikenal. */
export const systemLabel = (uri: string | null | undefined): string => {
  switch (uri) {
    case LOINC_SYSTEM:
      return "LOINC";
    case SNOMED_SYSTEM:
      return "SNOMED CT";
    case ICD9CM_SYSTEM:
      return "ICD-9-CM";
    case ICD10_SYSTEM:
      return "ICD-10";
    case KPTL_SYSTEM:
      return "KPTL";
    case KEMKES_SYSTEM:
      return "Kemkes";
    default:
      return "Kode";
  }
};

interface Coding {
  system: string;
  code: string;
  display: string;
}

export interface SrKindMeta {
  value: SrKind;
  label: string;
  icon: LucideIcon;
  /** Penjelasan singkat di bawah pemilih jenis. */
  hint: string;
  category: Coding;
  /** Intent bawaan — mengikuti data SIMGOS. */
  intent: SrIntent;
  /** Kode tetap (Kontrol, SPRI); Lab, Radiologi & EKG diisi dari templat. */
  fixedCode?: Coding;
  occurrenceLabel: string;
  occurrenceHint: string;
  /** Awalan No. permintaan buatan form. */
  prefix: string;
}

/**
 * Lima jenis permintaan. Kategori, kode tetap, dan intent persis seperti yang
 * dikirim SIMGOS (sudah diterima Satu Sehat) — lihat tabel `service_request*`
 * dan pemicu `service_request_pemeriksaan_ekg_before_insert`.
 */
export const SR_KIND_META: readonly SrKindMeta[] = [
  {
    value: "lab",
    label: "Lab",
    icon: FlaskConicalIcon,
    hint: "Order pemeriksaan laboratorium — kode LOINC; Specimen dibangun SIMGOS setelah terkirim.",
    category: { system: SNOMED_SYSTEM, code: "108252007", display: "Laboratory procedure" },
    intent: "original-order",
    occurrenceLabel: "Waktu pemeriksaan",
    occurrenceHint: "occurrenceDateTime",
    prefix: "LAB",
  },
  {
    value: "radiologi",
    label: "Radiologi",
    icon: ScanLineIcon,
    hint: "Order pencitraan — kode LOINC, modalitas DICOM, dan ACSN untuk menautkan ImagingStudy.",
    category: { system: SNOMED_SYSTEM, code: "363679005", display: "Imaging" },
    intent: "original-order",
    occurrenceLabel: "Waktu pemeriksaan",
    occurrenceHint: "occurrenceDateTime",
    prefix: "RAD",
  },
  {
    value: "kontrol",
    label: "Kontrol",
    icon: CalendarClockIcon,
    hint: "Jadwal kontrol ulang — kode tetap Follow-up visit, dengan lokasi dan instruksi pasien.",
    category: { system: SNOMED_SYSTEM, code: "3457005", display: "Patient referral" },
    intent: "original-order",
    fixedCode: { system: SNOMED_SYSTEM, code: "185389009", display: "Follow-up visit" },
    occurrenceLabel: "Tanggal kontrol",
    occurrenceHint: "occurrenceDateTime — tidak sebelum waktu order",
    prefix: "KTR",
  },
  {
    value: "ekg",
    label: "EKG",
    icon: HeartPulseIcon,
    hint: "Rekam jantung — ICD-9-CM 89.52 + KPTL sesuai kelompok usia.",
    category: { system: KEMKES_SYSTEM, code: "TK000028", display: "Diagnostic procedure" },
    intent: "original-order",
    occurrenceLabel: "Waktu pemeriksaan",
    occurrenceHint: "occurrenceDateTime",
    prefix: "EKG",
  },
  {
    value: "spri",
    label: "Rawat inap",
    icon: BedDoubleIcon,
    hint: "Surat perintah rawat inap (SPRI) — rencana masuk dan rencana tindakan; pelaksana Organization RS.",
    category: { system: KEMKES_SYSTEM, code: "inpatient-admission", display: "Admisi Rawat Inap" },
    intent: "order",
    fixedCode: { system: KEMKES_SYSTEM, code: "spri", display: "Surat Perintah Rawat Inap" },
    occurrenceLabel: "Rencana masuk",
    occurrenceHint: "occurrencePeriod.start",
    prefix: "SPRI",
  },
];

export const kindMeta = (k: SrKind | null | undefined): SrKindMeta =>
  SR_KIND_META.find((m) => m.value === k) ?? SR_KIND_META[0];

/** Jenis permintaan dari payload (kategori, lalu kode) — untuk ringkasan JSON. */
export function kindOfPayload(categoryCode: string | null, codeCode: string | null): SrKindMeta | null {
  const byCategory = SR_KIND_META.find((m) => m.category.code === categoryCode);
  if (byCategory) return byCategory;
  if (codeCode === "185389009") return kindMeta("kontrol");
  if (codeCode === "89.52") return kindMeta("ekg");
  if (codeCode === "spri") return kindMeta("spri");
  return null;
}

// ─────────────────────────────────────────────
// Templat kode
// ─────────────────────────────────────────────

export interface LoincTemplate {
  key: string;
  label: string;
  code: string;
  display: string;
  /** Nama lokal (code.text), seperti yang dikirim SIMGOS. */
  text: string;
  modality?: SrModality;
}

/** 12 pemeriksaan lab tersering di SIMGOS (kode LOINC + nama lokal yang sama). */
export const LAB_TEMPLATES: readonly LoincTemplate[] = [
  { key: "darah-rutin", label: "Darah rutin", code: "58410-2", display: "CBC panel - Blood by Automated count", text: "DARAH RUTIN (RS)" },
  { key: "glukosa", label: "Glukosa", code: "2345-7", display: "Glucose [Mass/volume] in Serum or Plasma", text: "KIMIA DARAH GLUKOSA (RS)" },
  { key: "kolesterol", label: "Kolesterol", code: "2093-3", display: "Cholesterol [Mass/volume] in Serum or Plasma", text: "KIMIA DARAH KHOLESTEROL (RS)" },
  { key: "asam-urat", label: "Asam urat", code: "3084-1", display: "Urate [Mass/volume] in Serum or Plasma", text: "KIMIA DARAH URIC ACID (RS)" },
  { key: "kreatinin", label: "Kreatinin", code: "2160-0", display: "Creatinine [Mass/volume] in Serum or Plasma", text: "KIMIA DARAH CREATININ (RS)" },
  { key: "trigliserida", label: "Trigliserida", code: "2571-8", display: "Triglyceride [Mass/volume] in Serum or Plasma", text: "KIMIA DARAH TRIGLYSERIDA (RS)" },
  { key: "ureum", label: "Ureum", code: "3094-0", display: "Urea nitrogen [Mass/volume] in Serum or Plasma", text: "KIMIA DARAH UREUM (RS)" },
  { key: "widal", label: "Widal", code: "9674-3", display: "Salmonella sp IgM Ab [Units/volume] in Serum", text: "WIDAL TEST (RS)" },
  {
    key: "sgot",
    label: "SGOT",
    code: "1920-8",
    display: "Aspartate aminotransferase [Enzymatic activity/volume] in Serum or Plasma",
    text: "KIMIA DARAH SGOT (RS)",
  },
  {
    key: "sgpt",
    label: "SGPT",
    code: "1742-6",
    display: "Alanine aminotransferase [Enzymatic activity/volume] in Serum or Plasma",
    text: "KIMIA DARAH SGPT (RS)",
  },
  {
    key: "gula-2jpp",
    label: "Gula 2 jam PP",
    code: "1521-4",
    display: "Glucose [Mass/volume] in Serum or Plasma --2 hours post meal",
    text: "Gula Darah Sewaktu & Puasa + 2 Jam PP (RS)",
  },
  {
    key: "ns1",
    label: "NS1 dengue",
    code: "91064-6",
    display: "Dengue virus NS1 Ag [Presence] in Serum or Plasma by Immunoassay",
    text: "NS1 (RS)",
  },
];

/**
 * Templat radiologi — USG kehamilan seperti data SIMGOS, ditambah pemeriksaan
 * umum berkode LOINC. KPTL tidak diisi otomatis (isi bila diketahui).
 */
export const RAD_TEMPLATES: readonly LoincTemplate[] = [
  { key: "usg-kehamilan", label: "USG kehamilan", code: "11525-3", display: "US for pregnancy", text: "USG Kehamilan", modality: "US" },
  { key: "usg-abdomen", label: "USG abdomen", code: "24558-9", display: "US Abdomen", text: "USG Abdomen", modality: "US" },
  { key: "foto-thorax", label: "Foto thorax PA", code: "24648-8", display: "XR Chest PA upright", text: "Foto Thorax PA", modality: "CR" },
  { key: "ct-kepala", label: "CT kepala", code: "24725-4", display: "CT Head", text: "CT Scan Kepala", modality: "CT" },
  { key: "ct-thorax", label: "CT thorax", code: "24627-2", display: "CT Chest", text: "CT Scan Thorax", modality: "CT" },
  { key: "mri-otak", label: "MRI otak", code: "24590-2", display: "MR Brain", text: "MRI Otak", modality: "MR" },
];

export const CUSTOM_TEMPLATE = "lainnya";

export const templatesOf = (k: SrKind): readonly LoincTemplate[] =>
  k === "lab" ? LAB_TEMPLATES : k === "radiologi" ? RAD_TEMPLATES : [];

/** Templat berkode LOINC tertentu (untuk judul ringkasan). */
export const templateForCode = (code: string | null | undefined) =>
  code ? [...LAB_TEMPLATES, ...RAD_TEMPLATES].find((t) => t.code === code) : undefined;

/** Kode EKG tetap (ICD-9-CM) + KPTL per kelompok usia — dari pemicu SIMGOS. */
export const EKG_CODE: Coding = { system: ICD9CM_SYSTEM, code: "89.52", display: "Electrocardiogram" };

export const EKG_VARIANT_META: readonly { value: EkgVariant; label: string; kptl: Coding }[] = [
  { value: "dewasa", label: "Dewasa", kptl: { system: KPTL_SYSTEM, code: "13396.PC002", display: "Perekaman EKG pasien dewasa" } },
  { value: "pediatrik", label: "Pediatrik", kptl: { system: KPTL_SYSTEM, code: "13396.PC001", display: "Perekaman EKG pasien pediatrik" } },
  { value: "neonatus", label: "Neonatus", kptl: { system: KPTL_SYSTEM, code: "13396.PC004", display: "Perekaman EKG pasien neonatus" } },
];
export const ekgVariantOf = (v: string | null | undefined) => EKG_VARIANT_META.find((e) => e.value === v);

export const MODALITY_META: readonly { value: SrModality; meaning: string }[] = [
  { value: "US", meaning: "Ultrasonografi (USG)" },
  { value: "CR", meaning: "Radiografi terkomputasi (X-ray)" },
  { value: "CT", meaning: "CT scan" },
  { value: "MR", meaning: "MRI" },
  { value: "DX", meaning: "Radiografi digital" },
  { value: "NM", meaning: "Kedokteran nuklir" },
  { value: "RF", meaning: "Fluoroskopi" },
];
export const modalityMeaning = (v: string | null | undefined) => MODALITY_META.find((m) => m.value === v)?.meaning;

/** Rencana tindakan SPRI yang paling sering di SIMGOS. */
export const DEFAULT_PLAN = "Perawatan lanjutan";

// ─────────────────────────────────────────────
// Status, intent, prioritas, pelaksana
// ─────────────────────────────────────────────

export const STATUS_OPTIONS: readonly { value: SrStatus; label: string; icon: LucideIcon }[] = [
  { value: "active", label: "Aktif", icon: CirclePlayIcon },
  { value: "draft", label: "Draf", icon: FilePenLineIcon },
  { value: "on-hold", label: "Ditunda", icon: CirclePauseIcon },
  { value: "revoked", label: "Dibatalkan", icon: BanIcon },
  { value: "completed", label: "Selesai", icon: CircleCheckIcon },
  { value: "entered-in-error", label: "Salah input", icon: FileXIcon },
];
export const STATUS_LABEL: Record<string, string> = {
  ...Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, o.label])),
  unknown: "Tidak diketahui",
};
export const STATUS_HINT: Record<SrStatus, string> = {
  active: "Permintaan berlaku dan siap dikerjakan — data SIMGOS selalu Aktif.",
  draft: "Masih disusun, belum diminta resmi.",
  "on-hold": "Ditahan sementara, akan dilanjutkan.",
  revoked: "Dibatalkan sebelum selesai dikerjakan.",
  completed: "Semua pekerjaan yang diminta sudah selesai.",
  "entered-in-error": "Data salah input — tandai agar diabaikan.",
};

export const INTENT_OPTIONS: readonly { value: SrIntent; label: string }[] = [
  { value: "original-order", label: "Order asli" },
  { value: "order", label: "Order" },
  { value: "plan", label: "Rencana" },
  { value: "proposal", label: "Usulan" },
];
export const INTENT_LABEL: Record<string, string> = Object.fromEntries(INTENT_OPTIONS.map((o) => [o.value, o.label]));
export const INTENT_HINT: Record<SrIntent, string> = {
  "original-order": "Order asli dari dokter — dipakai SIMGOS untuk lab, kontrol, dan EKG.",
  order: "Perintah yang berlaku — dipakai SIMGOS untuk SPRI.",
  plan: "Rencana, belum menjadi perintah.",
  proposal: "Usulan yang belum disetujui.",
};

export const PRIORITY_OPTIONS: readonly { value: SrPriority; label: string; icon: LucideIcon }[] = [
  { value: "routine", label: "Rutin", icon: ClockIcon },
  { value: "urgent", label: "Segera", icon: AlarmClockIcon },
  { value: "asap", label: "Secepatnya", icon: ZapIcon },
  { value: "stat", label: "Darurat", icon: SirenIcon },
];
export const PRIORITY_LABEL: Record<string, string> = Object.fromEntries(PRIORITY_OPTIONS.map((o) => [o.value, o.label]));

export const PERFORMER_TYPE_OPTIONS: readonly { value: PerformerType; label: string; icon: LucideIcon }[] = [
  { value: "Practitioner", label: "Nakes", icon: StethoscopeIcon },
  { value: "Organization", label: "Organisasi", icon: Building2Icon },
];
