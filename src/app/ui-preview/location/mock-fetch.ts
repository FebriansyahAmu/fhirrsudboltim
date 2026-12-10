// Fetch tiruan untuk pratinjau Location — HANYA dipakai /ui-preview/location
// (development). Tanpa DB, tanpa SIMGOS, tanpa Satu Sehat. Tiga jenis
// (ruangan · kamar · tempat tidur) berbentuk staging SIMGOS: status tinyint,
// mode kosong, partOf kosong bila induk belum terkirim, sebagian kamar tanpa
// kelas layanan; alat Periksa lokasi memakai angka nyata 2026-12-10.

import { createSyncMock, mockUuid, type MockRow } from "../_mock/sync-mock";
import {
  PHYSICAL_TYPE_SYSTEM,
  SERVICE_CLASS_SYSTEM,
  SERVICE_CLASS_URL,
} from "@/app/components/modules/location/location-options";
import { isLocationModule, normalizeLocationPayload } from "@/app/lib/ihs/location-payload";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pick = <T,>(arr: readonly T[], i: number) => arr[i % arr.length];

const ORG = "http://sys-ids.kemkes.go.id/location/100025669";
const ROOMS: readonly [string, string, "si" | "ro"][] = [
  ["10101", "INSTALASI GAWAT DARURAT", "si"],
  ["101020204", "PERAWATAN UMUM VIP", "ro"],
  ["1010201", "INSTALASI RAWAT INAP", "si"],
  ["101020203", "PERAWATAN INTERNA KELAS 3", "ro"],
  ["101030101", "POLI PENYAKIT DALAM", "ro"],
  ["101040101", "ICU", "ro"],
  ["1010301", "INSTALASI RAWAT JALAN", "si"],
  ["101020206", "PERAWATAN OBGYN KELAS 3", "ro"],
];
const KAMAR: readonly [string, string, string | null][] = [
  ["KAMAR VIP", "PERAWATAN UMUM VIP", "vip"],
  ["INTERNA PRIA", "PERAWATAN INTERNA KELAS 3", "3"],
  ["KAMAR NIFAS", "PERAWATAN OBGYN KELAS 3", "3"],
  ["ICU", "ICU", null],
  ["BEDAH WANITA", "PERAWATAN BEDAH KELAS 2", "2"],
  ["ANAK", "PERAWATAN ANAK KELAS 1", "1"],
];
const CLASS_DISPLAY: Record<string, string> = { "1": "Kelas 1", "2": "Kelas 2", "3": "Kelas 3", vip: "Kelas VIP" };
const BED_STATUS = [1, 3, 1, 0, 3, 1, 2, 3] as const;
const BED_LABEL: Record<number, string> = { 0: "Nonaktif", 1: "Kosong", 2: "Reservasi", 3: "Terisi" };

const classExt = (code: string | null) =>
  code
    ? [{ url: SERVICE_CLASS_URL, valueCodeableConcept: { coding: [{ code, system: SERVICE_CLASS_SYSTEM, display: CLASS_DISPLAY[code] }] } }]
    : null;
const physical = (code: string, display: string) => ({ coding: [{ code, system: PHYSICAL_TYPE_SYSTEM, display }] });
const org = (i: number) => ({ reference: `Organization/${mockUuid(900 + i)}` });

function kamarOf(r: MockRow) {
  const [k, ruang, cls] = pick(KAMAR, r.index);
  // Baris belum siap menahan kelas kosong seperti SIMGOS (kamar ICU).
  return { name: `${k}, ${ruang}`, ruang, cls: r.state === "sent" ? (cls ?? "3") : cls };
}

