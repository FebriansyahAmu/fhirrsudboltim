/**
 * Opsi form MedicationDispense (penyerahan obat).
 *
 * Sistem disalin dari data SIMGOS yang DITERIMA Satu Sehat (4.457 penyerahan
 * terkirim): kategori `…/fhir/CodeSystem/medicationdispense-category`,
 * identifier `prescription` + `prescription-item`, lama pakai UCUM `d`.
 * Aturan pakai, rute, & satuan jumlah memakai opsi resep (bersama).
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
  HandIcon,
  type LucideIcon,
} from "lucide-react";
import type { MdCategory, MdStatus } from "@/app/lib/schemas/medication-dispense.schema";

/** Sistem kategori persis seperti SIMGOS (diterima Satu Sehat). */
export const DISPENSE_CATEGORY_SYSTEM = "http://terminology.hl7.org/fhir/CodeSystem/medicationdispense-category";

interface Opt<V extends string> {
  value: V;
  label: string;
  hint: string;
  icon?: LucideIcon;
}

export const DISPENSE_STATUS_OPTIONS: readonly Opt<MdStatus>[] = [
  { value: "preparation", label: "Disiapkan", icon: CircleDashedIcon, hint: "Obat sedang disiapkan, belum diserahkan." },
  { value: "in-progress", label: "Diproses", icon: CirclePlayIcon, hint: "Penyerahan sedang berlangsung." },
  {
    value: "completed",
    label: "Selesai",
    icon: CircleCheckIcon,
    hint: "Obat sudah diserahkan ke pasien — nilai SIMGOS (100% data).",
  },
  { value: "on-hold", label: "Ditahan", icon: CirclePauseIcon, hint: "Penyerahan ditunda sementara." },
  { value: "cancelled", label: "Dibatalkan", icon: CircleXIcon, hint: "Dibatalkan sebelum diserahkan." },
  { value: "stopped", label: "Dihentikan", icon: CircleStopIcon, hint: "Dihentikan di tengah penyerahan." },
  { value: "declined", label: "Ditolak", icon: HandIcon, hint: "Farmasi menolak menyerahkan (mis. interaksi obat)." },
  { value: "entered-in-error", label: "Salah input", icon: FileXIcon, hint: "Penyerahan keliru dan dibatalkan." },
  { value: "unknown", label: "Tidak diketahui", icon: CircleHelpIcon, hint: "Status tidak diketahui." },
];

export const DISPENSE_CATEGORY_OPTIONS: readonly (Opt<MdCategory> & { display: string })[] = [
  { value: "outpatient", label: "Rawat jalan", display: "Outpatient", hint: "Penyerahan untuk pasien rawat jalan — nilai SIMGOS (100% data)." },
  { value: "inpatient", label: "Rawat inap", display: "Inpatient", hint: "Obat untuk dipakai selama rawat inap." },
  { value: "discharge", label: "Pulang", display: "Discharge", hint: "Obat pulang setelah rawat inap." },
  { value: "community", label: "Komunitas", display: "Community", hint: "Obat untuk dipakai di rumah/komunitas." },
];

export const dispenseStatusMeta = (v: string | null | undefined) => DISPENSE_STATUS_OPTIONS.find((s) => s.value === v);
export const dispenseCategoryMeta = (v: string | null | undefined) => DISPENSE_CATEGORY_OPTIONS.find((c) => c.value === v);
