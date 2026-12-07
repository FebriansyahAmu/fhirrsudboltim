// Fetch tiruan untuk pratinjau Composition — HANYA dipakai /ui-preview/composition
// (development). Tanpa DB, tanpa Satu Sehat. Resume rawat inap meniru bentuk
// section SIMGOS (bertingkat) beserta info de-stale dari server.

import { createSyncMock, mockUuid, type MockRow } from "../_mock/sync-mock";

const LOINC = "http://loinc.org";
const PLACEHOLDER = { status: "additional", div: "Tidak ada data pada bagian ini." };

type Sec = Record<string, unknown>;

const code = (c: string, display: string) => ({ coding: [{ system: LOINC, code: c, display }] });
const text = (div: string) => ({ status: "additional", div });
const refs = (type: string, seed: number, n: number) =>
  Array.from({ length: n }, (_, i) => ({ reference: `${type}/${mockUuid(seed * 10 + i)}` }));

const isInap = (mod: string) => mod === "composition-resume";

/** Section resume rawat inap. `stale` = bentuk tersimpan SIMGOS sebelum dirakit ulang. */
function inapSections(r: MockRow, stale: boolean): Sec[] {
  const seed = 40 + r.index;
  return [
    {
      title: "Anamnesis",
      code: code("10164-2", "History of Present illness Narrative"),
      section: [
        { title: "Keluhan Utama", code: code("10154-3", "Chief complaint Narrative"), text: text("Demam 3 hari, mual, nyeri ulu hati.") },
        {
          title: "Riwayat Penyakit Pribadi Sekarang",
          code: code("11348-0", "History of Past illness Narrative"),
          text: text("Hipertensi sejak 2019, kontrol tidak teratur."),
        },
        // Tetap kosong → placeholder di tampilan Lengkap; di Asli kosong (cmp-1).
        { title: "Riwayat Alergi", code: code("48765-2", "Allergies and adverse reactions Document"), ...(stale ? {} : { text: PLACEHOLDER }) },
      ],
    },
    {
      title: "Pemeriksaan Fisik",
      code: code("29545-1", "Physical findings Narrative"),
      section: [
        // Basi: dibangun saat Observation belum punya id → tanpa entri.
        { title: "Tanda Vital", code: code("8716-3", "Vital signs"), ...(stale ? {} : { entry: refs("Observation", seed, 4) }) },
      ],
    },
    {
      title: "Perencanaan Perawatan",
      code: code("18776-5", "Plan of care note"),
      text: text("Rawat bersama Sp.PD, diet lunak rendah garam, evaluasi DL besok pagi."),
    },
    {
      title: "Pemeriksaan Penunjang",
      code: code("30954-2", "Relevant diagnostic tests/laboratory data Narrative"),
      section: [
        { title: "Hasil Pemeriksaan Laboratorium", code: code("11502-2", "Laboratory report"), entry: refs("Observation", seed + 1, 3) },
        { title: "Hasil Pemeriksaan Radiologi", code: code("18748-4", "Diagnostic imaging study"), ...(stale ? {} : { text: PLACEHOLDER }) },
      ],
    },
    {
      title: "Diagnosis",
      code: code("29548-5", "Diagnosis Narrative"),
      section: [
        {
          title: "Diagnosis Akhir",
          code: code("11535-2", "Hospital discharge Dx Narrative"),
          entry: stale ? [{ reference: null }, { reference: null }] : refs("Condition", seed + 2, 2),
        },
      ],
    },
    {
      title: "Tindakan/Prosedur Medis",
      code: code("47519-4", "History of Procedures Document"),
      entry: refs("Procedure", seed + 3, 1),
    },
    {
      title: "Perjalanan Kunjungan Pasien",
      code: code("8648-8", "Hospital course Narrative"),
      // DESKRIPSI kosong di SIMGOS: di Asli teksnya "" (melanggar cmp-1), di Lengkap diisi placeholder.
      text:
        r.index % 4 === 1
          ? stale
            ? text("")
            : PLACEHOLDER
          : text("Pasien membaik, demam turun hari ke-3, pulang atas persetujuan DPJP."),
    },
  ];
}

