// Fetch tiruan untuk pratinjau Practitioner — HANYA dipakai
// /ui-preview/practitioner (development). Tanpa DB, tanpa SIMGOS, tanpa Satu
// Sehat. Data rekaan: NIK, nama, dan nomor nakes bukan milik orang sungguhan.
// Mode cari: GET by NIK → staf Administrasi "tidak ditemukan", nakes lain
// ditemukan. Angka alat Periksa = hitungan SIMGOS 2026-12-09.

import { createSyncMock, type MockRow } from "../_mock/sync-mock";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const NIK_SYSTEM = "https://fhir.kemkes.go.id/id/nik";
const COUNT = 16;
const nikOf = (i: number) => `710${String(9000000000000 + i * 104729).slice(-13)}`;
/** Baris belum ber-ID dengan NIK rusak (14 digit). */
const invalidAt = (i: number) => i % 5 === 3;

const STAFF: readonly { name: string; profesi: string; gender: "male" | "female" }[] = [
  { name: "dr. Andika Pratama, Sp.PD", profesi: "Dokter", gender: "male" },
  { name: "Ns. Rina Kusumawati, S.Kep", profesi: "Perawat", gender: "female" },
  { name: "Sari Utami, A.Md.Keb", profesi: "Bidan", gender: "female" },
  { name: "Budi Santoso", profesi: "Administrasi", gender: "male" },
  { name: "apt. Lina Marlina, S.Farm", profesi: "Farmasi", gender: "female" },
  { name: "dr. Teguh Raharjo", profesi: "Dokter", gender: "male" },
  { name: "Yoga Saputra, A.Md.AK", profesi: "Analis", gender: "male" },
  { name: "Ns. Fajar Hidayat, S.Kep", profesi: "Perawat", gender: "male" },
];
const staffOf = (i: number) => STAFF[i % STAFF.length];

const QUAL: Record<string, [string, string]> = {
  Dokter: ["STR-KKI", "Surat Tanda Registrasi Dokter"],
  Perawat: ["STR-KTKI", "Surat Tanda Registrasi Tenaga Kesehatan"],
  Bidan: ["STR-KTKI", "Surat Tanda Registrasi Tenaga Kesehatan"],
  Farmasi: ["STR-KTKI", "Surat Tanda Registrasi Tenaga Kesehatan"],
  Analis: ["STR-KTKI", "Surat Tanda Registrasi Tenaga Kesehatan"],
};

