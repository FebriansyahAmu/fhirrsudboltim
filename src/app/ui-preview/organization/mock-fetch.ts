// Fetch tiruan untuk pratinjau Organization — HANYA dipakai /ui-preview/organization
// (development). Tanpa DB, tanpa SIMGOS, tanpa Satu Sehat. Unit berbentuk staging
// SIMGOS: active tinyint, identifier kosong (dilengkapi seperti route), partOf &
// type kosong bila induk belum terkirim; alat Periksa organisasi memakai angka
// nyata 2026-12-10.

import { createSyncMock, mockUuid, type MockRow } from "../_mock/sync-mock";
import { ORG_TYPE_SYSTEM, levelOfCode } from "@/app/components/modules/organization/organization-options";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pick = <T,>(arr: readonly T[], i: number) => arr[i % arr.length];

const SYSTEM = "http://sys-ids.kemkes.go.id/organization/100025669";
// [kode, nama, nama induk, aktif di master]
const UNITS: readonly [string, string, string, boolean][] = [
  ["10105", "OPERASI", "KASIE YANMED", true],
  ["1010501", "KAMAR OPERASI", "OPERASI", true],
  ["101050101", "RUANG OK", "KAMAR OPERASI", true],
  ["10102", "INSTALASI RAWAT INAP", "KASIE YANMED", true],
  ["101020204", "PERAWATAN UMUM VIP", "PERAWATAN UMUM", true],
  ["101030114", "KLINIK TB", "INSTALASI RAWAT JALAN", false],
  ["10205", "RUANGAN LAUNDRY", "KASIE PENUNJANG MEDIS", true],
  ["102020109", "DEPO FARMASI", "FARMASI SENTRAL", true],
  ["101", "KASIE YANMED", "Direktur", true],
  ["1020201", "FARMASI SENTRAL", "INSTALASI FARMASI", true],
];

function payload(r: MockRow): Record<string, unknown> {
  const [code, name, , active] = pick(UNITS, r.index);
  const waiting = r.state === "waiting";
  // Unit terkirim dengan master kini nonaktif: staging masih 1 → route menimpa jadi false.
  return {
    resourceType: "Organization",
    ...(r.id ? { id: r.id } : {}),
    active,
    ...(waiting ? {} : { type: [{ coding: [{ code: "dept", system: ORG_TYPE_SYSTEM, display: "Hospital Department" }] }] }),
    name,
    ...(waiting ? {} : { partOf: { reference: `Organization/${mockUuid(500 + r.index)}` } }),
    identifier: [{ use: "official", system: SYSTEM, value: code }],
  };
}

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (url.pathname !== "/api/ihs/organization/reconcile" || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string };
  if (body.action !== "check") return json({ error: "Aksi tidak didukung untuk Organization" }, 400);
  await delay(600);
  // Angka nyata SIMGOS per 2026-12-10 (lib/dal/organization-check).
  return json({
    levels: [
      { digits: 1, total: 1, sent: 1, masterActive: 1, sentActive: 1 },
      { digits: 3, total: 5, sent: 5, masterActive: 2, sentActive: 2 },
      { digits: 5, total: 10, sent: 9, masterActive: 10, sentActive: 9 },
      { digits: 7, total: 11, sent: 10, masterActive: 10, sentActive: 9 },
      { digits: 9, total: 38, sent: 35, masterActive: 34, sentActive: 32 },
    ],
    total: 65,
    sent: 60,
    unsent: { ready: 1, waitingParent: 2, held: 1, inactive: 1, noted: 0 },
    keys: { ready: ["10105"], waitingParent: ["1010501", "101050101"], held: ["102020109"], inactive: ["102020107"] },
    drift: { count: 3, keys: ["102020106", "102020104", "101030114"], toInactive: 3 },
    noLocation: { count: 0, keys: [] },
    masterNoRow: { count: 0, keys: [] },
    sync: { eventEnabled: true, intervalMin: 2, integrationOn: true, lastAt: "2026-02-01T20:20:05.000Z", enabled: true, pending: 3 },
    failures: [{ message: "Galat tanpa pesan OperationOutcome", rule: null, total: 1, lastAt: "2026-04-22T02:38:09.433Z" }],
    lastSuccessAt: "2026-04-22T02:38:13.026Z",
  });
}

export const installOrganizationMock = createSyncMock({
  resourceType: "Organization",
  keyLabel: "Kode Unit",
  columns: [
    { label: "Nama", type: "text" },
    { label: "Jenjang", type: "text" },
    { label: "Induk", type: "text" },
    { label: "Status", type: "text" },
    { label: "Diperbarui", type: "date" },
  ],
  modules: { organization: { prefix: "", count: 10, offset: 0 } },
  keyOf: (_nopen, i) => pick(UNITS, i)[0] + (i >= UNITS.length ? String(i) : ""),
  cells: (r) => {
    const [code, name, parent, active] = pick(UNITS, r.index);
    const live = active ? "Aktif" : "Nonaktif";
    // Seperti enrichOrganizationRows: unit terkirim yang status master-nya berubah → "beda".
    return [name, levelOfCode(code)?.label ?? null, parent, r.state === "sent" && !active ? `${live} · beda` : live, r.dateLabel];
  },
  payload: (r) => payload(r),
  payloadExtra: (r) => ({ enriched: pick(UNITS, r.index)[3] ? ["identifier"] : ["active", "identifier"] }),
  routes,
  logPayload: () => ({ type: [{ coding: [{ code: "dept" }] }] }),
  getQuery: `identifier=${encodeURIComponent(`${SYSTEM}|10105`)}`,
  failure: {
    text: "Reference not found: Organization.partOf",
    expression: "Organization.partOf",
  },
  dependsOnLabel: "Induk",
  seedNotes: [["organization", 7, "kuning", "reference_not_found — unit induk belum terkirim saat dicoba"]],
});
