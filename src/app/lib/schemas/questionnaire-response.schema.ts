/**
 * lib/schemas/questionnaire-response.schema.ts
 *
 * Validasi form QuestionnaireResponse Q0007 (pengkajian resep farmasi).
 * Referensi FHIR: https://www.hl7.org/fhir/questionnaireresponse.html
 *
 * Data SIMGOS (proc `telaahResepToQuestionnaireResponse`): 100% `completed`,
 * jawaban administrasi/farmasetik/3.1 = Sesuai, 3.2/3.4/3.5 = tidak ada, 3.3
 * mengikuti catatan alergi resep. Tanpa item 4 (MedicationRequest). Satu Sehat
 * mewajibkan subject, encounter, author, dan source.
 *
 * Waktu berupa jam dinding WITA ("YYYY-MM-DDTHH:mm"), diubah ke dateTime
 * ber-offset saat payload dirakit (lihat lib/datetime-wita.ts).
 */

import * as Yup from "yup";
import { parseWallClock } from "@/app/lib/datetime-wita";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** ID IHS (Patient / Practitioner): huruf, angka, strip. */
const IHS_ID_REGEX = /^[A-Za-z0-9-]{1,64}$/;

export const QR_STATUSES = ["completed", "in-progress", "amended", "stopped", "entered-in-error"] as const;
export type QrStatusCode = (typeof QR_STATUSES)[number];

const CODING_VALUES = ["sesuai", "tidak_sesuai"] as const;
const BOOLEAN_VALUES = ["ada", "tidak_ada"] as const;

const optionalUuid = (label: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("uuid", `${label} harus UUID (36 karakter)`, (v) => !v || UUID_REGEX.test(v));

const optionalIhs = (label: string) =>
  Yup.string()
    .trim()
    .default("")
    .test("ihs-id", `${label} hanya huruf, angka, dan strip`, (v) => !v || IHS_ID_REGEX.test(v));

const coding = () =>
  Yup.string().oneOf(CODING_VALUES as unknown as string[], "Pilih Sesuai atau Tidak sesuai").required("Wajib dijawab");
const boolAnswer = () =>
  Yup.string().oneOf(BOOLEAN_VALUES as unknown as string[], "Pilih Ada atau Tidak ada").required("Wajib dijawab");

// ─────────────────────────────────────────────
// POST / PUT
// ─────────────────────────────────────────────

export const questionnaireResponseFormSchema = Yup.object({
  questionnaireResponseId: optionalUuid("ID QuestionnaireResponse"),
  status: Yup.string()
    .oneOf(QR_STATUSES as unknown as string[], "Pilih status")
    .required("Pilih status"),
  authored: Yup.string()
    .default("")
    .required("Waktu pengkajian wajib diisi")
    .test("wall-clock", "Waktu pengkajian tidak valid", (v) => parseWallClock(v) !== null),

  patientId: Yup.string()
    .trim()
    .required("ID pasien wajib diisi — juga dipakai sebagai source")
    .matches(IHS_ID_REGEX, "ID pasien hanya huruf, angka, dan strip"),
  patientDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),
  encounterId: Yup.string()
    .trim()
    .required("ID Encounter wajib diisi")
    .matches(UUID_REGEX, "ID Encounter harus UUID (36 karakter) dari Satu Sehat"),
  authorId: Yup.string()
    .trim()
    .required("ID apoteker wajib diisi")
    .matches(IHS_ID_REGEX, "ID apoteker hanya huruf, angka, dan strip"),
  authorDisplay: Yup.string().trim().default("").max(200, "Maksimal 200 karakter"),

  item_1_1: coding(),
  item_1_2: coding(),
  item_1_3: coding(),
  item_1_4: coding(),
  item_2_1: coding(),
  item_2_2: coding(),
  item_2_3: coding(),
  item_2_4: coding(),
  item_3_1: coding(),
  item_3_2: boolAnswer(),
  item_3_3: boolAnswer(),
  item_3_4: boolAnswer(),
  item_3_5: boolAnswer(),

  medicationRequestSet: Yup.boolean().default(false),
  medicationRequestId: Yup.string()
    .default("")
    .when("medicationRequestSet", {
      is: true,
      then: () =>
        Yup.string()
          .trim()
          .required("ID MedicationRequest wajib diisi")
          .matches(UUID_REGEX, "ID MedicationRequest harus UUID (36 karakter) dari Satu Sehat"),
    }),
});

export interface QuestionnaireResponseFormValues {
  questionnaireResponseId: string;
  status: QrStatusCode;
  authored: string;
  patientId: string;
  patientDisplay: string;
  encounterId: string;
  authorId: string;
  authorDisplay: string;
  item_1_1: string;
  item_1_2: string;
  item_1_3: string;
  item_1_4: string;
  item_2_1: string;
  item_2_2: string;
  item_2_3: string;
  item_2_4: string;
  item_3_1: string;
  item_3_2: string;
  item_3_3: string;
  item_3_4: string;
  item_3_5: string;
  medicationRequestSet: boolean;
  medicationRequestId: string;
}

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

export const questionnaireResponseGetSchema = Yup.object({
  questionnaireResponseId: optionalUuid("ID QuestionnaireResponse"),
  patientId: optionalIhs("ID pasien"),
  encounterId: optionalUuid("ID Encounter"),
  status: Yup.string()
    .default("")
    .test("status", "Status tidak valid", (v) => !v || (QR_STATUSES as readonly string[]).includes(v)),
});

export interface QuestionnaireResponseGetValues {
  questionnaireResponseId: string;
  patientId: string;
  encounterId: string;
  status: "" | QrStatusCode;
}
