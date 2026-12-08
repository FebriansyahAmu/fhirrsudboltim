"use client";

import { ClipboardCheckIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import QuestionnaireResponseForm from "./QuestionnaireResponseForm";
import { QUESTIONNAIRE_RESPONSE_EXTENSION } from "./questionnaire-response-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Kirim pengkajian resep",
    desc: "Isi daftar periksa Q0007 (administrasi, farmasetik, klinis) dan referensinya, atau muat dari SIMGOS.",
  },
  GET: {
    title: "Ambil QuestionnaireResponse",
    desc: "Ambil satu pengkajian berdasarkan ID, atau cari milik pasien / kunjungan.",
  },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi pengkajian yang sudah ada (butuh ID). Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: {
    title: "Perbarui sebagian",
    desc: "Ubah bagian tertentu dengan JSON Patch, mis. menandai salah input (butuh ID).",
  },
};

// Satu tabel SIMGOS (`questionnaire_response`), dibangun proc telaah resep.
const KINDS: readonly SyncKind[] = [
  {
    module: "questionnaire-response",
    label: "Pengkajian resep",
    short: "Pengkajian",
    icon: ClipboardCheckIcon,
    description:
      "Telaah resep oleh apoteker (Questionnaire Q0007), dibangun SIMGOS dari order resep yang sudah ditelaah. Butuh Encounter kunjungan yang terkirim; pasien, apoteker, dan source wajib — sel kosong ditandai “Kosong”. Jawaban SIMGOS hampir selalu “Sesuai”; hanya alergi/ROTD (3.3) yang mengikuti catatan resep.",
    extension: QUESTIONNAIRE_RESPONSE_EXTENSION,
  },
];

export function QuestionnaireResponseView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="QuestionnaireResponse"
      icon={ClipboardCheckIcon}
      description="Pengkajian resep farmasi (Q0007) — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={QuestionnaireResponseForm}
    />
  );
}
