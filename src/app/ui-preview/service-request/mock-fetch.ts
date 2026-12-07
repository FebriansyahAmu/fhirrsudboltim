// Fetch tiruan untuk pratinjau ServiceRequest — HANYA dipakai /ui-preview/service-request
// (development). Tanpa DB, tanpa SIMGOS, tanpa Satu Sehat. Mencakup 4 jenis
// (EKG sengaja kosong), baris tanpa petugas / dokter pengirim (chip "Kosong"),
// sakelar performer default, dan alat "Bangun Specimen & ImagingStudy".

import { createSyncMock, mockUuid, type MockRow } from "../_mock/sync-mock";
import { LAB_TEMPLATES } from "@/app/components/modules/service-request/service-request-options";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ORG = "10000004";
const ANALYSTS = ["Rina Mokoagow, A.Md.AK", "Fikri Damopolii, A.Md.AK", "Grace Lumi, A.Md.AK"];
const DOCTORS = ["dr. Iswanto Korompot, Sp.PK", "dr. Meiske Pangemanan, Sp.PD", "dr. Andi Mokoginta, Sp.A", "dr. Yulin Gobel"];
const PLANS = ["Perawatan lanjutan", "Observasi 24 jam", "Rencana operasi elektif"];
const POLI = ["Poli Penyakit Dalam", "Poli Anak", "Poli Bedah", "Poli Saraf"];

// Baris belum terkirim tanpa pelaksana / peminta → chip "Kosong" di tabel.
const missingPerformer = (r: MockRow) => r.state !== "sent" && (r.index % 4 === 2 || r.index % 7 === 3);
const missingRequester = (r: MockRow) => r.state !== "sent" && r.index % 3 === 1;

const wita = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  const w = new Date(d.getTime() + 8 * 3600_000);
  return `${w.getUTCFullYear()}-${p(w.getUTCMonth() + 1)}-${p(w.getUTCDate())}T${p(w.getUTCHours())}:${p(w.getUTCMinutes())}:00+08:00`;
};
const orderAt = (r: MockRow) => new Date(Date.now() - (r.index / 3) * 86_400_000 - (r.index % 5) * 3600_000 - 3 * 3600_000);

const identifier = (r: MockRow) => [
  { system: `http://sys-ids.kemkes.go.id/servicerequest/${ORG}`, value: r.key, use: "official" },
];
const subject = (r: MockRow) =>
  r.state === "waiting" ? { display: r.patient } : { reference: "Patient/P02478375538", display: r.patient };
const encounter = (r: MockRow) => (r.state === "waiting" ? {} : { encounter: { reference: `Encounter/${mockUuid(60 + r.index)}` } });

function labPayload(r: MockRow, params: URLSearchParams) {
  const t = LAB_TEMPLATES[r.index % LAB_TEMPLATES.length];
  const start = orderAt(r);
  // Sakelar "Performer default" (2026+) mengisi pelaksana yang kosong.
  const fill = params.get("performerDefault") === "1";
  const performer = missingPerformer(r)
    ? fill
      ? [
          { reference: "Practitioner/10009880728", display: DOCTORS[0] },
          { reference: `Practitioner/1000${7700 + r.index}`, display: ANALYSTS[r.index % ANALYSTS.length] },
        ]
      : []
    : [{ reference: `Practitioner/1000${7700 + r.index}`, display: ANALYSTS[r.index % ANALYSTS.length] }];
  return {
    identifier: identifier(r),
    status: "active",
    intent: "original-order",
    priority: "routine",
    category: [{ coding: [{ system: "http://snomed.info/sct", code: "108252007", display: "Laboratory procedure" }] }],
    code: { coding: [{ system: "http://loinc.org", code: t.code, display: t.display }], text: t.text },
    subject: subject(r),
    ...encounter(r),
    occurrenceDateTime: wita(new Date(start.getTime() + 20 * 60_000)),
    authoredOn: wita(start),
    requester: { reference: "Practitioner/10009880731", display: DOCTORS[1 + (r.index % 3)] },
    ...(performer.length ? { performer } : {}),
    reasonCode: [{ text: r.index % 2 ? "Demam 3 hari" : "Kontrol gula darah" }],
  };
}

function kontrolPayload(r: MockRow) {
  const start = orderAt(r);
  return {
    identifier: identifier(r),
    status: "active",
    intent: "original-order",
    priority: "routine",
    category: [{ coding: [{ system: "http://snomed.info/sct", code: "3457005", display: "Patient referral" }] }],
    code: { coding: [{ system: "http://snomed.info/sct", code: "185389009", display: "Follow-up visit" }] },
    subject: subject(r),
    ...encounter(r),
    occurrenceDateTime: wita(new Date(start.getTime() + 7 * 86_400_000)),
    authoredOn: wita(start),
    requester: { reference: "Practitioner/10009880731", display: DOCTORS[1 + (r.index % 3)] },
    ...(missingPerformer(r) ? {} : { performer: [{ reference: "Practitioner/10009880731", display: DOCTORS[1 + (r.index % 3)] }] }),
    locationReference: [{ reference: `Location/${mockUuid(40 + (r.index % 4))}`, display: POLI[r.index % POLI.length] }],
    ...(r.index % 2 ? { patientInstruction: "Bawa hasil lab dan obat yang sedang diminum" } : {}),
  };
}

