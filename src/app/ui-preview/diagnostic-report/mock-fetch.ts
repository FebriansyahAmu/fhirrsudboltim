// Fetch tiruan untuk pratinjau DiagnosticReport — HANYA dipakai
// /ui-preview/diagnostic-report (development). Tanpa DB, tanpa SIMGOS, tanpa
// Satu Sehat. Payload bentuk SIMGOS (status final, LOINC, performer [Org,
// dokter], sebagian tanpa performer) dan alat Periksa laporan.

import { createSyncMock, type MockRow } from "../_mock/sync-mock";
import {
  CATEGORY_SYSTEM,
  LAB_LEAD,
  LOINC_SYSTEM,
} from "@/app/components/modules/diagnostic-report/diagnostic-report-options";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const COUNT = 14;

/** [kategori, display kategori, LOINC, nama, jumlah hasil, kesimpulan] */
const EXAMS: readonly [string, string, string, string, number, string][] = [
  ["CH", "Chemistry", "2345-7", "Glucose [Mass/volume] in Serum or Plasma", 1, "GDS dalam batas normal"],
  ["HM", "Hematology", "58410-2", "CBC panel - Blood by Automated count", 11, "Leukositosis ringan"],
  ["CH", "Chemistry", "2093-3", "Cholesterol [Mass/volume] in Serum or Plasma", 1, ""],
  ["IMM", "Immunology", "9674-3", "Salmonella sp IgM Ab [Units/volume] in Serum", 8, "Widal positif"],
  ["CH", "Chemistry", "2160-0", "Creatinine [Mass/volume] in Serum or Plasma", 2, ""],
  ["IMM", "Immunology", "91064-6", "Dengue virus NS1 Ag [Presence] in Serum or Plasma by Immunoassay", 1, "NS1 negatif"],
];
const CAT_LABEL: Record<string, string> = { CH: "Kimia klinik", HM: "Hematologi", IMM: "Imunologi" };

const pick = <T,>(arr: readonly T[], i: number) => arr[i % arr.length];
/** Baris tanpa pelaksana (kunjungan lab tanpa catatan hasil). */
const noPerformer = (i: number) => i % 5 === 2;
const uuid = (seed: string, i: number) => `${seed}${String(i).padStart(2, "0")}-7c1e-4b2a-9d3e-00000000${String(i).padStart(4, "0")}`;

function payload(r: MockRow, params: URLSearchParams) {
  const i = r.index;
  const [cat, catDisplay, code, display, results, conclusion] = pick(EXAMS, i);
  const time = "2026-12-08T02:27:49+00:00";
  const missing = noPerformer(i);
  const performer = missing
    ? params.get("performerDefault") === "1"
      ? [{ reference: "Organization/100025669" }, { reference: `Practitioner/${LAB_LEAD.id}`, display: LAB_LEAD.display }]
      : undefined
    : [{ reference: "Organization/100025669" }, { reference: `Practitioner/${LAB_LEAD.id}`, display: LAB_LEAD.display }];
  return {
    identifier: [{ use: "official", value: `2612080${String(i).padStart(4, "0")}`, system: "http://sys-ids.kemkes.go.id/diagnostic/100025669/lab" }],
    basedOn: [{ reference: `ServiceRequest/${uuid("5a1b00", i)}` }],
    status: "final",
    category: [{ coding: [{ code: cat, system: CATEGORY_SYSTEM, display: catDisplay }] }],
    code: { coding: [{ code, system: LOINC_SYSTEM, display }] },
    subject: { display: r.patient, reference: `Patient/P0${String(2000000000 + i * 7919)}` },
    encounter: { display: `Kunjungan ${r.patient}`, reference: `Encounter/${uuid("3f2a00", i)}` },
    effectiveDateTime: time,
    issued: time,
    ...(performer ? { performer } : {}),
    specimen: [{ reference: `Specimen/${uuid("6c2d00", i)}` }],
    result: Array.from({ length: results }, (_, k) => ({ reference: `Observation/${uuid(`9e${String(k).padStart(2, "0")}00`, i)}` })),
    ...(conclusion ? { conclusion } : {}),
  };
}

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (url.pathname !== "/api/ihs/diagnostic-report/reconcile" || method !== "POST") return null;
  const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string };
  if (body.action !== "check") return json({ error: "Aksi tidak didukung untuk DiagnosticReport" }, 400);
  await delay(600);
  // Angka nyata SIMGOS per 2026-12-09.
  return json({
    total: 8733,
    sent: 7938,
    readyOk: 381,
    incomplete: 234,
    incompleteObs: 238,
    noPerformer: 180,
    noPerformerFixable: 21,
    noted: 75,
    notedYellow: 75,
    notedNoPerformer: 75,
    notedFixable: 13,
    held: 174,
    backlogOldest: "2507140003",
    backlogLatest: "2611280023",
    noConclusion: 1689,
    categories: [
      { code: "CH", total: 6323 },
      { code: "HM", total: 1833 },
      { code: "IMM", total: 577 },
    ],
    latestNopen: "2611280023",
    failures: [
      {
        message: "Reference is mandatory : DiagnosticReport.performer",
        rule: "10384",
        total: 79,
        lastAt: "2026-11-26T07:48:17.360Z",
      },
    ],
    lastSuccessAt: "2026-11-30T02:44:21.678Z",
  });
}

export const installDiagnosticReportMock = createSyncMock({
  resourceType: "DiagnosticReport",
  keyLabel: "No. Laporan",
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Pemeriksaan", type: "text" },
    { label: "Kategori", type: "text" },
    { label: "Pelaksana", type: "text" },
    { label: "Tanggal", type: "date" },
  ],
  modules: { "diagnostic-report": { prefix: "", count: COUNT, offset: 2 } },
  keyOf: (_nopen, i) => `2612080${String(i).padStart(4, "0")}`,
  cells: (r) => {
    const [cat, , , display] = pick(EXAMS, r.index);
    return [r.patient, display, CAT_LABEL[cat] ?? null, noPerformer(r.index) ? null : LAB_LEAD.display, r.dateLabel];
  },
  payload: (r, _mod, params) => payload(r, params),
  routes,
  logPayload: () => ({ status: "final" }),
  getQuery: "subject=P02000000000",
  failure: {
    text: "Reference is mandatory : DiagnosticReport.performer (RuleNumber: 10384)",
    expression: "DiagnosticReport.performer",
  },
  dependsOnLabel: "Encounter",
  seedNotes: [["diagnostic-report", 2, "kuning", "POST DiagnosticReport gagal (HTTP 400). Reference is mandatory : DiagnosticReport.performer"]],
});
