// Fetch tiruan untuk pratinjau Encounter — HANYA dipakai /ui-preview/encounter
// (development). Tanpa DB, tanpa SIMGOS, tanpa Satu Sehat. Mencakup tabel
// kunjungan (status/kelas campuran, "Menunggu Patient"), daftar rawat inap tanpa
// Encounter, alat status & perbaikan, dan API rincian kunjungan.

import { createSyncMock, mockUuid, type MockRow } from "../_mock/sync-mock";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const STATUS = ["finished", "in-progress", "finished", "arrived", "finished", "in-progress", "finished", "cancelled", "finished", "triaged"];
const CLASS = ["AMB", "AMB", "EMER", "AMB", "IMP", "AMB", "EMER", "AMB", "IMP", "HH"];
const CLASS_DISPLAY: Record<string, string> = {
  AMB: "ambulatory",
  EMER: "emergency",
  IMP: "inpatient encounter",
  HH: "home health",
};
const LOCATIONS = ["Poli Penyakit Dalam", "Poli Anak", "IGD", "Poli Bedah", "Ruang Melati — Kelas 3"];

const statusOf = (r: MockRow) => STATUS[(r.index + 3) % STATUS.length];
const classOf = (r: MockRow) => CLASS[r.index % CLASS.length];

const wita = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  // Jam dinding WITA dari epoch (tanpa bergantung zona peramban).
  const w = new Date(d.getTime() + 8 * 3600_000);
  return `${w.getUTCFullYear()}-${p(w.getUTCMonth() + 1)}-${p(w.getUTCDate())}T${p(w.getUTCHours())}:${p(w.getUTCMinutes())}:00+08:00`;
};
const startOf = (r: MockRow) => new Date(Date.now() - (r.index / 3) * 86_400_000 - (r.index % 5) * 3600_000 - 2 * 3600_000);
const cellTime = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Makassar",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function encounterPayload(r: MockRow) {
  const status = statusOf(r);
  const cls = classOf(r);
  const start = startOf(r);
  const minutes = cls === "IMP" ? 3 * 24 * 60 + 140 : cls === "EMER" ? 190 : 75;
  const end = new Date(start.getTime() + minutes * 60_000);
  const t1 = new Date(start.getTime() + 15 * 60_000);
  const finished = status === "finished";
  const history = finished
    ? [
        { status: "arrived", period: { start: wita(start), end: wita(t1) } },
        { status: "in-progress", period: { start: wita(t1), end: wita(end) } },
        { status: "finished", period: { start: wita(end), end: wita(end) } },
      ]
    : status === "in-progress"
      ? [
          { status: "arrived", period: { start: wita(start), end: wita(t1) } },
          // Sebagian baris sengaja tanpa end → peringatan Rule 10122 saat diubah ke Selesai.
          { status: "in-progress", period: { start: wita(t1) } },
        ]
      : [{ status, period: { start: wita(start) } }];
  const loc = LOCATIONS[r.index % LOCATIONS.length];
  return {
    identifier: [{ system: "http://sys-ids.kemkes.go.id/encounter/10000004", value: r.nopen }],
    status,
    class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: cls, display: CLASS_DISPLAY[cls] },
    subject: r.state === "waiting" ? { display: r.patient } : { reference: "Patient/P02478375538", display: r.patient },
    participant: [
      {
        type: [
          {
            coding: [
              { system: "http://terminology.hl7.org/CodeSystem/v3-ParticipationType", code: "ATND", display: "attender" },
            ],
          },
        ],
        individual: { reference: "Practitioner/10009880728", display: "dr. Iswanto Korompot, Sp.PK" },
      },
    ],
    period: finished ? { start: wita(start), end: wita(end) } : { start: wita(start) },
    location: [
      {
        location: { reference: `Location/${mockUuid(40 + (r.index % 5))}`, display: loc },
        ...(cls === "IMP"
          ? {
              extension: [
                {
                  url: "https://fhir.kemkes.go.id/r4/StructureDefinition/ServiceClass",
                  extension: [
                    {
                      url: "value",
                      valueCodeableConcept: {
                        coding: [
                          {
                            system: "http://terminology.kemkes.go.id/CodeSystem/locationServiceClass-Inpatient",
                            code: "3",
                            display: "Kelas 3",
                          },
                        ],
                      },
                    },
                    {
                      url: "upgradeClassIndicator",
                      valueCodeableConcept: {
                        coding: [
                          {
                            system: "http://terminology.kemkes.go.id/CodeSystem/locationUpgradeClass",
                            code: "kelas-tetap",
                            display: "Kelas Tetap Perawatan",
                          },
                        ],
                      },
                    },
                  ],
                },
              ],
            }
          : {}),
      },
    ],
    ...(finished && r.index % 7 !== 2
      ? {
          diagnosis: [
            {
              condition: { reference: `Condition/${mockUuid(300 + r.index)}`, display: "Demam tifoid" },
              use: {
                coding: [
                  { system: "http://terminology.hl7.org/CodeSystem/diagnosis-role", code: "DD", display: "Discharge diagnosis" },
                ],
              },
              rank: 1,
            },
          ],
        }
      : {}),
    statusHistory: history,
    serviceProvider: { reference: "Organization/10000004" },
  };
}

