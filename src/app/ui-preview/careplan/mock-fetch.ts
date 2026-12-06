// Fetch tiruan untuk pratinjau CarePlan — HANYA dipakai /ui-preview/careplan
// (development). Tidak membaca DB dan tidak mengirim apa pun ke Satu Sehat.

import { createSyncMock, mockUuid } from "../_mock/sync-mock";

const TITLES = [
  "Perencanaan Pemulangan Pasien",
  "Rencana Perawatan Lanjutan",
  "Kontrol Ulang Poli Penyakit Dalam",
  "Rencana Rehabilitasi",
];

const title = (module: string, i: number) => (module === "careplan-jadwal" ? "Kontrol ulang 2 minggu" : TITLES[i % TITLES.length]);

export const installCarePlanMock = createSyncMock({
  resourceType: "CarePlan",
  keyLabel: "No. Rencana",
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Rencana", type: "text" },
    { label: "Kategori", type: "text" },
    { label: "Status", type: "code" },
    { label: "No. Pendaftaran", type: "code" },
    { label: "Dibuat", type: "date" },
  ],
  modules: {
    careplan: { prefix: "", count: 37, offset: 0 },
    "careplan-jadwal": { prefix: "K", count: 12, offset: 3 },
  },
  cells: (r, mod) => [r.patient, title(mod, r.index), "Discharge care plan", "active", r.nopen, r.dateLabel],
  payload: (r, mod) => ({
    title: title(mod, r.index),
    status: "active",
    intent: "plan",
    description: "Pasien kontrol ulang dan melanjutkan terapi rawat jalan.",
    category: [{ coding: [{ system: "http://snomed.info/sct", code: "736372004", display: "Discharge care plan" }] }],
    subject: { reference: "Patient/P02478375538", display: r.patient },
    encounter: { reference: `Encounter/${mockUuid(Number(r.nopen.slice(-4)))}` },
    created: new Date().toISOString(),
    author: { reference: "Practitioner/10009880728" },
  }),
  logPayload: (i) => ({ status: "active", intent: "plan", title: TITLES[i % TITLES.length] }),
  getQuery: "status=active",
  failure: { text: "Reference is mandatory : CarePlan.encounter (RuleNumber: 10130)", expression: "CarePlan.encounter" },
  seedNotes: [
    ["careplan", 2, "merah", "NIK pasien belum terdaftar di Satu Sehat"],
    ["careplan", 8, "kuning", "400 · Reference is mandatory: CarePlan.encounter"],
    ["careplan", 13, "biru", "Konfirmasi DPJP"],
  ],
});
