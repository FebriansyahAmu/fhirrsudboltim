// Fetch tiruan untuk pratinjau AllergyIntolerance — HANYA dipakai
// /ui-preview/allergy (development). Tanpa DB, tanpa SIMGOS, tanpa Satu Sehat.
// Payload bentuk SIMGOS (identifier objek, status active/confirmed, "tidak ada
// alergi" berkategori Biologis, sebagian tanpa kategori) dan alat Periksa alergi.

import { createSyncMock, type MockRow } from "../_mock/sync-mock";
import {
  CLINICAL_SYSTEM,
  KFA_SYSTEM,
  SNOMED_SYSTEM,
  VERIFICATION_SYSTEM,
} from "@/app/components/modules/allergy-intolerance/allergy-intolerance-options";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const COUNT = 14;

/** [sistem, kode, display, kategori (null = kosong), keterangan] */
const ALLERGENS: readonly [string, string, string, string | null, string][] = [
  [SNOMED_SYSTEM, "137650007", "No known allergies", "biologic", "Tidak ada"],
  [SNOMED_SYSTEM, "260414001", "Nothing", "biologic", "-"],
  [KFA_SYSTEM, "91000375", "Ranitidine", "medication", "Gatal dan bentol setelah injeksi"],
  [SNOMED_SYSTEM, "44027008", "Seafood", "food", "Gatal setelah makan udang"],
  [SNOMED_SYSTEM, "137650007", "No known allergies", "biologic", ""],
  [SNOMED_SYSTEM, "260414001", "Nothing", null, "-"],
  [SNOMED_SYSTEM, "18536001", "House dust mite", "environment", "Bersin pagi hari"],
];
const CAT_LABEL: Record<string, string> = { medication: "Obat", food: "Makanan", environment: "Lingkungan", biologic: "Biologis" };

const pick = <T,>(arr: readonly T[], i: number) => arr[i % arr.length];

function payload(r: MockRow) {
  const i = r.index;
  const [system, code, display, category, text] = pick(ALLERGENS, i);
  const recorded = "2026-12-08T02:27:49+00:00";
  return {
    identifier: { use: "official", value: String(700000 + i), system: "http://sys-ids.kemkes.go.id/allergy/100025669" },
    clinicalStatus: { coding: [{ code: "active", system: CLINICAL_SYSTEM, display: "Active" }] },
    verificationStatus: { coding: [{ code: "confirmed", system: VERIFICATION_SYSTEM, display: "Confirmed" }] },
    category: [category],
    code: { text, coding: [{ code, system, display }] },
    patient: { display: r.patient, reference: `Patient/P0${String(2000000000 + i * 7919)}` },
    encounter:
      r.state === "waiting"
        ? { reference: null }
        : { display: `Kunjungan ${r.patient}`, reference: `Encounter/3f2a00${String(i).padStart(2, "0")}-7c1e-4b2a-9d3e-00000000${String(i).padStart(4, "0")}` },
    recordedDate: recorded,
    recorder: { display: "Perawat poli", reference: `Practitioner/1000${String(1000000 + i)}` },
  };
}

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (url.pathname !== "/api/ihs/allergy/reconcile" || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string };
  if (body.action !== "check") return json({ error: "Aksi tidak didukung untuk AllergyIntolerance" }, 400);
  await delay(600);
  // Angka nyata SIMGOS per 2026-12-09.
  return json({
    total: 986,
    sent: 368,
    readyOk: 437,
    noCategory: 55,
    waitingEncounter: 112,
    waitingPatient: 50,
    staleEncounter: 392,
    stalePatient: 89,
    noted: 16,
    notedYellow: 16,
    held: 617,
    backlogOldest: "2411270008",
    backlogLatest: "2612090006",
    noKnownAllergy: 906,
    noKnownAllergySent: 314,
    noTextCount: 547,
    latestNopen: "2612090006",
    failures: [
      { message: "unparseable_resource", rule: null, total: 21, lastAt: "2026-11-23T07:17:16.838Z" },
      { message: "Reference is mandatory: AllergyIntolerance.encounter", rule: "10374", total: 1, lastAt: "2026-08-31T10:26:19.243Z" },
      { message: "Element not found: AllergyIntolerance.category", rule: "10075", total: 1, lastAt: "2026-04-15T02:11:22.126Z" },
    ],
    lastSuccessAt: "2026-11-23T07:28:15.587Z",
  });
}

export const installAllergyIntoleranceMock = createSyncMock({
  resourceType: "AllergyIntolerance",
  keyLabel: "ID Alergi",
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Alergen", type: "text" },
    { label: "Kategori", type: "text" },
    { label: "Keterangan", type: "text" },
    { label: "Direkam", type: "date" },
  ],
  modules: { allergy: { prefix: "", count: COUNT, offset: 1 } },
  keyOf: (_nopen, i) => String(700000 + i),
  cells: (r) => {
    const [, , display, category, text] = pick(ALLERGENS, r.index);
    return [r.patient, display, category ? CAT_LABEL[category] : null, text && text !== "-" ? text : null, r.dateLabel];
  },
  payload: (r) => payload(r),
  routes,
  logPayload: () => ({ category: ["food"] }),
  getQuery: "",
  failure: {
    text: "Element not found: AllergyIntolerance.category",
    expression: "AllergyIntolerance.category",
  },
  dependsOnLabel: "Encounter",
  seedNotes: [["allergy", 3, "kuning", "unparseable_resource — identifier objek (kiriman Nov)"]],
});
