// Fetch tiruan untuk pratinjau MedicationStatement — HANYA dipakai
// /ui-preview/medication-statement (development). Tanpa DB, tanpa SIMGOS, tanpa
// Satu Sehat. Payload bentuk SIMGOS (kategori Rawat jalan, sumber = pasien,
// jadwal dari signa, teks sering kosong) dan alat Periksa riwayat obat.

import { createSyncMock, type MockRow } from "../_mock/sync-mock";
import { STATEMENT_CATEGORY_SYSTEM } from "@/app/components/modules/medication-statement/medication-statement-options";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const COUNT = 14;
const BARANG = [766, 643, 212, 875, 1402, 318, 767, 77, 1210, 566, 431, 1188, 290, 703];
/** No. penyerahan = refId kunjungan farmasi (19) + barang + group_racikan, seperti registry. */
const keyOf = (nopen: string, i: number) => `${nopen}0${String(40001 + i * 13).padStart(8, "0")}_${BARANG[i]}_0`;

const MEDS = [
  "Amlodipine Besilate 10 mg Tablet (GRAHA FARMA)",
  "Ceftriaxone Sodium 1 g Serbuk Injeksi (DEXA MEDICA)",
  "Paracetamol 500 mg Tablet (TRIFA RAYA LABORATORIES)",
  "Ranitidine 25 mg/mL Larutan Injeksi (HEXPHARM JAYA)",
  "Gentamicin 0,1% Salep Kulit (NOVELL PHARMACEUTICAL)",
  "Amoxicillin Trihydrate 500 mg Kapsul (KIMIA FARMA)",
];
const FREQ = [1, 2, 3, 2, 2, 3];
const TEXTS = ["1 x 1 tablet pagi", "", "3 x 1 tablet bila demam", "", "Oleskan tipis 2 x sehari", ""];

const pick = <T,>(arr: readonly T[], i: number) => arr[i % arr.length];

function payload(r: MockRow) {
  const i = r.index;
  const subject = { display: r.patient, reference: `Patient/P0${String(2000000000 + i * 7919)}` };
  const effective = "2026-12-08T02:27:49+00:00";
  const text = pick(TEXTS, i);
  return {
    status: "completed",
    category: { coding: [{ code: "outpatient", system: STATEMENT_CATEGORY_SYSTEM, display: "Outpatient" }] },
    medicationReference:
      r.state === "waiting"
        ? { reference: null }
        : { display: pick(MEDS, i), reference: `Medication/7c1e${String(i).padStart(4, "0")}-0000-4000-8000-00000000${String(i).padStart(4, "0")}` },
    subject,
    context: { display: `Kunjungan ${r.patient}`, reference: `Encounter/3f2a00${String(i).padStart(2, "0")}-7c1e-4b2a-9d3e-00000000${String(i).padStart(4, "0")}` },
    effectiveDateTime: effective,
    dateAsserted: effective,
    informationSource: subject,
    dosage: [
      {
        ...(text ? { text } : { text: null }),
        timing: { repeat: { frequency: pick(FREQ, i), period: 1, periodUnit: "d" } },
        sequence: 1,
      },
    ],
  };
}

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (url.pathname !== "/api/ihs/medication-statement/reconcile" || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string };
  if (body.action !== "check") return json({ error: "Aksi tidak didukung untuk MedicationStatement" }, 400);
  await delay(600);
  // Angka nyata SIMGOS per 2026-12-09.
  return json({
    total: 4457,
    sent: 3591,
    ready: 866,
    readyOk: 866,
    held: 0,
    waitingMedication: 0,
    waitingEncounter: 0,
    zeroFrequencyCount: 0,
    backlogOldest: "2409030013",
    backlogLatest: "2609080006",
    dispenseUnsent: 1365,
    noTextCount: 2675,
    outpatientOnInpatient: 1495,
    outpatientOnEmergency: 2777,
    latestNopen: "2611210018",
    failures: [],
    lastSuccessAt: "2026-11-30T09:20:55.214Z",
  });
}

export const installMedicationStatementMock = createSyncMock({
  resourceType: "MedicationStatement",
  keyLabel: "No. Penyerahan",
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Obat", type: "text" },
    { label: "Frekuensi", type: "text" },
    { label: "Keterangan", type: "text" },
    { label: "Tgl. pakai", type: "date" },
  ],
  modules: { "medication-statement": { prefix: "", count: COUNT, offset: 1 } },
  keyOf: (nopen, i) => keyOf(nopen, i),
  cells: (r) => {
    const i = r.index;
    return [r.patient, pick(MEDS, i), `${pick(FREQ, i)}× sehari`, pick(TEXTS, i) || null, r.dateLabel];
  },
  payload: (r) => payload(r),
  routes,
  logPayload: () => ({ status: "completed" }),
  getQuery: "",
  failure: {
    text: "Reference not found: Medication",
    expression: "MedicationStatement.medicationReference",
  },
  dependsOnLabel: "Medication",
  seedNotes: [["medication-statement", 3, "kuning", "Cek ulang tanggal pakai — kunjungan ranap lama"]],
});
