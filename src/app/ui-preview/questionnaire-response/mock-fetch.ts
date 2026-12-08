// Fetch tiruan untuk pratinjau QuestionnaireResponse — HANYA dipakai
// /ui-preview/questionnaire-response (development). Tanpa DB, tanpa SIMGOS, tanpa
// Satu Sehat. Mencakup baris menunggu Encounter, sel Kosong (pasien/apoteker),
// payload bentuk SIMGOS (grup 2 & 3 tersarang di grup 1, "+00:00"), dan dua alat.

import { createSyncMock, mockUuid, type MockRow } from "../_mock/sync-mock";
import { CODING_ANSWERS, Q0007_URL } from "@/app/components/modules/questionnaire-response/questionnaire-response-options";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const COUNT = 16;
const NOPEN_AT: string[] = [];
/** No. resep (21 karakter) dari No. Pendaftaran + indeks. */
const keyOf = (nopen: string, i: number) => {
  NOPEN_AT[i] = nopen;
  return `${nopen}01${String(48210 + i * 37).padStart(9, "0")}`;
};
const keyAt = (i: number) => keyOf(NOPEN_AT[i] ?? "2612080000", i);

/** Baris tanpa pasien (kunjungan ranap) & tanpa apoteker. */
const NO_PATIENT = new Set([7]);
const NO_AUTHOR = new Set([11]);
/** 3.3 alergi/ROTD "Ada" (seperti SIMGOS: catatan "-" pun dianggap ada). */
const allergy = (i: number) => i % 3 !== 1;

const APOTEKER = ["Apt. Nurhayati Mokoginta", "Apt. Rizal Paputungan"];
/** Waktu seperti SIMGOS: UTC "+00:00". */
const utc = (ms: number) => `${new Date(ms).toISOString().slice(0, 19)}+00:00`;

const coding = (linkId: string, text: string) => ({ linkId, text, answer: [{ valueCoding: { ...CODING_ANSWERS.sesuai } }] });
const bool = (linkId: string, text: string, v: boolean) => ({ linkId, text, answer: [{ valueBoolean: v }] });

/** Struktur `item` persis bentuk proc SIMGOS: grup 2 & 3 di dalam grup 1. */
function simgosItems(i: number) {
  return [
    {
      linkId: "1",
      text: "Persyaratan Administrasi",
      item: [
        coding("1.1", "Apakah nama, umur, jenis kelamin, berat badan dan tinggi badan pasien sudah sesuai?"),
        coding("1.2", "Apakah nama, nomor ijin, alamat dan paraf dokter sudah sesuai?"),
        coding("1.3", "Apakah tanggal resep sudah sesuai?"),
        coding("1.4", "Apakah ruangan/unit asal resep sudah sesuai?"),
        {
          linkId: "2",
          text: "Persyaratan Farmasetik",
          item: [
            coding("2.1", "Apakah nama obat, bentuk dan kekuatan sediaan sudah sesuai?"),
            coding("2.2", "Apakah dosis dan jumlah obat sudah sesuai?"),
            coding("2.3", "Apakah stabilitas obat sudah sesuai?"),
            coding("2.4", "Apakah aturan dan cara penggunaan obat sudah sesuai?"),
          ],
        },
        {
          linkId: "3",
          text: "Persyaratan Klinis",
          item: [
            coding("3.1", "Apakah ketepatan indikasi, dosis, dan waktu penggunaan obat sudah sesuai?"),
            bool("3.2", "Apakah terdapat duplikasi pengobatan?", false),
            bool("3.3", "Apakah terdapat alergi dan reaksi obat yang tidak dikehendaki (ROTD)?", allergy(i)),
            bool("3.4", "Apakah terdapat kontraindikasi pengobatan?", false),
            bool("3.5", "Apakah terdapat dampak interaksi obat?", false),
          ],
        },
      ],
    },
  ];
}

function payload(r: MockRow) {
  const authored = Date.now() - (r.index / 3) * 86_400_000 - (2 + (r.index % 4)) * 3600_000;
  const waiting = r.state === "waiting";
  const noPatient = waiting || NO_PATIENT.has(r.index);
  const patient = { reference: "Patient/P02478375538", display: r.patient };
  return {
    questionnaire: Q0007_URL,
    status: "completed",
    ...(noPatient ? {} : { subject: patient, source: { reference: patient.reference, display: patient.display } }),
    ...(waiting ? {} : { encounter: { reference: `Encounter/${mockUuid(r.index + 500)}`, display: `Kunjungan ${r.patient}` } }),
    authored: utc(authored),
    ...(NO_AUTHOR.has(r.index) ? {} : { author: { reference: "Practitioner/10009880728", display: APOTEKER[r.index % 2] } }),
    item: simgosItems(r.index),
  };
}

// ── Alat: periksa (baca saja) + segarkan uji 1 → sisanya → 0 ─────────────
let refreshable = 3;

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (url.pathname !== "/api/ihs/questionnaire-response/reconcile" || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string; limit?: number };
  await delay(body.action === "check" ? 600 : 900);
  if (body.action === "check") {
    return json({
      total: COUNT,
      sent: 6,
      ready: 2 + (3 - refreshable),
      refreshable,
      waitingEncounter: 2,
      noSubject: [keyAt(7)],
      noSubjectCount: 1,
      noAuthor: [keyAt(11)],
      noAuthorCount: 1,
      allergyMismatch: [keyAt(2), keyAt(3), keyAt(6)],
      allergyMismatchCount: 3,
    });
  }
  const n = body.limit === 1 ? Math.min(1, refreshable) : refreshable;
  refreshable -= n;
  return json({ updated: n, pilot: body.limit === 1, done: true });
}

export const installQuestionnaireResponseMock = createSyncMock({
  resourceType: "QuestionnaireResponse",
  keyLabel: "No. resep",
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Apoteker", type: "text" },
    { label: "Alergi/ROTD", type: "text" },
    { label: "No. Pendaftaran", type: "code" },
    { label: "Tgl. daftar", type: "yymmdd" },
    { label: "Diisi", type: "date" },
  ],
  modules: { "questionnaire-response": { prefix: "", count: COUNT, offset: 1 } },
  keyOf: (nopen, i) => keyOf(nopen, i),
  cells: (r) => [
    r.state === "waiting" || NO_PATIENT.has(r.index) ? null : r.patient,
    NO_AUTHOR.has(r.index) ? null : APOTEKER[r.index % 2],
    allergy(r.index) ? "Ada" : "Tidak ada",
    r.nopen,
    r.dateLabel,
    r.dateLabel,
  ],
  payload: (r) => payload(r),
  routes,
  logPayload: () => ({ questionnaire: Q0007_URL, status: "completed" }),
  getQuery: `questionnaire=${encodeURIComponent(Q0007_URL)}&patient=Patient/P02478375538`,
  failure: {
    text: "Reference is mandatory : QuestionnaireResponse.source",
    expression: "QuestionnaireResponse.source",
  },
  seedNotes: [
    ["questionnaire-response", 7, "merah", "400 · source kosong — kunjungan ranap digabung ke Encounter IGD"],
    ["questionnaire-response", 3, "kuning", "Encounter kunjungan belum terkirim, tunggu"],
  ],
});