function jalanSections(r: MockRow): Sec[] {
  const seed = 70 + r.index;
  return [
    { title: "Anamnesis", code: code("10154-3", "Chief complaint Narrative"), text: text("Batuk berdahak 1 minggu, tanpa demam.") },
    {
      title: "Diagnosis",
      code: code("29548-5", "Diagnosis Narrative"),
      entry: r.index % 3 === 0 ? [...refs("Condition", seed, 1), { reference: null }] : refs("Condition", seed, 1),
    },
    { title: "Rencana Tindak Lanjut", code: code("18776-5", "Plan of care note"), text: text("Kontrol poli 1 minggu lagi.") },
  ];
}

/** Hasil bersih server (prune-only): entri tanpa referensi dibuang. */
const pruned = (sections: Sec[]): Sec[] =>
  sections.map((s) => (Array.isArray(s.entry) ? { ...s, entry: (s.entry as Sec[]).filter((e) => e.reference) } : s));

const TITLE: Record<string, string> = {
  composition: "Resume Medis Rawat Jalan",
  "composition-resume": "Resume Medis Rawat Inap",
};

export const installCompositionMock = createSyncMock({
  resourceType: "Composition",
  keyLabel: "No. Pendaftaran",
  search: { label: "No. Pendaftaran", by: "nopen" },
  columns: [
    { label: "Judul", type: "text" },
    { label: "Jenis", type: "text" },
    { label: "Pasien", type: "text" },
    { label: "Status", type: "code" },
    { label: "Tanggal", type: "date" },
    { label: "No. Pendaftaran", type: "code" },
  ],
  modules: {
    composition: { prefix: "", count: 38, offset: 0 },
    "composition-resume": { prefix: "", count: 21, offset: 3 },
  },
  cells: (r, mod) => [TITLE[mod], "Discharge summary", r.patient, "final", r.dateLabel, r.nopen],
  payload: (r, mod) => ({
    identifier: { system: "http://sys-ids.kemkes.go.id/composition/10000004", value: r.nopen },
    status: "final",
    type: code("18842-5", "Discharge summary"),
    category: [code("LP173421-1", "Report")],
    subject: { reference: "Patient/P02478375538", display: r.patient },
    encounter: { reference: `Encounter/${mockUuid(Number(r.nopen.slice(-4)))}`, display: `Kunjungan ${r.patient}` },
    date: new Date().toISOString().slice(0, 10),
    author: [{ reference: "Practitioner/10009880728", display: "dr. Alexander" }],
    title: TITLE[mod],
    custodian: { reference: "Organization/10000004" },
    section: isInap(mod) ? inapSections(r, false) : pruned(jalanSections(r)),
  }),
  payloadExtra: (r, mod) => {
    if (isInap(mod)) {
      return {
        enriched: ["section"],
        destale: {
          original: inapSections(r, true),
          changes: [
            "Dipulihkan: Tanda Vital, Diagnosis Akhir",
            "Diisi placeholder: Riwayat Alergi, Hasil Pemeriksaan Radiologi",
            "Referensi null dibuang: 2",
          ],
          recovered: ["Tanda Vital", "Diagnosis Akhir"],
          emptied: ["Riwayat Alergi", "Hasil Pemeriksaan Radiologi"],
          nullRefsRemoved: 2,
        },
      };
    }
    // Rawat jalan: hanya dibersihkan bila ada referensi null.
    if (r.index % 3 !== 0) return undefined;
    return {
      enriched: ["section"],
      destale: {
        original: jalanSections(r),
        changes: ["Referensi null dibuang: 1"],
        recovered: [],
        emptied: [],
        nullRefsRemoved: 1,
      },
    };
  },
  logPayload: (i) => ({ title: i % 2 ? TITLE.composition : TITLE["composition-resume"], status: "final" }),
  getQuery: "subject=Patient/P02478375538",
  failure: {
    text: "Constraint failed: cmp-1: 'A section must contain at least one of text, entries, or sub-sections'",
    expression: "Composition.section[4]",
  },
  seedNotes: [
    ["composition-resume", 1, "kuning", "400 · cmp-1: section Perjalanan Kunjungan Pasien kosong"],
    ["composition", 4, "biru", "Resume dikoreksi DPJP, kirim ulang setelah validasi"],
  ],
});
