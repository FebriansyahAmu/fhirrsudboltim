// Fetch tiruan untuk pratinjau Medication — HANYA dipakai /ui-preview/medication
// (development). Tanpa DB, tanpa SIMGOS, tanpa Satu Sehat. Mencakup sub-saringan
// Resep/Penyerahan, sel Kosong (obat tanpa KFA), payload bentuk SIMGOS
// (kekuatan "500 mg / 500 mg"), dan tiga alat (periksa, sesuaikan, bangun).

import { createSyncMock, type MockRow } from "../_mock/sync-mock";
import { FORM_SYSTEM, KFA_SYSTEM, TEMPLATES, TYPE_SYSTEM, TYPE_URL, UCUM, formByCode } from "@/app/components/modules/medication/medication-options";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const COUNT = 16;
const BARANG = [1063, 643, 212, 875, 1402, 318, 954, 77, 1210, 566, 431, 1188, 290, 703, 1325, 48];
const KEYS: string[] = [];
/** Ref obat = refId (21) + barang + group_racikan, seperti registry. */
const keyOf = (nopen: string, i: number) => (KEYS[i] = `${nopen}01${String(40001 + i * 13).padStart(9, "0")}_${BARANG[i]}_0`);

/** Obat belum dipetakan ke KFA (coding hanya display) — nama dari data SIMGOS. */
const NO_KFA: Record<number, string> = { 4: "Omeprazole (2023DAK)", 9: "Eyefresh 5 ml(2023DAU)", 13: "Vitamin B.Komplex(2023DAK)" };
const jenisOf = (i: number) => (i % 2 === 0 ? 1 : 2);
const templateOf = (i: number) => TEMPLATES[i % TEMPLATES.length];

function payload(r: MockRow) {
  const i = r.index;
  const base = {
    identifier: [
      { use: "official", value: `${BARANG[i]}-${KEYS[i]?.split("_")[0] ?? r.nopen}-0`, system: "https://sys-ids.kemkes.go.id/medication/100025669" },
    ],
    status: "active",
    extension: [{ url: TYPE_URL, valueCodeableConcept: { coding: [{ code: "NC", system: TYPE_SYSTEM, display: "Non-compound" }] } }],
  };
  if (NO_KFA[i]) return { ...base, code: { coding: [{ display: NO_KFA[i] }] } };
  const t = templateOf(i);
  return {
    ...base,
    code: { coding: [{ code: t.code, system: KFA_SYSTEM, display: t.display }] },
    form: { coding: [{ code: t.form, system: FORM_SYSTEM, display: formByCode(t.form)?.display ?? t.form }] },
    // Gaya SIMGOS: penyebut = pembilang (mis. 500 mg / 500 mg).
    ...(i === 10
      ? {}
      : {
          ingredient: t.ingredients.map((g) => ({
            isActive: true,
            strength: {
              numerator: { code: g.numUnit, value: g.num, system: UCUM },
              denominator: { code: g.numUnit, value: g.num, system: UCUM },
            },
            itemCodeableConcept: { coding: [{ code: g.code, system: KFA_SYSTEM, display: g.display }] },
          })),
        }),
  };
}

// ── Alat: periksa (baca saja) · sesuaikan uji 1 → sisanya · bangun per jendela ──
let requestPending = 2;
let dispenseAuth = 3;

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (url.pathname !== "/api/ihs/medication/reconcile" || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string; limit?: number; date?: string };
  if (body.action === "check") {
    await delay(600);
    const noKfa = Object.keys(NO_KFA).map((k) => KEYS[Number(k)]);
    return json({
      total: COUNT,
      sent: 6,
      unsentResep: 5,
      unsentPenyerahan: 5,
      ready: 6,
      noKfa,
      noKfaCount: noKfa.length,
      noKfaNames: Object.values(NO_KFA).map((name, k) => ({ name, count: 35 - k * 4 })),
      noIngredientCount: 1,
      waitingEncounter: 1,
      requestPending,
      dispenseAuthFillable: dispenseAuth,
    });
  }
  if (body.action === "build") {
    await delay(700);
    const seed = Number((body.date ?? "").slice(-2)) || 1;
    return json({
      date: body.date,
      resep: { created: seed % 4, waiting: seed % 3 === 0 ? 1 : 0, remaining: 0 },
      penyerahan: { created: (seed + 1) % 3, waiting: 0, remaining: 0 },
      partial: false,
    });
  }
  await delay(900);
  const made = body.limit === 1 ? Math.min(1, requestPending) : requestPending;
  requestPending -= made;
  const auth = dispenseAuth;
  dispenseAuth = 0;
  return json({ updated: made, refsUpdated: 0, dispenseAuthUpdated: auth, pilot: body.limit === 1, done: true });
}

export const installMedicationMock = createSyncMock({
  resourceType: "Medication",
  keyLabel: "Ref obat",
  columns: [
    { label: "Obat", type: "text" },
    { label: "Kode KFA", type: "code" },
    { label: "Bentuk", type: "text" },
    { label: "Jenis", type: "text" },
    { label: "No. Pendaftaran", type: "code" },
    { label: "Tgl. daftar", type: "yymmdd" },
  ],
  modules: { medication: { prefix: "", count: COUNT, offset: 2 } },
  keyOf: (nopen, i) => keyOf(nopen, i),
  jenisFilter: (r, _m, jenis) => (jenis === "resep" ? jenisOf(r.index) === 1 : jenis === "penyerahan" ? jenisOf(r.index) === 2 : true),
  dependsOnLabel: null,
  cells: (r) => {
    const t = templateOf(r.index);
    const noKfa = NO_KFA[r.index];
    return [
      noKfa ?? t.display,
      noKfa ? null : t.code,
      noKfa ? null : (formByCode(t.form)?.display ?? t.form),
      jenisOf(r.index) === 1 ? "Resep" : "Penyerahan",
      r.nopen,
      r.dateLabel,
    ];
  },
  payload: (r) => payload(r),
  routes,
  logPayload: (i) => ({ code: { coding: [{ system: KFA_SYSTEM, code: templateOf(i).code }] }, status: "active" }),
  getQuery: "",
  failure: {
    text: "Invalid coding system:  (RuleNumber: 10027)",
    expression: "Medication.code.coding[0].system",
  },
  seedNotes: [
    ["medication", 4, "merah", "400 · obat belum dipetakan ke KFA — minta farmasi memetakan di master barang"],
    ["medication", 7, "kuning", "Cek ulang bentuk sediaan sebelum kirim"],
  ],
});