// ── Rawat inap tanpa Encounter ─────────────────────────────────────────────
const MISSING_NAMES = ["Rizal Mokoginta", "Anisa Pobela", "Stevanus Lumi", "Fatmawati Damopolii", "Joko Santoso"];
const MISSING = Array.from({ length: 14 }, (_, i) => {
  const d = new Date(Date.now() - Math.floor(i / 2) * 86_400_000);
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return {
    refId: `${ymd}${String(2100 + i)}`,
    classCode: "IMP",
    patientName: i % 6 === 4 ? null : MISSING_NAMES[i % MISSING_NAMES.length],
    tanggal: new Date(d.getTime() - (i % 4) * 3600_000).toISOString(),
    originRefId: i % 3 === 2 ? null : `${ymd}${String(1500 + i)}`,
  };
});
const created = new Set<string>();

// ── Alat status & perbaikan ────────────────────────────────────────────────
let finishLeft = 24;
let diagnosisLeft = 9;

async function routes(url: URL, method: string, init: RequestInit | undefined): Promise<Response | null> {
  const p = url.pathname;

  if (p === "/api/ihs/missing-encounter") {
    await delay(450);
    if (method === "GET") {
      const key = url.searchParams.get("key") ?? "";
      const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
      const rows = MISSING.filter((m) => !created.has(m.refId) && (!key || m.refId.startsWith(key)));
      const size = 10;
      return json({
        rows: rows.slice((page - 1) * size, page * size),
        total: rows.length,
        page,
        totalPages: Math.max(1, Math.ceil(rows.length / size)),
        pageSize: size,
      });
    }
    if (method === "POST") {
      const body = JSON.parse(String(init?.body ?? "{}")) as { refId?: string };
      const refId = body.refId ?? "";
      if (refId.endsWith("5")) return json({ error: "Pendaftaran asal belum punya Encounter terkirim" }, 409);
      created.add(refId);
      return json({ ok: true, refId });
    }
  }

  if (p === "/api/ihs/encounter/reconcile" && method === "POST") {
    const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string; limit?: number; from?: string };
    await delay(900);
    if (body.action === "diagnosis") {
      const n = diagnosisLeft;
      diagnosisLeft = 0;
      return json({ updated: n });
    }
    if (body.action === "revert-inprogress") return json({ updated: 3 });
    if (body.action === "anomalies") {
      const base = Date.now() - 6 * 86_400_000;
      return json({
        anomalies: [
          { refId: "2611200041", kelas: "IMP", sent: true, masuk: new Date(base - 40 * 86_400_000).toISOString(), keluar: new Date(base).toISOString(), hari: 40 },
          { refId: "2612010007", kelas: "AMB", sent: false, masuk: new Date(base - 3 * 86_400_000).toISOString(), keluar: new Date(base).toISOString(), hari: 3 },
          { refId: "2612030112", kelas: "EMER", sent: true, masuk: new Date(base - 2 * 86_400_000).toISOString(), keluar: new Date(base).toISOString(), hari: 2 },
        ],
      });
    }
    // Tandai selesai (tanpa action): uji 1 → sisanya.
    if (body.limit === 1) {
      finishLeft = Math.max(0, finishLeft - 1);
      return json({ updated: 1 });
    }
    const n = body.from ? Math.min(finishLeft, 6) : finishLeft;
    finishLeft -= n;
    return json({ updated: n });
  }

  return null;
}

