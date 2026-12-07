// Fetch tiruan untuk pratinjau Observation — HANYA dipakai /ui-preview/observation
// (development). Tanpa DB, tanpa SIMGOS, tanpa Satu Sehat. Tab Umum/TTV memakai
// key `<refId>_<jenis>` (jenis 1–5 TTV, 6 LAB) seperti tabel SIMGOS `observation`,
// beserta tiruan alat perbaikan (rebuild, reconcile, trigger, ttv-issued).

import { createSyncMock, mockUuid, type MockRow } from "../_mock/sync-mock";

const LOINC = "http://loinc.org";
const UCUM = "http://unitsofmeasure.org";
const CAT = "http://terminology.hl7.org/CodeSystem/observation-category";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Jenis baris Umum/TTV: 1 nadi, 2 napas, 3 sistolik, 4 diastolik, 5 suhu, 6 lab. */
const JENIS = [1, 2, 3, 4, 5, 6, 6];
const jenisOf = (r: MockRow) => r.key.split("_")[1] ?? "";

interface Kind {
  code: string;
  display: string;
  category: [string, string];
  value: (r: MockRow) => Record<string, unknown>;
  label: (r: MockRow) => string;
}

const qty = (value: number, unit: string, code: string) => ({ valueQuantity: { value, unit, system: UCUM, code } });

const TTV: Record<string, Kind> = {
  "1": { code: "8867-4", display: "Heart rate", category: ["vital-signs", "Vital Signs"], value: (r) => qty(72 + (r.index % 9) * 4, "beats/minute", "/min"), label: (r) => `${72 + (r.index % 9) * 4} /min` },
  "2": { code: "9279-1", display: "Respiratory rate", category: ["vital-signs", "Vital Signs"], value: (r) => qty(16 + (r.index % 4), "breaths/minute", "/min"), label: (r) => `${16 + (r.index % 4)} /min` },
  "3": { code: "8480-6", display: "Systolic blood pressure", category: ["vital-signs", "Vital Signs"], value: (r) => qty(110 + (r.index % 6) * 8, "mm[Hg]", "mm[Hg]"), label: (r) => `${110 + (r.index % 6) * 8} mm[Hg]` },
  "4": { code: "8462-4", display: "Diastolic blood pressure", category: ["vital-signs", "Vital Signs"], value: (r) => qty(70 + (r.index % 5) * 4, "mm[Hg]", "mm[Hg]"), label: (r) => `${70 + (r.index % 5) * 4} mm[Hg]` },
  "5": { code: "8310-5", display: "Body temperature", category: ["vital-signs", "Vital Signs"], value: (r) => qty(36.4 + (r.index % 5) * 0.3, "C", "Cel"), label: (r) => `${(36.4 + (r.index % 5) * 0.3).toFixed(1)} Cel` },
};

/** LAB: sebagian masih kode stub 11477-7 (belum diperbaiki). */
const labFixed = (r: MockRow) => r.state === "sent" ? Boolean(r.extra.put) || r.index % 4 === 0 : r.index % 3 !== 0;
const LAB: Kind = {
  code: "718-7",
  display: "Hemoglobin [Mass/volume] in Blood",
  category: ["laboratory", "Laboratory"],
  value: (r) => qty(11.8 + (r.index % 6) * 0.4, "g/dL", "g/dL"),
  label: (r) => `${(11.8 + (r.index % 6) * 0.4).toFixed(1)} g/dL`,
};

