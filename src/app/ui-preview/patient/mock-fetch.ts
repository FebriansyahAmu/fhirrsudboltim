// Fetch tiruan untuk pratinjau Patient — HANYA dipakai /ui-preview/patient
// (development). Tanpa DB, tanpa SIMGOS, tanpa Satu Sehat. Data rekaan: NIK,
// nama, dan alamat bukan milik orang sungguhan. Payload bentuk Create by NIK
// SIMGOS (dirakit dari master); sebagian kode desa "ditolak" → dibuang bila
// sakelar skipVillage aktif. Angka alat Periksa pasien = SIMGOS 2026-12-09.

import { createSyncMock, type MockRow } from "../_mock/sync-mock";
import {
  ADMIN_CODE_URL,
  ID_SYSTEM,
  MARITAL_SYSTEM,
  PROFILE_URL,
} from "@/app/components/modules/patient/patient-options";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const COUNT = 16;
const normOf = (i: number) => String(118000 + i * 37);
const nikOf = (i: number) => `711000${String(1000000000 + i * 7919).slice(-10)}`;
/** Baris dengan kode desa "ditolak" Rule 10621. */
const rejectedVillage = (i: number) => i % 4 === 2;
const DISTRICTS = ["711001", "711002", "711003", "711004", "711005"];
const MARITAL: readonly [string, string][] = [
  ["M", "Married"],
  ["S", "Never Married"],
  ["W", "Widowed"],
];

function payload(r: MockRow, params: URLSearchParams) {
  const i = r.index;
  const district = DISTRICTS[i % DISTRICTS.length];
  const village = rejectedVillage(i) ? `${district}2019` : `${district}200${(i % 7) + 1}`;
  const dropVillage = rejectedVillage(i) && params.get("skipVillage") === "1";
  const [mc, md] = MARITAL[i % MARITAL.length];
  return {
    meta: { profile: [PROFILE_URL] },
    identifier: [{ use: "official", system: ID_SYSTEM.nik, value: nikOf(i) }],
    active: true,
    name: [{ use: "official", text: r.patient.toUpperCase() }],
    ...(i % 3 !== 1 ? { telecom: [{ use: "mobile", value: `0812${String(30000000 + i * 1234567).slice(-8)}`, system: "phone" }] } : {}),
    gender: i % 2 ? "male" : "female",
    birthDate: `${1960 + ((i * 7) % 55)}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`,
    deceasedBoolean: false,
    multipleBirthInteger: 0,
    address: [
      {
        use: "home",
        line: [`Desa Contoh ${i + 1}`],
        country: "ID",
        postalCode: "95783",
        extension: [
          {
            url: ADMIN_CODE_URL,
            extension: [
              { url: "province", valueCode: "71" },
              { url: "city", valueCode: "7110" },
              { url: "district", valueCode: district },
              ...(dropVillage ? [] : [{ url: "village", valueCode: village }]),
              { url: "rt", valueCode: "00" },
              { url: "rw", valueCode: "00" },
            ],
          },
        ],
      },
    ],
    maritalStatus: { coding: [{ code: mc, system: MARITAL_SYSTEM, display: md }] },
  };
}

const keysOf = (idx: number[]) => idx.map(normOf);

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (url.pathname !== "/api/ihs/patient/reconcile" || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string };
  if (body.action !== "check") return json({ error: "Aksi tidak didukung untuk Patient" }, 400);
  await delay(600);
  const group = (count: number, noted: number, idx: number[]) => ({ count, noted, keys: keysOf(idx) });
  // Angka nyata SIMGOS per 2026-12-09; kunci = baris tiruan.
  return json({
    total: 5685,
    sent: 5359,
    unsent: 326,
    groups: {
      "invalid-nik": group(1, 1, [15]),
      citizen: group(86, 86, [3, 9]),
      mismatch: group(66, 66, [4, 13]),
      exists: group(25, 25, [7]),
      village: group(104, 104, [2, 6, 10, 14]),
      ready: group(44, 31, [8, 11, 12]),
    },
    mismatch: { nama: 40, tanggal_lahir: 21, jenis_kelamin: 5 },
    neverTried: 30,
    staleNik: group(15, 15, [12]),
    resolveTargets: [7, 12].map((i) => ({ key: normOf(i), nik: nikOf(i) })),
    rejectedVillageCodes: 26,
    encounters: { unsent: 576, unsent2026: 179, patients2026: 96 },
    lastSuccessAt: "2026-12-08T04:31:55.301Z",
  });
}

export const installPatientMock = createSyncMock({
  resourceType: "Patient",
  keyLabel: "NORM",
  columns: [
    { label: "NIK", type: "code" },
    { label: "Nama", type: "json-name" },
    { label: "Diperbarui", type: "date" },
  ],
  modules: { patient: { prefix: "", count: COUNT, offset: 3 } },
  keyOf: (_nopen, i) => normOf(i),
  cells: (r) => [nikOf(r.index), r.patient.toUpperCase(), r.dateLabel],
  payload: (r, _mod, params) => payload(r, params),
  // Patient tidak punya prasyarat; baris belum terkirim dirakit dari master.
  rowExtra: () => ({ waitingRef: false, waitingFor: [] }),
  payloadExtra: (r) => (r.state === "sent" ? { enriched: undefined } : { enriched: ["master"], missing: [] }),
  routes,
  logPayload: (i) => ({ identifier: [{ system: ID_SYSTEM.nik, value: nikOf(i) }] }),
  getQuery: `identifier=${encodeURIComponent(`${ID_SYSTEM.nik}|${nikOf(1)}`)}`,
  failure: {
    text: "Code not found: '7110042019' in system: http://sys-ids.kemkes.go.id/administrative-area (RuleNumber: 10621)",
    expression: "Patient.address[0].extension[0].extension[3].value",
  },
  dependsOnLabel: null,
  seedNotes: [
    ["patient", 2, "merah", "POST Patient gagal (HTTP 400). Code not found: '7110042019' (RuleNumber: 10621)"],
    ["patient", 3, "merah", "Citizen Not Exists"],
  ],
});