export const installEncounterMock = createSyncMock({
  resourceType: "Encounter",
  keyLabel: "No. Pendaftaran",
  dependsOnLabel: "Patient",
  detailBase: "/ui-preview/encounter",
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Status", type: "status" },
    { label: "Kelas", type: "class" },
    { label: "Mulai", type: "datetime" },
    { label: "Diproses", type: "date" },
  ],
  modules: { encounter: { prefix: "", count: 38, offset: 0 } },
  cells: (r) => [r.patient, statusOf(r), classOf(r), cellTime.format(startOf(r)), r.state === "sent" ? r.dateLabel : null],
  payload: (r) => encounterPayload(r),
  routes,
  logPayload: (i) => ({ status: i % 3 ? "finished" : "in-progress", class: { code: i % 4 ? "AMB" : "EMER" } }),
  getQuery: "subject=Patient/P02478375538",
  failure: {
    text: "Rule 10457: Encounter finished wajib memiliki diagnosis",
    expression: "Encounter.diagnosis",
  },
  seedNotes: [
    ["encounter", 2, "kuning", "400 · Rule 10457: diagnosis kosong"],
    ["encounter", 9, "biru", "Pasien pindah ruang — cek lokasi"],
  ],
});

// ── API rincian kunjungan ──────────────────────────────────────────────────
type Meta = { label: string; value: string; type?: string };
type Item = { sent: boolean; satuSehatId: string | null; primary: string | null; meta: Meta[] };
type Spec = [key: string, label: string, family: string, resourceType: string, icon: string];

const SPECS: Spec[] = [
  ["condition", "Diagnosis", "Kondisi & Diagnosis", "Condition", "stethoscope"],
  ["clinical_impression_diagnosa", "Kesan Klinis (Diagnosa)", "Kondisi & Diagnosis", "ClinicalImpression", "brain"],
  ["clinical_impression_anamnesis", "Kesan Klinis (Anamnesis)", "Kondisi & Diagnosis", "ClinicalImpression", "message-square-text"],
  ["condition_anamnesis", "Riwayat Keluhan (Anamnesis)", "Kondisi & Diagnosis", "Condition", "notebook-pen"],
  ["condition_riwayat_penyakit_dahulu", "Riwayat Penyakit Dahulu", "Kondisi & Diagnosis", "Condition", "history"],
  ["condition_hasil_pa", "Hasil Patologi Anatomi", "Kondisi & Diagnosis", "Condition", "microscope"],
  ["allergy_intolerance", "Alergi & Intoleransi", "Kondisi & Diagnosis", "AllergyIntolerance", "shield-alert"],
  ["observation", "Observation", "Observasi", "Observation", "activity"],
  ["observation_faktor_risiko", "Faktor Risiko", "Observasi", "Observation", "triangle-alert"],
  ["observation_metode_penilaian_nyeri", "Penilaian Nyeri (Skor)", "Observasi", "Observation", "ruler"],
  ["observation_penilaian_nyeri", "Penilaian Nyeri", "Observasi", "Observation", "frown"],
  ["observation_nutrisi", "Nutrisi", "Observasi", "Observation", "apple"],
  ["observation_anamnesis_riwayat_lainnya", "Riwayat Lainnya (Anamnesis)", "Observasi", "Observation", "messages-square"],
  ["observation_pemeriksaan_ekg", "Pemeriksaan EKG", "Observasi", "Observation", "heart-pulse"],
  ["procedure", "Tindakan", "Tindakan & Obat", "Procedure", "syringe"],
  ["medication_request", "Peresepan", "Tindakan & Obat", "MedicationRequest", "pill"],
  ["medication_dispanse", "Obat Diambil", "Tindakan & Obat", "MedicationDispense", "package"],
  ["medication_statement", "Riwayat Obat", "Tindakan & Obat", "MedicationStatement", "clipboard-list"],
  ["service_request", "Permintaan Layanan", "Permintaan Layanan & Lab", "ServiceRequest", "clipboard-pen"],
  ["service_request_jadwal_kontrol", "Jadwal Kontrol", "Permintaan Layanan & Lab", "ServiceRequest", "calendar-clock"],
  ["service_request_perencana_rawat_inap", "Perencanaan Rawat Inap", "Permintaan Layanan & Lab", "ServiceRequest", "bed-double"],
  ["specimen", "Spesimen Lab", "Permintaan Layanan & Lab", "Specimen", "test-tube"],
  ["imaging_study", "Radiologi", "Radiologi", "ImagingStudy", "scan"],
  ["care_plan", "Rencana Perawatan", "Rencana Perawatan", "CarePlan", "calendar-check"],
  ["care_plan_jadwal_kontrol", "Rencana Kontrol", "Rencana Perawatan", "CarePlan", "calendar-days"],
  ["composition", "Dokumen (Composition)", "Dokumen & Laporan", "Composition", "file-text"],
  ["composition_resume", "Resume Medis", "Dokumen & Laporan", "Composition", "file-check"],
  ["questionnaire_response", "Kuesioner (Jawaban)", "Dokumen & Laporan", "QuestionnaireResponse", "list-checks"],
  ["diagnostic_report", "Laporan Diagnostik", "Dokumen & Laporan", "DiagnosticReport", "file-chart-column"],
];

