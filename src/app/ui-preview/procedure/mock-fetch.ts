// Fetch tiruan untuk pratinjau Procedure — HANYA dipakai /ui-preview/procedure
// (development). Tanpa DB, tanpa Satu Sehat.

import { createSyncMock, mockUuid } from "../_mock/sync-mock";

type Code = [code: string, display: string];

const ICD9CM = "http://hl7.org/fhir/sid/icd-9-cm";
const SNOMED = "http://snomed.info/sct";

// Kode yang paling sering ada di tabel procedure SIMGOS.
const CODES: Code[] = [
  ["99.18", "Injection or infusion of electrolytes"],
  ["89.01", "Interview and evaluation, described as brief"],
  ["99.20", "Injection or infusion of platelet inhibitor"],
  ["89.52", "Electrocardiogram"],
  ["38.99", "Other puncture of vein"],
  ["89.54", "Electrographic monitoring"],
  ["93.39", "Other physical therapy"],
];

const codeOf = (i: number): Code => CODES[i % CODES.length];
/** Sebagian baris SIMGOS tidak punya subject (pasien belum ber-ID IHS). */
const noSubject = (i: number) => i % 9 === 4;

const dayFmt = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
/** Sama dengan sel `yymmdd` di server: "2612051006" → "05 Des 2026". */
const fromNopen = (nopen: string) =>
  dayFmt.format(Date.UTC(2000 + Number(nopen.slice(0, 2)), Number(nopen.slice(2, 4)) - 1, Number(nopen.slice(4, 6))));

export const installProcedureMock = createSyncMock({
  resourceType: "Procedure",
  keyLabel: "No. Tindakan",
  search: { label: "No. Pendaftaran", by: "nopen" },
  columns: [
    { label: "Pasien", type: "text" },
    { label: "Tindakan", type: "text" },
    { label: "Kode", type: "code" },
    { label: "Status", type: "code" },
    { label: "No. Pendaftaran", type: "code" },
    { label: "Tgl. daftar", type: "yymmdd" },
  ],
  modules: {
    procedure: { prefix: "", count: 52, offset: 1 },
    // Tabel SIMGOS ini masih kosong → keadaan kosong panel.
    "procedure-tindakan-medis": { prefix: "", count: 0, offset: 0 },
  },
  keyOf: (_nopen, i) => String(84120 + i),
  cells: (r) => {
    const [code, display] = codeOf(r.index);
    return [noSubject(r.index) ? null : r.patient, display, code, "completed", r.nopen, fromNopen(r.nopen)];
  },
  payload: (r) => {
    const [code, display] = codeOf(r.index);
    return {
      status: "completed",
      category: {
        coding: [{ system: SNOMED, code: "103693007", display: "Diagnostic procedure" }],
        text: "Diagnostic procedure",
      },
      code: { coding: [{ system: ICD9CM, code, display }] },
      ...(noSubject(r.index) ? {} : { subject: { reference: "Patient/P02478375538", display: r.patient } }),
      ...(r.state === "waiting" ? {} : { encounter: { reference: `Encounter/${mockUuid(Number(r.nopen.slice(-4)))}` } }),
      // SIMGOS tidak mengisi performedPeriod; catatan selalu ada.
      note: [{ text: `Tindakan ${display.toLowerCase()} oleh petugas ruangan.` }],
    };
  },
  logPayload: (i) => ({ code: { coding: [{ system: ICD9CM, code: CODES[i % CODES.length][0] }] } }),
  getQuery: "subject=P02478375538",
  failure: {
    text: "Reference is mandatory : Procedure.subject (RuleNumber: 10130)",
    expression: "Procedure.subject",
  },
  seedNotes: [
    ["procedure", 4, "merah", "Pasien belum punya ID IHS — kirim Patient dulu"],
    ["procedure", 11, "kuning", "400 · Reference is mandatory: Procedure.subject"],
    ["procedure", 17, "biru", "Konfirmasi kode tindakan ke perawat ruangan"],
  ],
});
