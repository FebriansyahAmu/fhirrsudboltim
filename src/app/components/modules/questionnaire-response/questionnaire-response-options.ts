import {
  CircleCheckIcon,
  CirclePlayIcon,
  CircleStopIcon,
  ClipboardListIcon,
  FilePenLineIcon,
  FileXIcon,
  PillIcon,
  StethoscopeIcon,
  type LucideIcon,
} from "lucide-react";
import type { EncounterTone } from "@/app/components/modules/encounter/encounter-options";
import type { QrStatusCode } from "@/app/lib/schemas/questionnaire-response.schema";

/** Questionnaire Q0007 Satu Sehat — pengkajian resep (telaah resep) farmasi. */
export const Q0007_URL = "https://fhir.kemkes.go.id/Questionnaire/Q0007";
export const CLINICAL_TERM_SYSTEM = "http://terminology.kemkes.go.id/CodeSystem/clinical-term";

/** Jawaban valueCoding Q0007. */
export const CODING_ANSWERS = {
  sesuai: { system: CLINICAL_TERM_SYSTEM, code: "OV000052", display: "Sesuai" },
  tidak_sesuai: { system: CLINICAL_TERM_SYSTEM, code: "OV000053", display: "Tidak Sesuai" },
} as const;

export type CodingAnswer = keyof typeof CODING_ANSWERS;
export type BooleanAnswer = "ada" | "tidak_ada";
export type AnswerKind = "coding" | "boolean";

/** Nama field form per pertanyaan. */
export type QuestionName =
  | "item_1_1"
  | "item_1_2"
  | "item_1_3"
  | "item_1_4"
  | "item_2_1"
  | "item_2_2"
  | "item_2_3"
  | "item_2_4"
  | "item_3_1"
  | "item_3_2"
  | "item_3_3"
  | "item_3_4"
  | "item_3_5";

export interface Q0007Question {
  linkId: string;
  name: QuestionName;
  /** Teks resmi pertanyaan (dikirim sebagai `item.text`). */
  text: string;
  /** Label pendek untuk ringkasan. */
  short: string;
  kind: AnswerKind;
}

export interface Q0007Group {
  linkId: string;
  /** Teks resmi grup. */
  text: string;
  label: string;
  icon: LucideIcon;
  questions: readonly Q0007Question[];
}

/** Struktur tetap Q0007 (teks resmi sama dengan yang dikirim SIMGOS). */
export const Q0007_GROUPS: readonly Q0007Group[] = [
  {
    linkId: "1",
    text: "Persyaratan Administrasi",
    label: "Administrasi",
    icon: ClipboardListIcon,
    questions: [
      {
        linkId: "1.1",
        name: "item_1_1",
        kind: "coding",
        short: "Identitas pasien",
        text: "Apakah nama, umur, jenis kelamin, berat badan dan tinggi badan pasien sudah sesuai?",
      },
      {
        linkId: "1.2",
        name: "item_1_2",
        kind: "coding",
        short: "Identitas dokter",
        text: "Apakah nama, nomor ijin, alamat dan paraf dokter sudah sesuai?",
      },
      { linkId: "1.3", name: "item_1_3", kind: "coding", short: "Tanggal resep", text: "Apakah tanggal resep sudah sesuai?" },
      {
        linkId: "1.4",
        name: "item_1_4",
        kind: "coding",
        short: "Ruangan asal",
        text: "Apakah ruangan/unit asal resep sudah sesuai?",
      },
    ],
  },
  {
    linkId: "2",
    text: "Persyaratan Farmasetik",
    label: "Farmasetik",
    icon: PillIcon,
    questions: [
      {
        linkId: "2.1",
        name: "item_2_1",
        kind: "coding",
        short: "Obat & sediaan",
        text: "Apakah nama obat, bentuk dan kekuatan sediaan sudah sesuai?",
      },
      { linkId: "2.2", name: "item_2_2", kind: "coding", short: "Dosis & jumlah", text: "Apakah dosis dan jumlah obat sudah sesuai?" },
      { linkId: "2.3", name: "item_2_3", kind: "coding", short: "Stabilitas", text: "Apakah stabilitas obat sudah sesuai?" },
      {
        linkId: "2.4",
        name: "item_2_4",
        kind: "coding",
        short: "Aturan pakai",
        text: "Apakah aturan dan cara penggunaan obat sudah sesuai?",
      },
    ],
  },
  {
    linkId: "3",
    text: "Persyaratan Klinis",
    label: "Klinis",
    icon: StethoscopeIcon,
    questions: [
      {
        linkId: "3.1",
        name: "item_3_1",
        kind: "coding",
        short: "Indikasi, dosis, waktu",
        text: "Apakah ketepatan indikasi, dosis, dan waktu penggunaan obat sudah sesuai?",
      },
      { linkId: "3.2", name: "item_3_2", kind: "boolean", short: "Duplikasi", text: "Apakah terdapat duplikasi pengobatan?" },
      {
        linkId: "3.3",
        name: "item_3_3",
        kind: "boolean",
        short: "Alergi / ROTD",
        text: "Apakah terdapat alergi dan reaksi obat yang tidak dikehendaki (ROTD)?",
      },
      { linkId: "3.4", name: "item_3_4", kind: "boolean", short: "Kontraindikasi", text: "Apakah terdapat kontraindikasi pengobatan?" },
      { linkId: "3.5", name: "item_3_5", kind: "boolean", short: "Interaksi obat", text: "Apakah terdapat dampak interaksi obat?" },
    ],
  },
];

export const Q0007_QUESTIONS: readonly Q0007Question[] = Q0007_GROUPS.flatMap((g) => g.questions);
export const ITEM_4_TEXT = "Resep yang dilakukan pengkajian resep";

/** Jawaban "aman" per jenis: Sesuai / Tidak ada. Selain itu = temuan. */
export const SAFE_ANSWER: Record<AnswerKind, string> = { coding: "sesuai", boolean: "tidak_ada" };
export const isFinding = (q: Pick<Q0007Question, "kind">, value: string | null | undefined) =>
  !!value && value !== SAFE_ANSWER[q.kind];

/** Label jawaban untuk ringkasan. */
export const ANSWER_LABEL: Record<string, string> = {
  sesuai: "Sesuai",
  tidak_sesuai: "Tidak sesuai",
  ada: "Ada",
  tidak_ada: "Tidak ada",
};

export interface QrStatusMeta {
  value: QrStatusCode;
  label: string;
  icon: LucideIcon;
  tone: EncounterTone;
  hint: string;
}

export const STATUS_OPTIONS: readonly QrStatusMeta[] = [
  {
    value: "completed",
    label: "Selesai",
    icon: CircleCheckIcon,
    tone: "success",
    hint: "Pengkajian tuntas — nilai SIMGOS (100% data).",
  },
  { value: "in-progress", label: "Berjalan", icon: CirclePlayIcon, tone: "running", hint: "Pengkajian belum selesai diisi." },
  { value: "amended", label: "Diubah", icon: FilePenLineIcon, tone: "info", hint: "Jawaban dikoreksi setelah selesai." },
  { value: "stopped", label: "Dihentikan", icon: CircleStopIcon, tone: "warning", hint: "Pengkajian dihentikan sebelum selesai." },
  { value: "entered-in-error", label: "Salah input", icon: FileXIcon, tone: "muted", hint: "Data salah input — tandai agar diabaikan." },
];

export const statusMeta = (v: string | null | undefined) => STATUS_OPTIONS.find((o) => o.value === v);