const item = (n: number, sent: boolean, primary: string | null, meta: Meta[]): Item => ({
  sent,
  satuSehatId: sent ? mockUuid(1200 + n) : null,
  primary,
  meta,
});
const at = (h: number, m = 0) => `8 Des 2026 ${String(h).padStart(2, "0")}.${String(m).padStart(2, "0")}`;

const VITALS: [string, string, string][] = [
  ["Heart rate", "88 /min", "8867-4"],
  ["Respiratory rate", "20 /min", "9279-1"],
  ["Systolic blood pressure", "132 mm[Hg]", "8480-6"],
  ["Diastolic blood pressure", "84 mm[Hg]", "8462-4"],
  ["Body temperature", "38,6 Cel", "8310-5"],
  ["Hemoglobin [Mass/volume] in Blood", "11,4 g/dL", "718-7"],
  ["Leukocytes [#/volume] in Blood", "12.800 /uL", "6690-2"],
  ["Platelets [#/volume] in Blood", "142.000 /uL", "777-3"],
];

const ITEMS: Record<string, Item[]> = {
  condition: [
    item(1, true, "Typhoid fever", [
      { label: "Kode", value: "A01.0", type: "code" },
      { label: "Status", value: "active", type: "code" },
      { label: "Kategori", value: "encounter-diagnosis", type: "code" },
    ]),
    item(2, false, "Dehydration", [
      { label: "Kode", value: "E86", type: "code" },
      { label: "Status", value: "active", type: "code" },
    ]),
  ],
  clinical_impression_diagnosa: [
    item(3, true, "Demam hari ke-5, nyeri perut, lidah kotor — sesuai demam tifoid.", [
      { label: "Status", value: "completed", type: "code" },
      { label: "Tanggal", value: at(9, 40), type: "datetime" },
    ]),
  ],
  condition_anamnesis: [
    item(4, true, "Demam naik turun sejak 5 hari, mual, BAB cair 3x.", [
      { label: "Direkam", value: at(8, 50), type: "datetime" },
    ]),
  ],
  allergy_intolerance: [
    item(5, false, "Amoxicillin", [
      { label: "Kategori", value: "medication", type: "code" },
      { label: "Status", value: "active", type: "code" },
      { label: "Direkam", value: at(8, 55), type: "datetime" },
    ]),
  ],
  observation: VITALS.map(([name, value, code], i) =>
    item(10 + i, i < 5, name, [
      { label: "Kode", value: code, type: "code" },
      { label: "Nilai", value },
      { label: "Status", value: i === 7 ? "entered-in-error" : "final", type: "code" },
      { label: "Waktu", value: at(9, i * 3), type: "datetime" },
    ]),
  ),
  observation_penilaian_nyeri: [
    item(20, true, "Pain severity - 0-10 verbal numeric rating", [
      { label: "Nilai", value: "5/10" },
      { label: "Status", value: "final", type: "code" },
    ]),
  ],
  observation_nutrisi: [item(21, false, "Gizi baik", [{ label: "Status", value: "final", type: "code" }])],
  procedure: [
    item(22, true, "Injection of antibiotic", [
      { label: "Kode", value: "99.21", type: "code" },
      { label: "Status", value: "completed", type: "code" },
      { label: "Waktu", value: at(10, 15), type: "datetime" },
    ]),
    item(23, false, "Venous catheterization, not elsewhere classified", [
      { label: "Kode", value: "38.93", type: "code" },
      { label: "Status", value: "completed", type: "code" },
    ]),
  ],
  medication_request: [
    item(24, true, "Ceftriaxone 1 g Serbuk Injeksi", [
      { label: "Status", value: "completed", type: "code" },
      { label: "Ditulis", value: at(10, 0), type: "datetime" },
    ]),
    item(25, true, "Paracetamol 500 mg Tablet", [
      { label: "Status", value: "completed", type: "code" },
      { label: "Ditulis", value: at(10, 0), type: "datetime" },
    ]),
    item(26, false, "Ringer Laktat 500 mL Infus", [{ label: "Status", value: "active", type: "code" }]),
  ],
  medication_dispanse: [
    item(27, false, "Ceftriaxone 1 g Serbuk Injeksi", [
      { label: "Status", value: "completed", type: "code" },
      { label: "Diserahkan", value: at(10, 40), type: "datetime" },
    ]),
  ],
  service_request: [
    item(28, true, "Darah rutin", [
      { label: "Kode", value: "58410-2", type: "code" },
      { label: "Status", value: "active", type: "code" },
    ]),
    item(29, true, "Widal", [{ label: "Status", value: "active", type: "code" }]),
  ],
  specimen: [
    item(30, false, "Darah vena", [
      { label: "Status", value: "available", type: "code" },
      { label: "Diterima", value: at(9, 30), type: "datetime" },
    ]),
  ],
  composition_resume: [
    item(31, false, "Resume Medis Pasien Pulang", [
      { label: "Status", value: "final", type: "code" },
      { label: "Dibuat", value: at(14, 5), type: "datetime" },
    ]),
  ],
  diagnostic_report: [
    item(32, true, "Hematologi lengkap", [
      { label: "Status", value: "final", type: "code" },
      { label: "Kode", value: "58410-2", type: "code" },
    ]),
  ],
};

