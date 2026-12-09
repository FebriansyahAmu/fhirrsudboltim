// Fetch tiruan untuk pratinjau MedicationDispense — HANYA dipakai
// /ui-preview/medication-dispense (development). Tanpa DB, tanpa SIMGOS, tanpa
// Satu Sehat. Mencakup sel Kosong (satuan BZA tak terpetakan, apoteker kosong),
// payload bentuk SIMGOS (jadwal & dosis dari signa, teks sering kosong), dan
// alat Periksa penyerahan.

import { createSyncMock, type MockRow } from "../_mock/sync-mock";
import { DISPENSE_CATEGORY_SYSTEM } from "@/app/components/modules/medication-dispense/medication-dispense-options";
import { DOSE_RATE_SYSTEM, UCUM } from "@/app/components/modules/medication-request/medication-request-options";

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
const UNITS = ["mg", "/mL", "mg", "mL", "g", "mg"];
const QTYS = [2, 3, 1, 10, 6, 2];
const SIGNA: [number, number][] = [[1, 1], [2, 1], [3, 1], [2, 1], [2, 1], [3, 1]];
const TEXTS = ["1 x 1 tablet pagi", "", "3 x 1 tablet bila demam", "", "Oleskan tipis 2 x sehari", ""];
const PHARMACISTS = ["Apoteker Depo 1", "Apoteker Depo 2", "Asisten Apoteker"];
/** Satuan BZA tak terpetakan (sistem null) → sel Satuan "Kosong", pasti ditolak Rule 10050. */
const NO_UNIT = new Set([2, 6]);
/** NIP petugas farmasi belum terpetakan → sel Apoteker "Kosong". */
const NO_PERFORMER = new Set([7]);

const pick = <T,>(arr: readonly T[], i: number) => arr[i % arr.length];

