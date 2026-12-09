/**
 * Opsi form MedicationStatement (riwayat pemakaian obat).
 *
 * Kategori memakai sistem persis seperti SIMGOS (3.591 riwayat terkirim tanpa
 * galat): `http://terminology.hl7.org/CodeSystem/medication-statement-category`.
 * Aturan pakai & rute memakai opsi resep (bersama).
 */

import {
  BanIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  CirclePauseIcon,
  CirclePlayIcon,
  CircleStopIcon,
  ClockIcon,
  FileXIcon,
  StethoscopeIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";
import type { MsCategory, MsSource, MsStatus } from "@/app/lib/schemas/medication-statement.schema";

export const STATEMENT_CATEGORY_SYSTEM = "http://terminology.hl7.org/CodeSystem/medication-statement-category";

interface Opt<V extends string> {
  value: V;
  label: string;
  hint: string;
  icon?: LucideIcon;
}

export const STATEMENT_STATUS_OPTIONS: readonly Opt<MsStatus>[] = [
  { value: "active", label: "Sedang dipakai", icon: CirclePlayIcon, hint: "Obat masih dipakai pasien." },
  {
    value: "completed",
    label: "Selesai",
    icon: CircleCheckIcon,
    hint: "Pemakaian obat sudah selesai — nilai SIMGOS (100% data).",
  },
  { value: "intended", label: "Akan dipakai", icon: ClockIcon, hint: "Pasien berencana memakai obat ini." },
  { value: "on-hold", label: "Ditunda", icon: CirclePauseIcon, hint: "Pemakaian ditunda sementara." },
  { value: "stopped", label: "Dihentikan", icon: CircleStopIcon, hint: "Pemakaian dihentikan sebelum selesai." },
  { value: "not-taken", label: "Tidak dipakai", icon: BanIcon, hint: "Pasien tidak memakai obat ini." },
  { value: "entered-in-error", label: "Salah input", icon: FileXIcon, hint: "Pernyataan keliru dan dibatalkan." },
  { value: "unknown", label: "Tidak diketahui", icon: CircleHelpIcon, hint: "Status pemakaian tidak diketahui." },
];

export const STATEMENT_CATEGORY_OPTIONS: readonly (Opt<MsCategory> & { display: string })[] = [
  {
    value: "outpatient",
    label: "Rawat jalan",
    display: "Outpatient",
    hint: "Obat dipakai di luar perawatan rumah sakit — nilai SIMGOS (100% data, termasuk kunjungan rawat inap & IGD).",
  },
  { value: "inpatient", label: "Rawat inap", display: "Inpatient", hint: "Obat dipakai selama rawat inap / perawatan akut." },
  { value: "community", label: "Komunitas", display: "Community", hint: "Obat dipakai di rumah, panti, atau komunitas." },
  {
    value: "patientspecified",
    label: "Dari pasien",
    display: "Patient Specified",
    hint: "Riwayat obat yang disampaikan pasien sendiri.",
  },
];

export const STATEMENT_SOURCE_OPTIONS: readonly Opt<MsSource>[] = [
  { value: "patient", label: "Pasien", icon: UserRoundIcon, hint: "informationSource = pasien (subject) — seperti SIMGOS." },
  { value: "practitioner", label: "Tenaga kesehatan", icon: StethoscopeIcon, hint: "informationSource = Practitioner yang mencatat." },
];

export const statementStatusMeta = (v: string | null | undefined) => STATEMENT_STATUS_OPTIONS.find((s) => s.value === v);
export const statementCategoryMeta = (v: string | null | undefined) => STATEMENT_CATEGORY_OPTIONS.find((c) => c.value === v);