function detail(refId: string) {
  const empty = refId === "kosong";
  return {
    encounter: {
      refId,
      found: true,
      sent: !empty,
      satuSehatId: empty ? null : mockUuid(77),
      status: empty ? "arrived" : "finished",
      className: empty ? "ambulatory" : "emergency",
      classCode: empty ? "AMB" : "EMER",
      start: "8 Des 2026 08.42",
      end: empty ? null : "8 Des 2026 14.10",
      patient: empty ? null : "Siti Rahma Mokodompit",
      patientRef: empty ? null : "Patient/P02478375538",
    },
    groups: SPECS.map(([key, label, family, resourceType, icon]) => {
      const items = empty ? [] : (ITEMS[key] ?? []);
      return {
        key,
        label,
        family,
        resourceType,
        icon,
        total: items.length,
        sent: items.filter((i) => i.sent).length,
        truncated: false,
        items,
      };
    }),
  };
}

let detailInstalled = false;

/** Pasang fetch tiruan untuk /api/encounter/<refId>/detail. "404" → tidak ada; "kosong" → tanpa resource; "galat" → 502. */
export function installEncounterDetailMock() {
  if (detailInstalled || typeof window === "undefined") return;
  detailInstalled = true;
  const prev = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, window.location.origin);
    const m = url.origin === window.location.origin ? url.pathname.match(/^\/api\/encounter\/([^/]+)\/detail$/) : null;
    if (!m) return prev(input, init);
    await delay(500);
    const refId = decodeURIComponent(m[1]);
    if (refId === "404") return json({ error: `Encounter '${refId}' tidak ditemukan di SIMGOS` }, 404);
    if (refId === "galat") return json({ error: "Koneksi ke SIMGOS terputus (ETIMEDOUT)" }, 502);
    return json(detail(refId));
  };
}