function practitioner(i: number, nik: string, id: string) {
  const s = staffOf(i);
  const [code, display] = QUAL[s.profesi] ?? QUAL.Perawat;
  return {
    meta: { lastUpdated: "2026-10-16T02:55:03Z", versionId: "MTcyOTA0NTcwMzAwMDAwMDAwMA" },
    identifier: [
      { use: "official", system: "https://fhir.kemkes.go.id/id/nakes-his-number", value: id },
      { use: "official", system: NIK_SYSTEM, value: nik },
    ],
    active: true,
    name: [{ use: "official", text: s.name }],
    gender: s.gender,
    birthDate: `${1970 + ((i * 7) % 25)}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`,
    qualification: [
      {
        code: { coding: [{ system: "http://terminology.kemkes.go.id/v1-0302", code, display }] },
        identifier: [{ system: `https://fhir.kemkes.go.id/id/${code.toLowerCase()}-number`, value: `KT${String(10000000 + i * 4243).slice(-8)}` }],
        period: { start: "2023-01-01", end: "2028-01-01" },
      },
    ],
  };
}

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  // Kirim manual GET (tanpa penanda baris): hasil pencarian rekaan.
  if (url.pathname.startsWith("/api/fhir/Practitioner") && method === "GET" && !url.searchParams.get("module")) {
    await delay(450);
    const id = url.pathname.split("/")[4];
    const p = practitioner(0, nikOf(0), id ?? "10009880728");
    if (id) return json({ resourceType: "Practitioner", id, ...p });
    return json({ resourceType: "Bundle", type: "searchset", total: 1, entry: [{ resource: { resourceType: "Practitioner", id: "10009880728", ...p } }] });
  }
  if (url.pathname !== "/api/ihs/practitioner/reconcile" || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string };
  if (body.action !== "check") return json({ error: "Aksi tidak didukung untuk Practitioner" }, 400);
  await delay(600);
  const keys = (idx: number[]) => idx.map((i) => (invalidAt(i) ? nikOf(i).slice(0, 14) : nikOf(i)));
  // Angka nyata SIMGOS per 2026-12-09; kunci = baris tiruan.
  return json({
    total: 230,
    resolved: 211,
    groups: {
      invalid: { count: 4, noted: 0, keys: keys([3, 8, 13]) },
      orphan: { count: 0, noted: 0, keys: [] },
      inactive: { count: 2, noted: 0, keys: keys([9]) },
      notFound: { count: 13, noted: 1, keys: keys([2, 4, 7, 12, 14]) },
    },
    notFoundByProfesi: [
      { label: "Administrasi", count: 7, nakes: false },
      { label: "Bidan", count: 2, nakes: true },
      { label: "Perawat", count: 2, nakes: true },
      { label: "Farmasi", count: 1, nakes: true },
      { label: "Tanpa profesi", count: 1, nakes: false },
    ],
    doctors: { active: 31, resolved: 31, noKtp: 0 },
    staff: { active: 223, noKtp: 1, withKtp: 222, resolved: 207, noRow: 0 },
    profesi: [
      { label: "Perawat", total: 97, resolved: 95 },
      { label: "Bidan", total: 38, resolved: 36 },
      { label: "Administrasi", total: 34, resolved: 25 },
      { label: "Dokter", total: 31, resolved: 31 },
      { label: "Farmasi", total: 9, resolved: 8 },
      { label: "Analis", total: 6, resolved: 6 },
      { label: "Perekam Medis", total: 5, resolved: 5 },
      { label: "Dietisen", total: 1, resolved: 1 },
      { label: "Tanpa profesi", total: 1, resolved: 0 },
    ],
    sync: { lastAt: "2026-10-15T18:26:51.000Z", enabled: true, pending: 1, eventEnabled: true, intervalMin: 2 },
    logs: { searched: 3, found: 3, notFound: 0, lastSearchAt: "2026-11-20T03:12:40.000Z" },
  });
}

export const installPractitionerMock = createSyncMock({
  resourceType: "Practitioner",
  keyLabel: "NIK",
  columns: [
    { label: "Nama", type: "json-name" },
    { label: "Profesi", type: "text" },
    { label: "No. Nakes", type: "code" },
    { label: "Jenis kelamin", type: "text" },
    { label: "Diperbarui", type: "date" },
  ],
  modules: { practitioner: { prefix: "", count: COUNT, offset: 1 } },
  keyOf: (_nopen, i) => nikOf(i),
  // Siap = NIK 16 digit belum ber-ID; NIK rusak = belum, tidak bisa dicari.
  prepareRows: (rows: MockRow[]) => {
    for (const r of rows) {
      if (r.state === "sent") {
        r.id = String(10009880000 + r.index * 37); // ID nakes berupa angka
        continue;
      }
      if (invalidAt(r.index)) {
        r.key = r.key.slice(0, 14);
        r.state = "pending";
      } else {
        r.state = "ready";
      }
    }
  },
  resolveFound: (r) => staffOf(r.index).profesi !== "Administrasi",
  cells: (r) => {
    const s = staffOf(r.index);
    return [
      s.name,
      s.profesi,
      r.state === "sent" ? (r.id ?? null) : null,
      r.state === "sent" ? (s.gender === "male" ? "Laki-laki" : "Perempuan") : null,
      r.dateLabel,
    ];
  },
  payload: (r) => practitioner(r.index, r.key, r.id ?? ""),
  rowExtra: (r) => ({ waitingRef: false, waitingFor: [], attempted: false, satuSehatId: r.id }),
  payloadExtra: () => ({ enriched: undefined }),
  routes,
  logPayload: () => ({}),
  getQuery: `identifier=${encodeURIComponent(`${NIK_SYSTEM}|${nikOf(1)}`)}`,
  failure: { text: "Practitioner tidak ditemukan", expression: "Practitioner.identifier" },
  dependsOnLabel: null,
  seedNotes: [
    [
      "practitioner",
      11,
      "kuning",
      "Cari Practitioner by NIK: tidak ditemukan (HTTP 200, 0 hasil). NIK belum terdaftar sebagai tenaga kesehatan di Satu Sehat (SISDMK) — wajar untuk staf non-nakes. Hapus catatan ini untuk mencari lagi.",
    ],
  ],
});