function payload(r: MockRow, module: string): Record<string, unknown> {
  const waiting = r.state === "waiting";
  if (module === "location") {
    const [code, name, pt] = pick(ROOMS, r.index);
    return {
      status: r.index % 5 === 4 ? 3 : 1,
      name,
      physicalType: physical(pt, pt === "ro" ? "Room" : "Site"),
      managingOrganization: org(r.index),
      partOf: { reference: `Location/${mockUuid(800 + Number(code.slice(0, 5)) % 50)}` },
    };
  }
  if (module === "location-room") {
    const k = kamarOf(r);
    return {
      identifier: [{ value: `${r.key}-${pick(ROOMS, r.index)[0]}`, system: ORG }],
      status: r.index % 6 === 5 ? 0 : 1,
      name: k.name,
      physicalType: physical("ro", "Room"),
      managingOrganization: org(r.index),
      partOf: { display: k.ruang, reference: waiting ? null : `Location/${mockUuid(700 + r.index)}` },
      ...(k.cls ? { extension: classExt(k.cls) } : {}),
    };
  }
  const k = kamarOf(r);
  return {
    identifier: [{ value: `${r.key}-${(r.index % 6) + 1}`, system: ORG }],
    status: pick(BED_STATUS, r.index),
    name: `BED ${(r.index % 4) + 1}, ${k.name}`,
    physicalType: physical("bd", "Bed"),
    managingOrganization: org(r.index),
    partOf: { display: k.name, reference: waiting ? null : `Location/${mockUuid(600 + r.index)}` },
    extension: classExt(k.cls ?? "3"),
  };
}

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (!/^\/api\/ihs\/location(-room|-bed)?\/reconcile$/.test(url.pathname) || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string };
  if (body.action !== "check") return json({ error: "Aksi tidak didukung untuk Location" }, 400);
  await delay(600);
  // Angka nyata SIMGOS per 2026-12-10 (lib/dal/location-check).
  return json({
    room: {
      total: 61, sent: 57, ready: 0, waitingParent: 0, inactive: 4, held: 0, noted: 0,
      keys: { inactive: ["105", "102020107", "104", "103"] },
      masterActive: 57, noRowWaitingOrg: 3, noRowOther: ["1"],
    },
    kamar: {
      total: 18, sent: 15, ready: 0, waitingParent: 2, inactive: 0, held: 1, noted: 0,
      keys: { held: ["18"], waitingParent: ["16", "17"] }, noClass: 3,
    },
    bed: {
      total: 144, sent: 17, ready: 41, waitingParent: 6, inactive: 80, held: 0, noted: 0,
      keys: {
        ready: ["144", "99", "108", "34", "26", "135", "134", "76", "124", "125", "122", "121"],
        inactive: ["15", "142", "143", "50", "77", "141"],
        waitingParent: ["126", "127", "128", "129", "42", "116"],
      },
      occupancy: { kosong: 31, reservasi: 0, terisi: 33 },
      changedSinceSent: 17,
    },
    sync: {
      eventEnabled: true,
      intervalMin: 2,
      integrationOn: true,
      kamar: { lastAt: "2026-11-18T00:49:50.000Z", enabled: true, pending: 2 },
      bed: { lastAt: "2026-12-09T17:45:39.000Z", enabled: true, pending: 3 },
    },
    failures: [
      { message: "Galat tanpa pesan OperationOutcome", rule: null, total: 18, lastAt: "2026-04-15T19:18:53.758Z" },
      { message: "storage_error", rule: null, total: 7, lastAt: "2026-04-15T19:05:19.644Z" },
      { message: "reference_not_found", rule: null, total: 2, lastAt: "2026-04-10T04:59:52.255Z" },
    ],
    lastSuccessAt: "2026-05-10T07:03:27.736Z",
  });
}

const COLUMNS = {
  location: [
    { label: "Nama", type: "text" },
    { label: "Tipe", type: "text" },
    { label: "Status", type: "text" },
    { label: "Diperbarui", type: "date" },
  ],
  "location-room": [
    { label: "Nama", type: "text" },
    { label: "Kelas", type: "text" },
    { label: "Status", type: "text" },
    { label: "Diperbarui", type: "date" },
  ],
  "location-bed": [
    { label: "Nama", type: "text" },
    { label: "Kelas", type: "text" },
    { label: "Hunian", type: "text" },
    { label: "Diperbarui", type: "date" },
  ],
} as const;

export const installLocationMock = createSyncMock({
  resourceType: "Location",
  keyLabel: (m) => (m === "location" ? "Kode Ruangan" : m === "location-room" ? "ID Kamar" : "ID Tempat tidur"),
  columns: (m) => [...COLUMNS[m as keyof typeof COLUMNS]],
  modules: {
    location: { prefix: "", count: 8, offset: 0 },
    "location-room": { prefix: "", count: 10, offset: 3 },
    "location-bed": { prefix: "", count: 16, offset: 6 },
  },
  keyOf: (_nopen, i, m) => (m === "location" ? pick(ROOMS, i)[0] + (i >= ROOMS.length ? String(i) : "") : String(i + 1)),
  cells: (r, m) => {
    const p = payload(r, m);
    if (m === "location") {
      const [, name, pt] = pick(ROOMS, r.index);
      return [name, pt === "ro" ? "Ruang" : "Area", p.status === 3 ? "Nonaktif" : "Aktif", r.dateLabel];
    }
    const ext = p.extension as { valueCodeableConcept: { coding: { display: string }[] } }[] | undefined;
    const cls = ext?.[0]?.valueCodeableConcept.coding[0].display ?? null;
    const status = Number(p.status);
    return [String(p.name), cls, m === "location-bed" ? BED_LABEL[status] : status === 0 ? "Nonaktif" : "Aktif", r.dateLabel];
  },
  // Seperti route /api/ihs/[module]/[key]: status → kode FHIR, mode, hunian tempat tidur.
  payload: (r, m) => {
    const p = payload(r, m);
    if (isLocationModule(m)) normalizeLocationPayload(m, p);
    return p;
  },
  payloadExtra: (_r, m) => ({ enriched: m === "location-bed" ? ["status", "mode", "operationalStatus"] : ["status", "mode"] }),
  routes,
  logPayload: () => ({ physicalType: { coding: [{ code: "bd" }] } }),
  getQuery: `identifier=${encodeURIComponent(`${ORG}|1-1`)}`,
  failure: {
    text: "Reference not found: Location.partOf",
    expression: "Location.partOf",
  },
  dependsOnLabel: (m) => (m === "location" ? null : m === "location-room" ? "Ruangan" : "Kamar"),
  seedNotes: [["location-bed", 7, "kuning", "reference_not_found — kamar induk belum terkirim saat dicoba"]],
});