function ranapPayload(r: MockRow) {
  const start = orderAt(r);
  return {
    status: "active",
    intent: "order",
    category: [
      { coding: [{ system: "http://terminology.kemkes.go.id", code: "inpatient-admission", display: "Admisi Rawat Inap" }] },
    ],
    code: {
      coding: [{ system: "http://terminology.kemkes.go.id", code: "spri", display: "Surat Perintah Rawat Inap" }],
      text: "Surat Perintah Rawat Inap",
    },
    orderDetail: [{ text: PLANS[r.index % PLANS.length] }],
    subject: subject(r),
    ...encounter(r),
    occurrencePeriod: { start: wita(new Date(start.getTime() + 2 * 3600_000)) },
    authoredOn: wita(start),
    ...(missingRequester(r) ? {} : { requester: { reference: "Practitioner/10009880731", display: DOCTORS[1 + (r.index % 3)] } }),
    performer: [{ reference: `Organization/${ORG}`, display: "RSUD Bolaang Mongondow Timur" }],
    reasonCode: [
      { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "A01.0", display: "Typhoid fever" }] },
    ],
    note: [{ text: "Pasien dari IGD, kondisi stabil" }],
  };
}

// ── Alat "Bangun Specimen & ImagingStudy": uji 1 → sisanya → kosong ─────────
let flipLeft = 21;
let insertLeft = 16;

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  if (url.pathname === "/api/ihs/servicerequest-lab/reconcile" && method === "POST") {
    const body = JSON.parse(String(init?.body ?? "{}")) as { limit?: number };
    await delay(900);
    if (body.limit === 1) {
      const flip = flipLeft > 0 ? 1 : 0;
      flipLeft -= flip;
      return json({ updated: flip, sendFlipped: flip, specimensInserted: 0, pilot: true, done: true });
    }
    const res = { updated: flipLeft + insertLeft, sendFlipped: flipLeft, specimensInserted: insertLeft, pilot: false, done: true };
    flipLeft = 0;
    insertLeft = 0;
    return json(res);
  }
  return null;
}

const COLUMNS: Record<string, { label: string; type: string }[]> = {
  "servicerequest-lab": [
    { label: "Pasien", type: "text" },
    { label: "Layanan", type: "text" },
    { label: "Petugas", type: "text" },
    { label: "No. Pendaftaran", type: "code" },
    { label: "Waktu", type: "date" },
  ],
  "servicerequest-jadwal": [
    { label: "Pasien", type: "text" },
    { label: "Layanan", type: "text" },
    { label: "Dokter", type: "text" },
    { label: "No. Pendaftaran", type: "code" },
    { label: "Waktu", type: "date" },
  ],
  "servicerequest-ekg": [
    { label: "Pasien", type: "text" },
    { label: "Layanan", type: "text" },
    { label: "Petugas", type: "text" },
    { label: "No. Pendaftaran", type: "code" },
    { label: "Waktu", type: "date" },
  ],
  "servicerequest-ranap": [
    { label: "Pasien", type: "text" },
    { label: "Layanan", type: "text" },
    { label: "Dokter pengirim", type: "text" },
    { label: "No. Pendaftaran", type: "code" },
    { label: "Mulai", type: "date" },
  ],
};

const MODULE_DIGIT: Record<string, string> = {
  "servicerequest-lab": "41",
  "servicerequest-jadwal": "42",
  "servicerequest-ekg": "43",
  "servicerequest-ranap": "44",
};

export const installServiceRequestMock = createSyncMock({
  resourceType: "ServiceRequest",
  keyLabel: "No. Layanan",
  columns: (mod) => COLUMNS[mod] ?? COLUMNS["servicerequest-lab"],
  modules: {
    "servicerequest-lab": { prefix: "", count: 36, offset: 0 },
    "servicerequest-jadwal": { prefix: "", count: 18, offset: 3 },
    "servicerequest-ekg": { prefix: "", count: 0, offset: 0 },
    "servicerequest-ranap": { prefix: "", count: 22, offset: 5 },
  },
  keyOf: (nopen, i, mod) => `${MODULE_DIGIT[mod] ?? "40"}${nopen.slice(0, 6)}${String(100 + i)}`,
  cells: (r, mod) => {
    if (mod === "servicerequest-jadwal") {
      return [r.patient, "Follow-up visit", missingPerformer(r) ? null : DOCTORS[1 + (r.index % 3)], r.nopen, r.dateLabel];
    }
    if (mod === "servicerequest-ranap") {
      return [r.patient, "Surat Perintah Rawat Inap", missingRequester(r) ? null : DOCTORS[1 + (r.index % 3)], r.nopen, r.dateLabel];
    }
    const t = LAB_TEMPLATES[r.index % LAB_TEMPLATES.length];
    return [r.patient, t.text, missingPerformer(r) ? null : ANALYSTS[r.index % ANALYSTS.length], r.nopen, r.dateLabel];
  },
  payload: (r, mod, params) =>
    mod === "servicerequest-jadwal" ? kontrolPayload(r) : mod === "servicerequest-ranap" ? ranapPayload(r) : labPayload(r, params),
  routes,
  logPayload: (i) => ({ status: "active", intent: i % 3 ? "original-order" : "order" }),
  getQuery: "subject=Patient/P02478375538",
  failure: {
    text: "Reference is mandatory : ServiceRequest.performer (Rule 10377)",
    expression: "ServiceRequest.performer",
  },
  seedNotes: [
    ["servicerequest-lab", 6, "kuning", "400 · Rule 10377: performer kosong"],
    ["servicerequest-ranap", 4, "biru", "Dokter pengirim belum dipetakan"],
  ],
});
