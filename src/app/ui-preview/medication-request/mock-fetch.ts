// Fetch tiruan untuk pratinjau MedicationRequest — HANYA dipakai
// /ui-preview/medication-request (development). Tanpa DB, tanpa SIMGOS, tanpa
// Satu Sehat. Mencakup sel Kosong (resep tanpa pasien), payload bentuk SIMGOS
// (teks aturan pakai sering kosong, tanpa jadwal/dosis), dan alat Periksa resep.

import { createSyncMock, type MockRow } from "../_mock/sync-mock";
import {
  CATEGORY_SYSTEM,
  DOSE_RATE_SYSTEM,
  ROUTE_OPTIONS,
  ROUTE_SYSTEM,
} from "@/app/components/modules/medication-request/medication-request-options";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const COUNT = 14;
const BARANG = [1063, 643, 212, 875, 1402, 318, 954, 77, 1210, 566, 431, 1188, 290, 703];
const KEYS: string[] = [];
/** No. resep = refId (21) + barang + group_racikan, seperti registry. */
const keyOf = (nopen: string, i: number) => (KEYS[i] = `${nopen}01${String(40001 + i * 13).padStart(9, "0")}_${BARANG[i]}_0`);

const MEDS = [
  "Amlodipine Besilate 10 mg Tablet (GRAHA FARMA)",
  "Ceftriaxone Sodium 1 g Serbuk Injeksi (DEXA MEDICA)",
  "Paracetamol 500 mg Tablet (TRIFA RAYA LABORATORIES)",
  "Ranitidine 25 mg/mL Larutan Injeksi (HEXPHARM JAYA)",
  "Gentamicin 0,1% Salep Kulit (NOVELL PHARMACEUTICAL)",
  "Amoxicillin Trihydrate 500 mg Kapsul (KIMIA FARMA)",
];
const ROUTES = ["O", "inj.intravenous", "O", "P", "ointment", "O"];
const TEXTS = ["1 x 1 tablet pagi", "", "3 x 1 tablet bila demam", "", "Oleskan tipis 2 x sehari", ""];
const DOCTORS = ["dr. Dokter Umum", "dr. Dokter Spesialis Penyakit Dalam", "dr. Dokter Spesialis Anak"];
/** Kunjungan tanpa pasien/Encounter (data lama) → sel Pasien "Kosong". */
const NO_SUBJECT = new Set([3, 7]);
const URGENT = new Set([1, 8]);

const pick = <T,>(arr: readonly T[], i: number) => arr[i % arr.length];
const routeLabel = (code: string) => ROUTE_OPTIONS.find((r) => r.code === code)?.label ?? code;

function payload(r: MockRow) {
  const i = r.index;
  const route = pick(ROUTES, i);
  const routeOpt = ROUTE_OPTIONS.find((x) => x.code === route);
  return {
    identifier: [
      { use: "official", value: KEYS[i]?.slice(0, 21) ?? r.nopen, system: "http://sys-ids.kemkes.go.id/prescription/100025669" },
      { use: "official", value: `${KEYS[i]?.slice(0, 21) ?? r.nopen}-${(i % 6) + 1}`, system: "http://sys-ids.kemkes.go.id/prescription-item/100025669" },
    ],
    status: "completed",
    intent: "order",
    category: [{ coding: [{ code: "outpatient", system: CATEGORY_SYSTEM, display: "Outpatient" }] }],
    priority: URGENT.has(i) ? "urgent" : "routine",
    reportedBoolean: true,
    medicationReference: { display: pick(MEDS, i), reference: `Medication/7c1e${String(i).padStart(4, "0")}-0000-4000-8000-00000000${String(i).padStart(4, "0")}` },
    ...(NO_SUBJECT.has(i)
      ? {}
      : {
          subject: { display: r.patient, reference: `Patient/P0${String(2000000000 + i * 7919)}` },
          encounter: { reference: `Encounter/3f2a00${String(i).padStart(2, "0")}-7c1e-4b2a-9d3e-00000000${String(i).padStart(4, "0")}` },
        }),
    authoredOn: "2026-12-08T02:27:49+00:00",
    requester: { display: pick(DOCTORS, i), reference: `Practitioner/1001${String(2700000 + i)}` },
    dosageInstruction: [
      {
        text: pick(TEXTS, i),
        route: { coding: [{ code: route, system: ROUTE_SYSTEM, display: routeOpt?.display ?? route }] },
        sequence: 1,
        doseAndRate: [{ type: { coding: [{ code: "ordered", system: DOSE_RATE_SYSTEM, display: "Ordered" }] } }],
        patientInstruction: pick(TEXTS, i),
      },
    ],
    dispenseRequest: { performer: { reference: "Organization/100025669" } },
  };
}

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (url.pathname !== "/api/ihs/medication-request/reconcile" || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string };
  if (body.action !== "check") return json({ error: "Aksi tidak didukung untuk MedicationRequest" }, 400);
  await delay(600);
  const noSubject = [...NO_SUBJECT].map((i) => KEYS[i]);
  return json({
    total: COUNT,
    sent: 6,
    ready: 3,
    waitingMedication: 0,
    waitingEncounter: 2,
    noSubject,
    noSubjectCount: noSubject.length,
    noRequesterCount: 0,
    noInstructionCount: 9,
    noScheduleCount: COUNT,
    latestNopen: "2612080015",
    upstreamUnsent: 37,
    requestPending: 2,
    dispenseUnsent: 12,
    dispenseLinked: 5,
    dispenseAuthFillable: 1,
  });
}

export const installMedicationRequestMock = createSyncMock({
  resourceType: "MedicationRequest",
  keyLabel: "No. resep",
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Obat", type: "text" },
    { label: "Dokter", type: "text" },
    { label: "Rute", type: "text" },
    { label: "Aturan pakai", type: "text" },
    { label: "Tgl. resep", type: "date" },
  ],
  modules: { "medication-request": { prefix: "", count: COUNT, offset: 1 } },
  keyOf: (nopen, i) => keyOf(nopen, i),
  cells: (r) => {
    const i = r.index;
    return [
      NO_SUBJECT.has(i) ? null : r.patient,
      pick(MEDS, i),
      pick(DOCTORS, i),
      routeLabel(pick(ROUTES, i)),
      pick(TEXTS, i) || null,
      r.dateLabel,
    ];
  },
  payload: (r) => payload(r),
  routes,
  logPayload: () => ({ status: "completed", intent: "order" }),
  getQuery: "",
  failure: {
    text: "Reference is mandatory : MedicationRequest.subject (RuleNumber: 10136)",
    expression: "MedicationRequest.subject",
  },
  seedNotes: [
    ["medication-request", 3, "merah", "400 · kunjungan tanpa pasien — data lama, tidak bisa dikirim"],
    ["medication-request", 7, "kuning", "Konfirmasi aturan pakai ke dokter sebelum kirim"],
  ],
});
