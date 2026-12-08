// Fetch tiruan untuk pratinjau Specimen — HANYA dipakai /ui-preview/specimen
// (development). Tanpa DB, tanpa SIMGOS, tanpa Satu Sehat. Mencakup baris
// menunggu ServiceRequest, payload bentuk SIMGOS, dan dua alat spesimen.

import { createSyncMock, mockUuid, type MockRow } from "../_mock/sync-mock";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ORG = "10000004";

/** Waktu diterima seperti SIMGOS: UTC "+00:00". */
const receivedAt = (r: MockRow) => {
  const d = new Date(Date.now() - (r.index / 3) * 86_400_000 - (r.index % 5) * 3600_000 - 2 * 3600_000);
  return `${d.toISOString().slice(0, 19)}+00:00`;
};

const srRef = (r: MockRow) => (r.state === "waiting" ? null : `ServiceRequest/${mockUuid(300 + r.index)}`);

function payload(r: MockRow) {
  const ref = srRef(r);
  return {
    identifier: [
      {
        system: `http://sys-ids.kemkes.go.id/specimen/${ORG}`,
        value: r.key,
        assigner: { reference: `Organization/${ORG}` },
      },
    ],
    status: "available",
    type: { coding: [{ system: "http://snomed.info/sct", code: "119297000", display: "Blood specimen" }] },
    subject: { reference: "Patient/P02478375538", display: r.patient },
    ...(ref ? { request: [{ reference: ref }] } : {}),
    receivedTime: receivedAt(r),
  };
}

// ── Alat: tautkan → N lalu 0; bangun Observation uji 1 → sisanya → 0 ───────
let linkLeft = 4;
let observeLeft = 9;

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (url.pathname !== "/api/ihs/specimen/reconcile" || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string; limit?: number };
  await delay(900);
  if (body.action === "trigger") {
    if (body.limit === 1) {
      const n = observeLeft > 0 ? 1 : 0;
      observeLeft -= n;
      return json({ updated: n, pilot: true, done: true });
    }
    const n = observeLeft;
    observeLeft = 0;
    return json({ updated: n, pilot: false, done: true });
  }
  const n = linkLeft;
  linkLeft = 0;
  return json({ updated: n, done: true });
}

export const installSpecimenMock = createSyncMock({
  resourceType: "Specimen",
  keyLabel: "No. Spesimen",
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Jenis", type: "text" },
    { label: "ServiceRequest", type: "code" },
    { label: "No. Pendaftaran", type: "code" },
    { label: "Diterima", type: "date" },
  ],
  modules: { specimen: { prefix: "", count: 42, offset: 1 } },
  keyOf: (nopen, i) => `5${nopen.slice(0, 6)}${String(1000 + i)}`,
  cells: (r) => [r.patient, "Blood specimen", srRef(r), r.nopen, r.dateLabel],
  payload: (r) => payload(r),
  routes,
  dependsOnLabel: "ServiceRequest",
  logPayload: () => ({ status: "available", type: { coding: [{ code: "119297000", display: "Blood specimen" }] } }),
  getQuery: "subject=Patient/P02478375538",
  failure: {
    text: "reference target(s) not found: ServiceRequest/3f2a012c-7c1e-4b2a-9d3f-001000a1b2c3",
    expression: "Specimen.request[0]",
  },
  seedNotes: [
    ["specimen", 6, "kuning", "400 · ServiceRequest belum ada di Satu Sehat — kirim ulang SR dulu"],
    ["specimen", 12, "biru", "Duplikat dari kiriman lama, abaikan"],
  ],
});