const OTHER: Record<string, Kind> = {
  "observation-anamnesis": { code: "10164-2", display: "History of Present illness Narrative", category: ["survey", "Survey"], value: () => ({ valueString: "Riwayat merokok 10 tahun, berhenti 2024." }), label: () => "Riwayat merokok…" },
  "observation-faktor-risiko": { code: "72166-2", display: "Tobacco smoking status", category: ["social-history", "Social History"], value: () => ({ valueCodeableConcept: { coding: [{ system: "http://snomed.info/sct", code: "8517006", display: "Ex-smoker" }] } }), label: () => "Ex-smoker" },
  "observation-nutrisi": { code: "75305-3", display: "Nutrition status", category: ["exam", "Exam"], value: () => ({ valueString: "Gizi baik" }), label: () => "Gizi baik" },
  "observation-ekg": { code: "11524-6", display: "EKG study", category: ["procedure", "Procedure"], value: () => ({ valueString: "Sinus ritme, HR 78" }), label: () => "Sinus ritme" },
  "observation-epfra": { code: "LP-EPFRA", display: "EPFRA fall risk", category: ["survey", "Survey"], value: (r) => ({ valueInteger: 4 + (r.index % 5) }), label: (r) => String(4 + (r.index % 5)) },
  "observation-grace": { code: "LP-GRACE", display: "GRACE risk score", category: ["survey", "Survey"], value: (r) => qty(96 + r.index * 3, "{score}", "{score}"), label: (r) => String(96 + r.index * 3) },
  "observation-nyeri": { code: "72514-3", display: "Pain severity - 0-10 verbal numeric rating", category: ["survey", "Survey"], value: (r) => ({ valueInteger: r.index % 8 }), label: (r) => `${r.index % 8}/10` },
  "observation-humpty-dumpty": { code: "LP-HD", display: "Humpty Dumpty fall risk", category: ["survey", "Survey"], value: (r) => ({ valueInteger: 7 + (r.index % 9) }), label: (r) => String(7 + (r.index % 9)) },
  "observation-morse": { code: "59460-6", display: "Fall risk total [Morse Fall Scale]", category: ["survey", "Survey"], value: (r) => ({ valueInteger: 15 + (r.index % 6) * 10 }), label: (r) => String(15 + (r.index % 6) * 10) },
};

function kindOf(r: MockRow, mod: string): { kind: Kind; stub: boolean } {
  if (mod !== "observation") return { kind: OTHER[mod], stub: false };
  const j = jenisOf(r);
  if (j === "6") return { kind: LAB, stub: !labFixed(r) };
  return { kind: TTV[j], stub: false };
}

const iso = (r: MockRow, minutes = 0) => {
  const d = new Date(Date.now() - r.index * 8 * 3600_000 + minutes * 60_000);
  return d.toISOString().replace(/\.\d{3}Z$/, "+00:00");
};

// Kemajuan alat tiruan (per pemasangan).
let reconCalls = 0;
let ttvCalls = 0;

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  const p = url.pathname;
  if (method !== "POST") return null;

  const rebuild = p.match(/^\/api\/ihs\/observation\/([^/]+)\/rebuild$/);
  if (rebuild) {
    await delay(800);
    const key = decodeURIComponent(rebuild[1]);
    if (Number(key.slice(-3, -2)) % 3 === 0) return json({ error: "Parameter belum dipetakan ke LOINC" }, 422);
    return json({ ok: true, codeDisplay: "Hemoglobin [Mass/volume] in Blood", valueDisplay: "13,2 g/dL" });
  }

  if (p === "/api/ihs/observation/reconcile") {
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      action?: string;
      limit?: number;
      cursor?: number;
    };
    await delay(700);
    if (body.action === "trigger") return json({ updated: body.limit ? 1 : 37 });
    if (body.action === "ttv-issued") {
      if (body.limit === 5) return json({ updated: 5 });
      ttvCalls++;
      // 2.000 + 2.000 + 734 → selesai (n < limit).
      return json({ updated: ttvCalls % 3 === 0 ? 734 : 2000 });
    }
    // Sesuaikan SIMGOS: 4 batch per cursor; satu kali kena batas laju.
    reconCalls++;
    if (reconCalls === 2) return json({ error: "Too many requests" }, 429, { "Retry-After": "3" });
    const cursor = Number(body.cursor ?? 0);
    const next = cursor + 1000;
    return json({ scanned: 1000, updated: 180 + (next / 1000) * 37, nextCursor: next, done: next >= 4000 });
  }
  return null;
}