function payload(r: MockRow) {
  const i = r.index;
  const unit = NO_UNIT.has(i) ? null : pick(UNITS, i);
  const system = unit ? UCUM : null;
  const [f, p] = pick(SIGNA, i);
  const handed = "2026-12-08T02:27:49+00:00";
  return {
    identifier: [
      { use: "official", value: r.key.slice(0, 19), system: "http://sys-ids.kemkes.go.id/prescription/100025669" },
      { use: "official", value: `${r.key.slice(0, 19)}01`, system: "http://sys-ids.kemkes.go.id/prescription-item/100025669" },
    ],
    status: "completed",
    category: { coding: [{ code: "outpatient", system: DISPENSE_CATEGORY_SYSTEM, display: "Outpatient" }] },
    medicationReference: { display: pick(MEDS, i), reference: `Medication/7c1e${String(i).padStart(4, "0")}-0000-4000-8000-00000000${String(i).padStart(4, "0")}` },
    subject: { display: r.patient, reference: `Patient/P0${String(2000000000 + i * 7919)}` },
    context: { reference: `Encounter/3f2a00${String(i).padStart(2, "0")}-7c1e-4b2a-9d3e-00000000${String(i).padStart(4, "0")}` },
    ...(NO_PERFORMER.has(i)
      ? {}
      : { performer: [{ actor: { display: pick(PHARMACISTS, i), reference: `Practitioner/1002${String(2700000 + i)}` } }] }),
    location: { display: "DEPO FARMASI", reference: "Location/5b0c0000-1111-4222-8333-000000000001" },
    ...(r.state === "waiting"
      ? {}
      : { authorizingPrescription: [{ reference: `MedicationRequest/9a1b00${String(i).padStart(2, "0")}-0000-4000-8000-00000000${String(i).padStart(4, "0")}` }] }),
    quantity: { value: pick(QTYS, i), code: unit, system },
    daysSupply: { value: 1, unit: "Day", system: UCUM, code: "d" },
    whenPrepared: handed,
    whenHandedOver: handed,
    dosageInstruction: [
      {
        text: pick(TEXTS, i),
        timing: { repeat: { frequency: f, period: p, periodUnit: "d" } },
        sequence: 1,
        doseAndRate: [
          {
            type: { coding: [{ code: "ordered", system: DOSE_RATE_SYSTEM, display: "Ordered" }] },
            doseQuantity: { value: f, code: unit, system },
          },
        ],
      },
    ],
  };
}

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (url.pathname !== "/api/ihs/medication-dispense/reconcile" || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string };
  if (body.action !== "check") return json({ error: "Aksi tidak didukung untuk MedicationDispense" }, 400);
  await delay(600);
  return json({
    total: 5822,
    sent: 4457,
    ready: 496,
    readyOk: 0,
    readyNoUnit: 430,
    readyNoAuth: 94,
    noUnitCount: 522,
    blockedDrugs: [
      { barang: 766, name: "Parasetamol Tab 500 mg (2025)", rows: 279, noBza: false },
      { barang: 767, name: "Ringer laktat Infus (2025)", rows: 118, noBza: false },
      { barang: 563, name: "Difenhidramin injeksi", rows: 62, noBza: true },
      { barang: 1069, name: "Antasida Doen Suspensi 60 ml (RS 2026)", rows: 30, noBza: false },
      { barang: 414, name: "Kalium Klorida tablet/KSR", rows: 21, noBza: true },
      { barang: 356, name: "Metamizol injeksi (2023 DAK)", rows: 8, noBza: true },
      { barang: 561, name: "Cendo Hyalub", rows: 2, noBza: true },
    ],
    noAuthCount: 885,
    noAuthNoOrder: 24,
    noAuthRequestMissing: 806,
    noAuthRequestUnsent: 4,
    noAuthRequestSent: 51,
    dispenseAuthFillable: 0,
    noPerformerCount: 121,
    waitingEncounter: 5,
    waitingMedication: 0,
    zeroFrequencyCount: 11,
    noInstructionCount: 3528,
    latestNopen: "2611210018",
    statementTotal: 4457,
    statementSent: 3591,
    failures: [
      { message: "Invalid coding system:", rule: "10050", total: 485, lastAt: "2026-11-30T08:22:00.482Z" },
      { message: "Invalid coding system:", rule: "10357", total: 76, lastAt: "2026-11-27T04:19:59.899Z" },
      { message: "Found duplicate: MedicationDispense", rule: "20002", total: 5, lastAt: "2026-09-08T05:42:41.547Z" },
      {
        message: "Reference is mandatory: MedicationDispense.authorizingPrescription",
        rule: "10393",
        total: 2,
        lastAt: "2026-09-08T05:21:36.252Z",
      },
    ],
    lastSuccessAt: "2026-11-30T08:22:05.556Z",
  });
}

export const installMedicationDispenseMock = createSyncMock({
  resourceType: "MedicationDispense",
  keyLabel: "No. Penyerahan",
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Obat", type: "text" },
    { label: "Satuan", type: "text" },
    { label: "Apoteker", type: "text" },
    { label: "Diserahkan", type: "date" },
  ],
  modules: { "medication-dispense": { prefix: "", count: COUNT, offset: 1 } },
  keyOf: (nopen, i) => keyOf(nopen, i),
  cells: (r) => {
    const i = r.index;
    const unit = pick(UNITS, i);
    return [
      r.patient,
      pick(MEDS, i),
      NO_UNIT.has(i) ? null : unit === "/mL" ? "per mL" : unit,
      NO_PERFORMER.has(i) ? null : pick(PHARMACISTS, i),
      r.dateLabel,
    ];
  },
  payload: (r) => payload(r),
  routes,
  logPayload: () => ({ status: "completed" }),
  getQuery: "",
  failure: {
    text: "Invalid coding system:  (RuleNumber: 10050)",
    expression: "MedicationDispense.quantity.system",
  },
  dependsOnLabel: "MedicationRequest",
  seedNotes: [
    ["medication-dispense", 2, "merah", "400 · satuan BZA Parasetamol belum dipetakan — minta farmasi isi di master"],
    ["medication-dispense", 7, "kuning", "Apoteker belum terdaftar Practitioner"],
  ],
});
