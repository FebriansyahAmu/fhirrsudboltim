// Fetch tiruan untuk pratinjau EpisodeOfCare — HANYA dipakai /ui-preview/episode-of-care
// (development). Tanpa DB, tanpa SIMGOS, tanpa Satu Sehat. Mencakup baris
// menunggu Patient, duplikat aktif, payload bentuk SIMGOS, dan dua alat episode.

import { createSyncMock, type MockRow } from "../_mock/sync-mock";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ORG = "10000004";
const COUNT = 16;
/** refId (= ID diagnosa SIMGOS) dari indeks baris. */
const keyAt = (i: number) => String(24200 - i * 61);

/** Waktu seperti SIMGOS: UTC "+00:00". */
const utc = (ms: number) => `${new Date(ms).toISOString().slice(0, 19)}+00:00`;

function payload(r: MockRow) {
  const start = Date.now() - (r.index / 3) * 86_400_000 - 5 * 3600_000;
  const active = start + (30 + (r.index % 5) * 47) * 60_000;
  return {
    identifier: [{ system: `http://sys-ids.kemkes.go.id/episode-of-care/${ORG}`, value: `EOC${r.nopen}${r.index % 10}0`.slice(0, 13) }],
    status: "active",
    statusHistory: [
      { status: "waitlist", period: { start: utc(start), end: utc(active) } },
      { status: "active", period: { start: utc(active) } },
    ],
    type: [
      {
        coding: [
          {
            system: "http://terminology.kemkes.go.id/CodeSystem/episodeofcare-type",
            code: "cancer",
            display: "Cancer Management Care",
          },
        ],
      },
    ],
    ...(r.state === "waiting" ? {} : { patient: { reference: "Patient/P02478375538", display: r.patient } }),
    managingOrganization: { reference: `Organization/${ORG}` },
    period: { start: utc(start) },
  };
}

// ── Alat: periksa (baca saja) + bangun uji 1 → sisanya → 0 ───────────────
let backlog = 3;

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (url.pathname !== "/api/ihs/episode-of-care/reconcile" || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string; limit?: number };
  await delay(body.action === "check" ? 500 : 900);
  if (body.action === "check") {
    return json({
      backlog,
      noPatient: [keyAt(3), keyAt(13)].map(Number),
      duplicates: [Number(keyAt(5))],
      encounterPending: 2,
      total: COUNT,
      sent: 6,
    });
  }
  const n = body.limit === 1 ? Math.min(1, backlog) : backlog;
  backlog -= n;
  return json({ updated: n, eligible: n, pilot: body.limit === 1, done: true });
}

export const installEpisodeOfCareMock = createSyncMock({
  resourceType: "EpisodeOfCare",
  keyLabel: "Ref EOC",
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Jenis", type: "text" },
    { label: "No. Pendaftaran", type: "code" },
    { label: "Mulai", type: "date" },
  ],
  modules: { "episode-of-care": { prefix: "", count: COUNT, offset: 1 } },
  keyOf: (_nopen, i) => keyAt(i),
  cells: (r) => [r.state === "waiting" ? null : r.patient, "Cancer Management Care", r.nopen, r.dateLabel],
  payload: (r) => payload(r),
  routes,
  dependsOnLabel: "Patient",
  logPayload: () => ({ status: "active", type: [{ coding: [{ code: "cancer", display: "Cancer Management Care" }] }] }),
  getQuery: "patient=P02478375538",
  failure: {
    text: "found duplicated EpisodeOfCare Type with status active.",
    expression: "EpisodeOfCare.type[0]",
  },
  seedNotes: [
    ["episode-of-care", 5, "merah", "400 · pasien sudah punya episode kanker aktif — jangan dikirim ulang"],
    ["episode-of-care", 3, "kuning", "Encounter kunjungan belum punya pasien, tunggu"],
  ],
});
