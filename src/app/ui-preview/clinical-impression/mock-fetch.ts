// Fetch tiruan untuk pratinjau ClinicalImpression — HANYA dipakai
// /ui-preview/clinical-impression (development). Tanpa DB, tanpa Satu Sehat.

import { createSyncMock, mockUuid } from "../_mock/sync-mock";

const ANAMNESIS = [
  "Demam menggigil 3 hari disertai sakit kepala; riwayat DM tipe 2.",
  "Nyeri ulu hati sejak kemarin, mual tanpa muntah.",
  "Batuk berdahak 1 minggu, sesak saat aktivitas.",
  "Nyeri dada kiri menjalar ke lengan, keringat dingin.",
];
const DIAGNOSA = [
  "Demam tifoid — klinis dan Widal positif.",
  "Dispepsia fungsional, tanpa tanda bahaya.",
  "Pneumonia komunitas, CURB-65 = 1.",
  "Suspek sindrom koroner akut, rujuk ICCU.",
];

const isDiagnosa = (mod: string) => mod === "clinicalimpression-diagnosa";
const summary = (mod: string, i: number) => (isDiagnosa(mod) ? DIAGNOSA : ANAMNESIS)[i % 4];
const code = (mod: string) =>
  isDiagnosa(mod)
    ? { code: "439401001", display: "Diagnosis" }
    : { code: "312850006", display: "History of disorder" };

export const installClinicalImpressionMock = createSyncMock({
  resourceType: "ClinicalImpression",
  keyLabel: "No. Kesan",
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Penilaian", type: "text" },
    { label: "Ringkasan", type: "text" },
    { label: "Status", type: "code" },
    { label: "No. Pendaftaran", type: "code" },
    { label: "Tanggal", type: "date" },
  ],
  modules: {
    "clinicalimpression-anamnesis": { prefix: "A", count: 34, offset: 1 },
    "clinicalimpression-diagnosa": { prefix: "D", count: 21, offset: 4 },
  },
  cells: (r, mod) => [r.patient, code(mod).display, summary(mod, r.index), "completed", r.nopen, r.dateLabel],
  payload: (r, mod) => ({
    status: "completed",
    code: { coding: [{ system: "http://snomed.info/sct", ...code(mod) }] },
    subject: { reference: "Patient/P02478375538", display: r.patient },
    encounter: { reference: `Encounter/${mockUuid(Number(r.nopen.slice(-4)))}` },
    effectiveDateTime: new Date().toISOString(),
    date: new Date().toISOString(),
    assessor: { reference: "Practitioner/10009880728" },
    summary: summary(mod, r.index),
  }),
  logPayload: (i) => ({ status: "completed", summary: ANAMNESIS[i % 4] }),
  getQuery: "status=completed",
  failure: {
    text: "Reference is mandatory : ClinicalImpression.encounter (RuleNumber: 10130)",
    expression: "ClinicalImpression.encounter",
  },
  seedNotes: [
    ["clinicalimpression-anamnesis", 1, "merah", "Nama pasien di SIMGOS tidak cocok dengan IHS"],
    ["clinicalimpression-anamnesis", 6, "kuning", "400 · Reference is mandatory: ClinicalImpression.encounter"],
    ["clinicalimpression-anamnesis", 11, "hijau", "Sudah dikoreksi petugas rekam medis"],
    ["clinicalimpression-anamnesis", 15, "biru", "Konfirmasi DPJP"],
    ["clinicalimpression-diagnosa", 3, "merah", "Kode diagnosa kosong"],
  ],
});
