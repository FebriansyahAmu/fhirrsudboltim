// Fetch tiruan untuk pratinjau Condition — HANYA dipakai /ui-preview/condition
// (development). Tanpa DB, tanpa Satu Sehat.

import { createSyncMock, mockUuid } from "../_mock/sync-mock";

type Code = [code: string, display: string];

const ICD10 = "http://hl7.org/fhir/sid/icd-10";
const SNOMED = "http://snomed.info/sct";

const CODES: Record<string, Code[]> = {
  condition: [
    ["K35.8", "Acute appendicitis, other and unspecified"],
    ["A01.0", "Typhoid fever"],
    ["E11.9", "Type 2 diabetes mellitus without complications"],
    ["I10", "Essential (primary) hypertension"],
    ["J18.9", "Pneumonia, unspecified"],
  ],
  "condition-anamnesis": [
    ["386661006", "Fever"],
    ["25064002", "Headache"],
    ["21522001", "Abdominal pain"],
    ["49727002", "Cough"],
  ],
  "condition-riwayat": [
    ["44054006", "Diabetes mellitus type 2"],
    ["195967001", "Asthma"],
    ["38341003", "Hypertensive disorder"],
  ],
  "condition-hasil-pa": [
    ["35917007", "Adenocarcinoma"],
    ["92564006", "Carcinoma in situ of breast"],
  ],
  "condition-penilaian-tumor": [
    ["254837009", "Malignant neoplasm of breast"],
    ["363406005", "Malignant neoplasm of colon"],
  ],
};

const isDiagnosis = (mod: string) => mod === "condition";
const codeOf = (mod: string, i: number): Code => CODES[mod][i % CODES[mod].length];
const statusOf = (i: number) => (i % 7 === 4 ? "resolved" : "active");

export const installConditionMock = createSyncMock({
  resourceType: "Condition",
  keyLabel: "No. Diagnosis",
  search: { label: "No. Pendaftaran", by: "nopen" },
  columns: (mod) =>
    isDiagnosis(mod)
      ? [
          { label: "Pasien", type: "text" },
          { label: "Diagnosis", type: "text" },
          { label: "Kode", type: "code" },
          { label: "Status", type: "code" },
          { label: "No. Pendaftaran", type: "code" },
        ]
      : [
          { label: "Pasien", type: "text" },
          { label: "Kondisi", type: "text" },
          { label: "Status", type: "code" },
          { label: "No. Pendaftaran", type: "code" },
          { label: "Direkam", type: "date" },
        ],
  modules: {
    condition: { prefix: "", count: 46, offset: 0 },
    "condition-anamnesis": { prefix: "", count: 31, offset: 2 },
    "condition-riwayat": { prefix: "", count: 18, offset: 5 },
    "condition-hasil-pa": { prefix: "", count: 7, offset: 3 },
    "condition-penilaian-tumor": { prefix: "", count: 4, offset: 6 },
  },
  cells: (r, mod) => {
    const [code, display] = codeOf(mod, r.index);
    return isDiagnosis(mod)
      ? [r.patient, display, code, statusOf(r.index), r.nopen]
      : [r.patient, display, statusOf(r.index), r.nopen, r.dateLabel];
  },
  payload: (r, mod) => {
    const [code, display] = codeOf(mod, r.index);
    const dx = isDiagnosis(mod);
    return {
      clinicalStatus: {
        coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-clinical", code: statusOf(r.index) }],
      },
      category: [
        {
          coding: [
            {
              system: "http://terminology.hl7.org/CodeSystem/condition-category",
              code: dx ? "encounter-diagnosis" : "problem-list-item",
              display: dx ? "Encounter Diagnosis" : "Problem List Item",
            },
          ],
        },
      ],
      code: { coding: [{ system: dx ? ICD10 : SNOMED, code, display }] },
      subject: { reference: "Patient/P02478375538", display: r.patient },
      encounter: { reference: `Encounter/${mockUuid(Number(r.nopen.slice(-4)))}` },
      ...(dx ? {} : { recordedDate: new Date().toISOString() }),
    };
  },
  logPayload: (i) => ({ code: { coding: [{ system: ICD10, code: CODES.condition[i % 5][0] }] } }),
  getQuery: "subject=P02478375538",
  failure: {
    text: "Reference is mandatory : Condition.encounter (RuleNumber: 10130)",
    expression: "Condition.encounter",
  },
  seedNotes: [
    ["condition", 2, "merah", "Kode ICD-10 tidak ditemukan di terminologi Satu Sehat"],
    ["condition", 9, "kuning", "400 · Reference is mandatory: Condition.encounter"],
    ["condition", 14, "biru", "Konfirmasi diagnosis utama ke DPJP"],
    ["condition-anamnesis", 5, "hijau", "Keluhan sudah diperbaiki petugas"],
  ],
});
