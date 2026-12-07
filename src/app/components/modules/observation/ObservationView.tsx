"use client";

import {
  AppleIcon,
  BabyIcon,
  ClipboardListIcon,
  FrownIcon,
  GaugeIcon,
  HeartPulseIcon,
  NotebookPenIcon,
  PersonStandingIcon,
  ThermometerIcon,
  TriangleAlertIcon,
} from "lucide-react";
import ObservationForm from "@/app/components/modules/observation/ObservationForm";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import { OBSERVATION_GENERAL_EXTENSION } from "./observation-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Catat Observation",
    desc: "Kirim hasil pemeriksaan atau tanda vital (terkait kunjungan) ke Satu Sehat — pakai templat cepat, atau muat dari SIMGOS.",
  },
  GET: { title: "Ambil Observation", desc: "Ambil satu observasi berdasarkan ID, atau cari dengan pasien / kunjungan / ServiceRequest." },
  PUT: { title: "Perbarui penuh", desc: "Timpa seluruh isi Observation yang sudah ada (butuh ID)." },
  PATCH: { title: "Perbarui sebagian", desc: "Ubah bagian tertentu dengan JSON Patch, mis. nilai hasil (butuh ID)." },
};

// Satu resource Observation, sepuluh tabel SIMGOS. Semuanya dikirim dalam
// konteks kunjungan → baris "Menunggu Encounter" bila kunjungan belum terkirim.
const KINDS: readonly SyncKind[] = [
  {
    module: "observation",
    label: "Umum / TTV",
    short: "Umum",
    icon: ThermometerIcon,
    description: "Tanda vital dan hasil laboratorium — dengan alat perbaikan LOINC, issued, dan DiagnosticReport.",
    extension: OBSERVATION_GENERAL_EXTENSION,
  },
  {
    module: "observation-anamnesis",
    label: "Anamnesis",
    short: "Anamnesis",
    icon: NotebookPenIcon,
    description: "Anamnesis dan riwayat lainnya.",
  },
  {
    module: "observation-faktor-risiko",
    label: "Faktor Risiko",
    short: "Risiko",
    icon: TriangleAlertIcon,
    description: "Faktor risiko pasien.",
  },
  {
    module: "observation-nutrisi",
    label: "Nutrisi",
    short: "Nutrisi",
    icon: AppleIcon,
    description: "Status nutrisi pasien.",
  },
  {
    module: "observation-ekg",
    label: "EKG",
    short: "EKG",
    icon: HeartPulseIcon,
    description: "Hasil pemeriksaan EKG.",
  },
  {
    module: "observation-epfra",
    label: "EPFRA",
    short: "EPFRA",
    icon: ClipboardListIcon,
    description: "Penilaian EPFRA.",
  },
  {
    module: "observation-grace",
    label: "GRACE Score",
    short: "GRACE",
    icon: GaugeIcon,
    description: "Skor risiko GRACE.",
  },
  {
    module: "observation-nyeri",
    label: "Nyeri",
    short: "Nyeri",
    icon: FrownIcon,
    description: "Penilaian nyeri.",
  },
  {
    module: "observation-humpty-dumpty",
    label: "Humpty Dumpty",
    short: "Humpty",
    icon: BabyIcon,
    description: "Skala risiko jatuh anak (Humpty Dumpty).",
  },
  {
    module: "observation-morse",
    label: "Morse",
    short: "Morse",
    icon: PersonStandingIcon,
    description: "Skala risiko jatuh dewasa (Morse).",
  },
];

export function ObservationView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="Observation"
      icon={HeartPulseIcon}
      description="Tanda vital, hasil lab, dan penilaian klinis — sepuluh sumber SIMGOS — sinkron ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={ObservationForm}
    />
  );
}