export const installObservationMock = createSyncMock({
  resourceType: "Observation",
  keyLabel: "No. Observasi",
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Observasi", type: "text" },
    { label: "Nilai", type: "text" },
    { label: "Status", type: "code" },
    { label: "No. Pendaftaran", type: "code" },
    { label: "Tanggal", type: "date" },
  ],
  modules: {
    observation: { prefix: "", count: 46, offset: 0 },
    "observation-anamnesis": { prefix: "", count: 18, offset: 2 },
    "observation-faktor-risiko": { prefix: "", count: 12, offset: 4 },
    "observation-nutrisi": { prefix: "", count: 9, offset: 1 },
    "observation-ekg": { prefix: "", count: 7, offset: 3 },
    "observation-epfra": { prefix: "", count: 11, offset: 5 },
    "observation-grace": { prefix: "", count: 5, offset: 6 },
    "observation-nyeri": { prefix: "", count: 14, offset: 7 },
    "observation-humpty-dumpty": { prefix: "", count: 6, offset: 8 },
    "observation-morse": { prefix: "", count: 13, offset: 9 },
  },
  keyOf: (nopen, i, mod) => (mod === "observation" ? `${nopen}_${JENIS[i % JENIS.length]}` : nopen),
  jenisFilter: (r, mod, jenis) => mod !== "observation" || (jenis === "lab" ? jenisOf(r) === "6" : jenisOf(r) !== "6"),
  rowExtra: (r, mod) =>
    mod === "observation" && jenisOf(r) === "6" && r.state === "sent" ? { reputDone: labFixed(r) } : undefined,
  cells: (r, mod) => {
    const { kind, stub } = kindOf(r, mod);
    return [
      r.patient,
      stub ? "Microscopic observation [Identifier] in Unspecified specimen" : kind.display,
      kind.label(r),
      "final",
      r.nopen,
      r.dateLabel,
    ];
  },
  payload: (r, mod, params) => {
    const { kind, stub } = kindOf(r, mod);
    const lab = kind === LAB;
    const performer = lab
      ? params.get("performerDefault") === "1" && r.index > 4
        ? [
            { reference: "Organization/10000004" },
            { reference: "Practitioner/10009880728", display: "dr. Iswanto Korompot, Sp.PK" },
            { reference: "Practitioner/10018452061", display: "Analis Laboratorium" },
          ]
        : r.index > 4
          ? undefined
          : [{ reference: "Practitioner/10018452061" }]
      : [{ reference: "Practitioner/10009880728" }];
    return {
      status: "final",
      category: [{ coding: [{ system: CAT, code: kind.category[0], display: kind.category[1] }] }],
      code: {
        coding: [
          stub
            ? { system: LOINC, code: "11477-7", display: "Microscopic observation [Identifier] in Unspecified specimen" }
            : { system: LOINC, code: kind.code, display: kind.display },
        ],
      },
      subject: { reference: "Patient/P02478375538", display: r.patient },
      ...(performer ? { performer } : {}),
      encounter: { reference: `Encounter/${mockUuid(Number(r.nopen.slice(-4)))}` },
      effectiveDateTime: iso(r),
      issued: iso(r, lab ? 95 : 0),
      ...kind.value(r),
    };
  },
  payloadExtra: (r, mod) => {
    const { kind } = kindOf(r, mod);
    // LAB terkirim dengan kode yang kini bisa dikoreksi → re-PUT memprosesnya.
    if (kind === LAB && r.state === "sent") return { enriched: ["code"] };
    return undefined;
  },
  routes,
  logPayload: (i) => ({ status: "final", code: { coding: [{ code: i % 2 ? "8867-4" : "718-7" }] } }),
  getQuery: "subject=Patient/P02478375538",
  failure: {
    text: "Rule 10296: Observation.issued wajib diisi",
    expression: "Observation.issued",
  },
  seedNotes: [
    ["observation", 1, "kuning", "400 · Rule 10296: issued kosong"],
    ["observation", 8, "merah", "Hasil lab ganda — jangan kirim"],
    ["observation-nyeri", 2, "biru", "Skala nyeri dikoreksi perawat"],
  ],
});
