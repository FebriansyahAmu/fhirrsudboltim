// lib/types/fhir.ts
// FHIR R4 Resource Types untuk Satu Sehat Integration

export type FhirResourceType =
  | "CarePlan"
  | "ClinicalImpression"
  | "Condition"
  | "Observation"
  | "Procedure"
  | "Encounter"
  | "Patient"
  | "Practitioner"
  | "Organization"
  | "Medication"
  | "MedicationRequest"
  | "MedicationDispense"
  | "MedicationStatement"
  | "AllergyIntolerance"
  | "EpisodeOfCare"
  | "DiagnosticReport"
  | "QuestionnaireResponse"
  | "ServiceRequest"
  | "Specimen";

//CarePlan types
export type CarePlanStatus =
  | "draft"
  | "active"
  | "on-hold"
  | "revoked"
  | "completed"
  | "entered-in-error"
  | "unknown";

export type CarePlanIntent = "proposal" | "plan" | "order" | "option";
//------------------------------

export interface FhirCoding {
  system: string;
  code: string;
  display: string;
}

export interface FhirCodeableConcept {
  coding: FhirCoding[];
  text?: string;
}

export interface FhirReference {
  reference: string;
  display?: string;
}

//careplan payload,

export interface CarePlanPayload {
  resourceType: "CarePlan";
  id?: string;
  title: string;
  status: CarePlanStatus;
  intent: CarePlanIntent;
  description?: string;
  category: { coding: FhirCoding[] }[];
  subject: FhirReference;
  encounter: FhirReference;
  created: string;
  author: FhirReference;
}

// ─────────────────────────────────────────────
// Observation
// Ref: https://www.hl7.org/fhir/observation.html
// ─────────────────────────────────────────────

export type ObservationStatus =
  | "registered"
  | "preliminary"
  | "final"
  | "amended"
  | "corrected"
  | "cancelled"
  | "entered-in-error"
  | "unknown";

export interface FhirQuantity {
  value: number;
  unit?: string;
  system?: string;
  code?: string;
}

/**
 * Payload Observation yang dikirim ke Satu Sehat.
 * value[x] bersifat polimorfik — hanya SATU yang dipakai per resource.
 */
export interface ObservationPayload {
  resourceType: "Observation";
  id?: string;
  status: ObservationStatus;
  category?: { coding: FhirCoding[] }[];
  code: { coding: FhirCoding[] };
  subject: FhirReference;
  encounter?: FhirReference;
  performer?: FhirReference[];
  effectiveDateTime?: string;
  issued?: string;
  // value[x] — pilih salah satu sesuai jenis observasi.
  valueQuantity?: FhirQuantity;
  valueString?: string;
  valueCodeableConcept?: FhirCodeableConcept;
  valueBoolean?: boolean;
  valueInteger?: number;
}

// ─────────────────────────────────────────────
// Procedure
// Ref: https://www.hl7.org/fhir/procedure.html
// ─────────────────────────────────────────────

export type ProcedureStatus =
  | "preparation"
  | "in-progress"
  | "not-done"
  | "on-hold"
  | "stopped"
  | "completed"
  | "entered-in-error"
  | "unknown";

/**
 * Payload Procedure yang dikirim ke Satu Sehat.
 * Field opsional ditandai "?" sesuai spesifikasi FHIR R4.
 * (FhirPeriod didefinisikan di bagian EpisodeOfCare — dipakai ulang di sini.)
 */
export interface ProcedurePayload {
  resourceType: "Procedure";
  id?: string;
  status: ProcedureStatus;
  category?: FhirCodeableConcept;
  code: FhirCodeableConcept;
  subject: FhirReference;
  encounter?: FhirReference;
  performedPeriod?: FhirPeriod;
  performer?: { actor: FhirReference }[];
  reasonCode?: FhirCodeableConcept[];
  bodySite?: FhirCodeableConcept[];
  note?: { text: string }[];
}

// ─────────────────────────────────────────────
// Medication (definisi obat / KFA)
// Ref: https://www.hl7.org/fhir/medication.html
// ─────────────────────────────────────────────

export type MedicationStatus = "active" | "inactive" | "entered-in-error";

export interface MedicationStrengthValue {
  value?: number;
  unit?: string;
  system?: string;
  code?: string;
}

export interface MedicationIngredient {
  itemCodeableConcept?: FhirCodeableConcept;
  itemReference?: FhirReference;
  isActive?: boolean;
  strength?: {
    numerator?: MedicationStrengthValue;
    denominator?: MedicationStrengthValue;
  };
}

/**
 * Payload Medication yang dikirim ke Satu Sehat (profil KFA Kemkes).
 * Definitional — tidak terikat pasien/kunjungan.
 */
export interface MedicationPayload {
  resourceType: "Medication";
  id?: string;
  meta?: { profile?: string[] };
  identifier?: { system?: string; use?: string; value?: string }[];
  code: FhirCodeableConcept;
  status: MedicationStatus;
  manufacturer?: FhirReference;
  form?: FhirCodeableConcept;
  ingredient?: MedicationIngredient[];
  extension?: unknown[];
}

// ─────────────────────────────────────────────
// MedicationRequest (resep obat)
// Ref: https://www.hl7.org/fhir/medicationrequest.html
// ─────────────────────────────────────────────

export type MedicationRequestStatus =
  | "active"
  | "on-hold"
  | "cancelled"
  | "completed"
  | "entered-in-error"
  | "stopped"
  | "draft"
  | "unknown";

export type MedicationRequestIntent =
  | "proposal"
  | "plan"
  | "order"
  | "original-order"
  | "reflex-order"
  | "filler-order"
  | "instance-order"
  | "option";

/**
 * Payload MedicationRequest yang dikirim ke Satu Sehat.
 * Butuh medicationReference (Medication) & encounter (Encounter). Bagian
 * dosageInstruction/dispenseRequest kompleks → dibiarkan longgar (unknown).
 */
export interface MedicationRequestPayload {
  resourceType: "MedicationRequest";
  id?: string;
  identifier?: { system?: string; use?: string; value?: string }[];
  status: MedicationRequestStatus;
  intent: MedicationRequestIntent;
  category?: { coding: FhirCoding[] }[];
  priority?: string;
  medicationReference: FhirReference;
  subject: FhirReference;
  encounter?: FhirReference;
  authoredOn?: string;
  requester?: FhirReference;
  reasonCode?: FhirCodeableConcept[];
  courseOfTherapyType?: FhirCodeableConcept;
  dosageInstruction?: unknown[];
  dispenseRequest?: unknown;
}

// ─────────────────────────────────────────────
// MedicationDispense (penyerahan obat)
// Ref: https://www.hl7.org/fhir/medicationdispense.html
// ─────────────────────────────────────────────

export type MedicationDispenseStatus =
  | "preparation"
  | "in-progress"
  | "cancelled"
  | "on-hold"
  | "completed"
  | "entered-in-error"
  | "stopped"
  | "declined"
  | "unknown";

/**
 * Payload MedicationDispense yang dikirim ke Satu Sehat.
 * Butuh medicationReference (Medication), context (Encounter), dan
 * authorizingPrescription (MedicationRequest). Bagian kompleks longgar.
 */
export interface MedicationDispensePayload {
  resourceType: "MedicationDispense";
  id?: string;
  identifier?: { system?: string; use?: string; value?: string }[];
  status: MedicationDispenseStatus;
  category?: FhirCodeableConcept;
  medicationReference: FhirReference;
  subject: FhirReference;
  context?: FhirReference;
  performer?: { actor: FhirReference }[];
  location?: FhirReference;
  authorizingPrescription?: FhirReference[];
  quantity?: FhirQuantity;
  daysSupply?: FhirQuantity;
  whenPrepared?: string;
  whenHandedOver?: string;
  dosageInstruction?: unknown[];
}

// ─────────────────────────────────────────────
// MedicationStatement (riwayat/pernyataan penggunaan obat)
// Ref: https://www.hl7.org/fhir/medicationstatement.html
// ─────────────────────────────────────────────

export type MedicationStatementStatus =
  | "active"
  | "completed"
  | "entered-in-error"
  | "intended"
  | "stopped"
  | "on-hold"
  | "unknown"
  | "not-taken";

/**
 * Payload MedicationStatement yang dikirim ke Satu Sehat.
 * Butuh medicationReference (Medication) & context (Encounter). Bagian
 * dosage kompleks → dibiarkan longgar (unknown).
 */
export interface MedicationStatementPayload {
  resourceType: "MedicationStatement";
  id?: string;
  identifier?: { system?: string; use?: string; value?: string }[];
  status: MedicationStatementStatus;
  category?: FhirCodeableConcept;
  medicationReference: FhirReference;
  subject: FhirReference;
  context?: FhirReference;
  effectiveDateTime?: string;
  dateAsserted?: string;
  informationSource?: FhirReference;
  dosage?: unknown[];
}

// ─────────────────────────────────────────────
// DiagnosticReport (laporan diagnostik / hasil lab)
// Ref: https://www.hl7.org/fhir/diagnosticreport.html
// ─────────────────────────────────────────────

export type DiagnosticReportStatus =
  | "registered"
  | "partial"
  | "preliminary"
  | "final"
  | "amended"
  | "corrected"
  | "appended"
  | "cancelled"
  | "entered-in-error"
  | "unknown";

/**
 * Payload DiagnosticReport yang dikirim ke Satu Sehat.
 * Mengagregasi hasil Observation (result[]) dalam konteks kunjungan
 * (encounter), atas dasar ServiceRequest (basedOn) & Specimen. Bagian
 * presentedForm/media kompleks → dibiarkan longgar (unknown).
 */
export interface DiagnosticReportPayload {
  resourceType: "DiagnosticReport";
  id?: string;
  identifier?: FhirIdentifier[];
  /** ServiceRequest yang mendasari (permintaan pemeriksaan). */
  basedOn?: FhirReference[];
  status: DiagnosticReportStatus;
  category?: { coding: FhirCoding[] }[];
  code: FhirCodeableConcept;
  subject: FhirReference;
  encounter?: FhirReference;
  effectiveDateTime?: string;
  issued?: string;
  /** Pelaksana — Practitioner &/atau Organization. */
  performer?: FhirReference[];
  resultsInterpreter?: FhirReference[];
  /** Spesimen laboratorium terkait. */
  specimen?: FhirReference[];
  /** Hasil observasi yang dirangkum laporan (harus terkirim dulu). */
  result?: FhirReference[];
  imagingStudy?: FhirReference[];
  media?: unknown[];
  conclusion?: string;
  conclusionCode?: { coding: FhirCoding[] }[];
  presentedForm?: unknown[];
}

export interface FhirOperationOutcome {
  resourceType: "OperationOutcome";
  issue: Array<{
    severity: "fatal" | "error" | "warning" | "information";
    code: string;
    diagnostics?: string;
    details?: { text: string };
  }>;
}

// ─────────────────────────────────────────────
// ClinicalImpression
// Ref: https://www.hl7.org/fhir/clinicalimpression.html
// ─────────────────────────────────────────────

/**
 * Status lifecycle ClinicalImpression sesuai FHIR R4.
 * - in-progress : Masih dalam proses penilaian
 * - completed   : Penilaian selesai
 * - entered-in-error : Data dimasukkan dengan keliru
 *
 */

export type ClinicalImpressionStatus =
  | "in-progress"
  | "completed"
  | "entered-in-error";

/**
 * Payload ClinicalImpression yang dikirim ke Satu Sehat.
 * Setiap field opsional ditandai dengan "?" sesuai spesifikasi FHIR.
 */
export interface ClinicalImpressionPayload {
  resourceType: "ClinicalImpression";
  id?: string;
  status: ClinicalImpressionStatus;
  code: { coding: FhirCoding[] };
  subject: FhirReference;
  encounter: FhirReference;
  /**
   * Tanggal/waktu efektif penilaian.
   * Format: ISO 8601 dengan timezone (contoh: 2023-06-04T06:15:00+00:00)
   */
  effectiveDateTime: string;
  date: string;
  assessor: FhirReference;
  summary?: string;
}

// ─────────────────────────────────────────────
// AllergyIntolerance
// Ref: https://www.hl7.org/fhir/allergyintolerance.html
// ─────────────────────────────────────────────

/**
 * Status klinis alergi — apakah alergi masih aktif atau tidak.
 * - active   : Alergi masih berlaku
 * - inactive : Alergi tidak lagi relevan secara klinis
 * - resolved : Alergi sudah sembuh / tidak ada lagi
 */

export type AllergyIntoleranceClinicalStatus =
  | "active"
  | "inactive"
  | "resolved";

/**
 * Status verifikasi — seberapa yakin data alergi ini.
 * - unconfirmed  : Belum dikonfirmasi
 * - confirmed    : Sudah dikonfirmasi secara klinis
 * - refuted      : Ditolak / terbukti tidak alergi
 * - entered-in-error : Salah input
 */
export type AllergyIntoleranceVerificationStatus =
  | "unconfirmed"
  | "confirmed"
  | "refuted"
  | "entered-in-error";

/**
 * Kategori alergen.
 * - food        : Makanan
 * - medication  : Obat-obatan
 * - environment : Lingkungan (debu, bulu, dll.)
 * - biologic    : Biologis (vaksin, produk darah, dll.)
 */
export type AllergyIntoleranceCategory =
  | "food"
  | "medication"
  | "environment"
  | "biologic";

/**
 * Identifier resource — digunakan untuk ID lokal dari sistem fasilitas.
 * Contoh: nomor rekam medis internal rumah sakit.
 */

export interface FhirIdentifier {
  system: string;
  use?: "official" | "usual" | "secondary" | "temp";
  /** Tipe identifier — digunakan untuk ACSN, MR, dll. */
  type?: { coding: Array<{ system: string; code: string }> };
  value: string;
  /** Penerbit identifier (mis. Organization) — dipakai Specimen. */
  assigner?: FhirReference;
}

export interface AllergyIntolerancePayload {
  resourceType: "AllergyIntolerance";
  id?: string;

  /**
   * Identifier lokal dari sistem fasilitas kesehatan.
   * System URI menggunakan Org_id: "http://sys-ids.kemkes.go.id/allergy/{ORG_ID}"
   */
  identifier?: FhirIdentifier[];

  /** Wajib kecuali verifikasi `entered-in-error` — saat itu DILARANG (invarian ait-1/ait-2). */
  clinicalStatus?: { coding: FhirCoding[] };

  verificationStatus: { coding: FhirCoding[] };
  category?: AllergyIntoleranceCategory[];
  code: FhirCodeableConcept;
  patient: FhirReference;
  encounter?: FhirReference;

  /**
   * Tanggal alergi dicatat ke dalam rekam medis.
   * Format: ISO 8601 dengan timezone
   */
  recordedDate?: string;
  recorder?: FhirReference;
}

// ─────────────────────────────────────────────
// Condition
// Ref: https://www.hl7.org/fhir/condition.html
// ─────────────────────────────────────────────

export type ConditionClinicalStatus =
  | "active"
  | "recurrence"
  | "relapse"
  | "inactive"
  | "remission"
  | "resolved";

export interface ConditionPayload {
  resourceType: "Condition";
  id?: string;
  clinicalStatus: { coding: FhirCoding[] };
  verificationStatus?: { coding: FhirCoding[] };
  category?: { coding: FhirCoding[] }[];
  code: FhirCodeableConcept;
  subject: FhirReference;
  encounter?: FhirReference;
  onsetDateTime?: string;
  recordedDate?: string;
}

// ─────────────────────────────────────────────
// Specimen
// Ref: https://www.hl7.org/fhir/specimen.html
// ─────────────────────────────────────────────

export type SpecimenStatus =
  | "available"
  | "unavailable"
  | "unsatisfactory"
  | "entered-in-error";

export interface SpecimenCollection {
  collectedDateTime?: string;
  /** Nakes pengambil spesimen. */
  collector?: FhirReference;
  method?: FhirCodeableConcept;
  /** Status puasa (HL7 v2-0916: F, NF, NG, FNA). */
  fastingStatusCodeableConcept?: FhirCodeableConcept;
  /** Ekstensi (mis. CollectorOrganization). */
  extension?: unknown[];
}

export interface SpecimenPayload {
  resourceType: "Specimen";
  id?: string;
  /**
   * Identifier lokal fasilitas: system "http://sys-ids.kemkes.go.id/specimen/{ORG_ID}".
   */
  identifier?: FhirIdentifier[];
  status: SpecimenStatus;
  type: FhirCodeableConcept;
  subject: FhirReference;
  /** Referensi ServiceRequest — spesimen harus terkait permintaan yang terkirim. */
  request?: FhirReference[];
  receivedTime?: string;
  collection?: SpecimenCollection;
  note?: { text: string }[];
  /** Ekstensi tingkat resource (mis. TransportedTime). */
  extension?: unknown[];
}

// ─────────────────────────────────────────────
// EpisodeOfCare
// Ref: https://www.hl7.org/fhir/episodeofcare.html
// ─────────────────────────────────────────────

/**
 * Status lifecycle EpisodeOfCare sesuai FHIR R4.
 *
 * - planned        : Direncanakan, belum dimulai
 * - waitlist       : Dalam antrian
 * - active         : Sedang berlangsung
 * - onhold         : Ditunda sementara
 * - finished       : Selesai dengan normal
 * - cancelled      : Dibatalkan
 * - entered-in-error: Salah input
 */
export type EpisodeOfCareStatus =
  | "planned"
  | "waitlist"
  | "active"
  | "onhold"
  | "finished"
  | "cancelled"
  | "entered-in-error";

/**
 * Periode waktu dengan tanggal mulai dan akhir.
 * Digunakan di EpisodeOfCare.period dan statusHistory.period.
 */
export interface FhirPeriod {
  /** Format: YYYY-MM-DD atau ISO 8601 datetime */
  start: string;
  /** Format: YYYY-MM-DD atau ISO 8601 datetime. Opsional jika masih berjalan. */
  end?: string;
}

/**
 * Satu entri riwayat status EpisodeOfCare.
 * Mencatat kapan status berubah dan dalam rentang waktu apa.
 */
export interface EpisodeOfCareStatusHistory {
  status: EpisodeOfCareStatus;
  period: FhirPeriod;
}

/**
 * Satu entri diagnosis dalam EpisodeOfCare.
 * Menghubungkan EpisodeOfCare dengan resource Condition.
 */
export interface EpisodeOfCareDiagnosis {
  /** Referensi ke resource Condition */
  condition: FhirReference;
  /**
   * Peran diagnosis dalam episode ini.
   * Sistem: http://terminology.hl7.org/CodeSystem/diagnosis-role
   * Contoh: "DD" (Discharged Diagnosis), "AD" (Admission Diagnosis)
   */
  role?: { coding: FhirCoding[] };
  /** Urutan prioritas diagnosis — 1 adalah primer */
  rank?: number;
}

/**
 * Payload EpisodeOfCare yang dikirim ke Satu Sehat.
 * Sesuai FHIR R4 — field opsional ditandai "?".
 */
export interface EpisodeOfCarePayload {
  resourceType: "EpisodeOfCare";
  /** ID resource — wajib untuk PUT/PATCH */
  id?: string;

  /**
   * Identifier lokal dari sistem fasilitas.
   * System URI: "http://sys-ids.kemkes.go.id/episode-of-care/{ORG_ID}"
   */
  identifier?: FhirIdentifier[];

  /** Status episode saat ini */
  status: EpisodeOfCareStatus;

  /**
   * Riwayat perubahan status beserta periode waktunya.
   * Urutan kronologis — entri terbaru di akhir array.
   */
  statusHistory?: EpisodeOfCareStatusHistory[];

  /**
   * Tipe episode perawatan.
   * Sistem: http://terminology.kemkes.go.id/CodeSystem/episodeofcare-type
   * Contoh: "TB-SO" (Tuberkulosis Sensitif Obat)
   */
  type?: { coding: FhirCoding[] }[];

  /** Daftar diagnosis yang terkait dengan episode ini */
  diagnosis?: EpisodeOfCareDiagnosis[];

  /** Referensi pasien pemilik episode ini */
  patient: FhirReference;

  /**
   * Referensi organisasi / fasilitas yang mengelola episode.
   * Biasanya menggunakan Org_id dari env.
   */
  managingOrganization?: FhirReference;

  /** Periode keseluruhan episode — dari mulai hingga selesai */
  period?: FhirPeriod;

  /** Dokter/praktisi yang bertanggung jawab mengelola episode */
  careManager?: FhirReference;
}

// ─────────────────────────────────────────────
// QuestionnaireResponse
// Ref: https://www.hl7.org/fhir/questionnaireresponse.html
// ─────────────────────────────────────────────

/**
 * Status QuestionnaireResponse sesuai FHIR R4.
 * - in-progress    : Sedang dikerjakan, belum selesai
 * - completed      : Sudah selesai diisi
 * - amended        : Sudah selesai lalu diubah
 * - entered-in-error: Salah input
 * - stopped        : Dihentikan sebelum selesai
 */
export type QuestionnaireResponseStatus =
  | "in-progress"
  | "completed"
  | "amended"
  | "entered-in-error"
  | "stopped";

/**
 * Nilai jawaban untuk item bertipe valueCoding.
 * Sistem: http://terminology.kemkes.go.id/CodeSystem/clinical-term
 * Contoh kode: "OV000052" (Sesuai), "OV000053" (Tidak Sesuai)
 */
export interface QuestionnaireAnswerCoding {
  valueCoding: {
    system: string;
    code: string;
    display: string;
  };
}

/** Nilai jawaban untuk item bertipe boolean (ya/tidak) */
export interface QuestionnaireAnswerBoolean {
  valueBoolean: boolean;
}

/** Nilai jawaban untuk item bertipe referensi ke resource FHIR lain */
export interface QuestionnaireAnswerReference {
  valueReference: {
    reference: string;
  };
}

/** Union type semua kemungkinan tipe jawaban dalam QuestionnaireResponse */
export type QuestionnaireAnswer =
  | QuestionnaireAnswerCoding
  | QuestionnaireAnswerBoolean
  | QuestionnaireAnswerReference;

/**
 * Satu item dalam QuestionnaireResponse.
 * Bisa berupa grup (punya `item` nested) atau leaf (punya `answer`).
 *
 * - Grup : linkId "1", "2", "3" — punya sub-item, tidak punya answer langsung
 * - Leaf : linkId "1.1", "1.2", dst — punya answer, tidak punya sub-item
 * - Mixed: linkId "4" — punya answer langsung (bukan sub-item)
 */
export interface QuestionnaireResponseItem {
  /** ID unik item dalam Questionnaire, e.g. "1", "1.1", "2.3" */
  linkId: string;
  /** Teks pertanyaan atau label grup */
  text: string;
  /** Sub-item (untuk item grup) */
  item?: QuestionnaireResponseItem[];
  /** Jawaban (untuk item leaf) */
  answer?: QuestionnaireAnswer[];
}

/**
 * Payload QuestionnaireResponse untuk Questionnaire Q0007 Satu Sehat.
 * Q0007 adalah form pengkajian resep farmasi dengan 3 kelompok persyaratan
 * dan 1 referensi ke MedicationRequest.
 */
export interface QuestionnaireResponsePayload {
  resourceType: "QuestionnaireResponse";
  /** ID resource — wajib untuk PUT/PATCH */
  id?: string;
  /**
   * URL Questionnaire yang dijawab.
   * Untuk Q0007: "https://fhir.kemkes.go.id/Questionnaire/Q0007"
   */
  questionnaire: string;
  status: QuestionnaireResponseStatus;
  /** Pasien yang menjadi subjek pengkajian */
  subject: FhirReference;
  /** Kunjungan terkait */
  encounter: FhirReference;
  /**
   * Tanggal dan waktu pengisian.
   * Format: ISO 8601 dengan timezone
   */
  authored: string;
  /** Apoteker / praktisi yang mengisi form */
  author: FhirReference;
  /**
   * Sumber informasi — biasanya sama dengan subject (pasien).
   * Bisa berbeda jika diisi oleh wali/keluarga.
   */
  source?: FhirReference;
  /** Daftar item jawaban — struktur nested sesuai Questionnaire */
  item: QuestionnaireResponseItem[];
}

// ─────────────────────────────────────────────
// Location
// Ref: https://www.hl7.org/fhir/location.html
// ─────────────────────────────────────────────

export type LocationStatus = "active" | "suspended" | "inactive";
export type LocationMode = "instance" | "kind";

/** Satu titik kontak (telepon, email, URL) */
export interface FhirContactPoint {
  system: "phone" | "fax" | "email" | "pager" | "url" | "sms" | "other";
  value: string;
  use?: "home" | "work" | "temp" | "old" | "mobile";
}

/** Koordinat GPS lokasi */
export interface LocationPosition {
  longitude: number;
  latitude: number;
  altitude?: number;
}

/**
 * Payload Location yang dikirim ke Satu Sehat.
 * Sesuai FHIR R4 — field opsional ditandai "?".
 */
export interface LocationPayload {
  resourceType: "Location";
  /** ID resource — wajib untuk PUT/PATCH */
  id?: string;
  /**
   * Identifier lokal dari sistem fasilitas.
   * System URI: "http://sys-ids.kemkes.go.id/location/{ORG_ID}"
   */
  identifier?: FhirIdentifier[];
  /** Status operasional lokasi */
  status: LocationStatus;
  /** Nama lokasi */
  name: string;
  /** Deskripsi lokasi */
  description?: string;
  /**
   * Mode lokasi.
   * - instance : Lokasi fisik nyata (paling umum)
   * - kind     : Template / tipe lokasi generik
   */
  mode?: LocationMode;
  /** Daftar kontak lokasi (telepon, email, URL) */
  telecom?: FhirContactPoint[];
  /**
   * Tipe fisik lokasi.
   * Sistem: http://terminology.hl7.org/CodeSystem/location-physical-type
   */
  physicalType?: { coding: FhirCoding[] };
  /** Koordinat GPS lokasi */
  position?: LocationPosition;
  /** Organisasi yang mengelola lokasi (Org_Poli) */
  managingOrganization?: FhirReference;
  /** Lokasi induk (kamar → ruangan, tempat tidur → kamar) */
  partOf?: FhirReference;
  /** Hunian tempat tidur (v2-0116: U/O/C/H/I/K) */
  operationalStatus?: FhirCoding;
  /** Kelas layanan Satu Sehat (LocationServiceClass) */
  extension?: { url: string; valueCodeableConcept: { coding: FhirCoding[] } }[];
}

// ─────────────────────────────────────────────
// Encounter
// Ref: https://www.hl7.org/fhir/encounter.html
// ─────────────────────────────────────────────

export type EncounterStatus =
  | "planned"
  | "arrived"
  | "triaged"
  | "in-progress"
  | "onleave"
  | "finished"
  | "cancelled"
  | "entered-in-error";

/** Satu entri riwayat status dalam Encounter */
export interface EncounterStatusHistory {
  status: EncounterStatus;
  period: FhirPeriod;
}

/** Satu peserta kunjungan (dokter, perawat, dll.) */
export interface EncounterParticipant {
  /** Tipe peran peserta — dari CodeSystem v3-ParticipationType */
  type?: { coding: FhirCoding[] }[];
  /** Referensi ke resource Practitioner */
  individual?: FhirReference;
}

/** Lokasi pelayanan dalam Encounter */
export interface EncounterLocation {
  /** Referensi ke resource Location */
  location: FhirReference;
  /** Ekstensi Satu Sehat, mis. ServiceClass (kelas layanan + penanda kelas). */
  extension?: {
    url: string;
    extension?: { url: string; valueCodeableConcept?: FhirCodeableConcept }[];
  }[];
  period?: FhirPeriod;
}

/** Diagnosis kunjungan: Condition + peran (diagnosis-role) + peringkat. */
export interface EncounterDiagnosis {
  condition: FhirReference;
  use?: FhirCodeableConcept;
  rank?: number;
}

/**
 * Payload Encounter yang dikirim ke Satu Sehat.
 * Sesuai FHIR R4 — field opsional ditandai "?".
 */
export interface EncounterPayload {
  resourceType: "Encounter";
  /** ID resource — wajib untuk PUT/PATCH */
  id?: string;
  /**
   * Identifier lokal dari sistem fasilitas.
   * System URI: "http://sys-ids.kemkes.go.id/encounter/{ORG_ID}"
   */
  identifier?: FhirIdentifier[];
  /** Status encounter saat ini */
  status: EncounterStatus;
  /**
   * Kelas kunjungan — dari CodeSystem v3-ActCode.
   * Contoh: AMB (ambulatory), IMP (inpatient), EMER (emergency)
   */
  class: FhirCoding;
  /** Referensi pasien yang dikunjungi */
  subject: FhirReference;
  /** Daftar peserta kunjungan (dokter, perawat, dll.) */
  participant?: EncounterParticipant[];
  /** Periode kunjungan — mulai dan selesai */
  period?: FhirPeriod;
  /** Lokasi pelayanan */
  location?: EncounterLocation[];
  /** Riwayat perubahan status kunjungan */
  statusHistory?: EncounterStatusHistory[];
  /** Diagnosis kunjungan — wajib bila status finished (Rule 10457) */
  diagnosis?: EncounterDiagnosis[];
  /** Fasilitas kesehatan penyelenggara — menggunakan Org_id */
  serviceProvider?: FhirReference;
}

// ─────────────────────────────────────────────
// Patient
// Ref: https://www.hl7.org/fhir/patient.html
// Satu Sehat: https://fhir.kemkes.go.id/r4/StructureDefinition/Patient
// ─────────────────────────────────────────────

export type PatientGender = "male" | "female" | "other" | "unknown";
export type PatientNameUse = "official" | "usual" | "nickname" | "anonymous" | "old" | "maiden";
export type PatientAddressUse = "home" | "work" | "temp" | "old" | "billing";

export interface PatientName {
  use?: PatientNameUse;
  text: string;
}

/**
 * Extension administrativeCode khusus Satu Sehat.
 * Berisi kode wilayah administratif Indonesia (BPS/Kemendagri).
 */
export interface PatientAdministrativeCode {
  url: "https://fhir.kemkes.go.id/r4/StructureDefinition/administrativeCode";
  extension: Array<{
    url: "province" | "city" | "district" | "village" | "rw" | "rt";
    valueCode: string;
  }>;
}

export interface PatientAddress {
  use?: PatientAddressUse;
  /** Array baris alamat (biasanya 1 baris) */
  line?: string[];
  city?: string;
  postalCode?: string;
  /** Kode negara ISO 3166 — "ID" untuk Indonesia */
  country?: string;
  extension?: PatientAdministrativeCode[];
}

/** Satu kontak darurat / keluarga pasien */
export interface PatientContact {
  relationship?: Array<{
    coding: Array<{ system: string; code: string }>;
  }>;
  name?: { use?: string; text: string };
  telecom?: Array<{
    system: "phone" | "fax" | "email" | "sms" | "other";
    value: string;
    use?: "home" | "work" | "temp" | "old" | "mobile";
  }>;
}

/** Bahasa komunikasi pasien */
export interface PatientCommunication {
  language: FhirCodeableConcept;
  preferred?: boolean;
}

/**
 * Payload Patient yang dikirim ke Satu Sehat.
 * Sesuai FHIR R4 + profil Satu Sehat.
 * Field opsional ditandai "?".
 */
export interface PatientPayload {
  resourceType: "Patient";
  id?: string;
  /** Profile URL Satu Sehat — disertakan saat POST */
  meta?: { profile: string[] };
  /** Identifier: NIK (wajib untuk registrasi awal) + opsional lainnya */
  identifier?: FhirIdentifier[];
  active?: boolean;
  name?: PatientName[];
  gender?: PatientGender;
  /** Format: YYYY-MM-DD */
  birthDate?: string;
  deceasedBoolean?: boolean;
  /** Nomor HP (SIMGOS: system phone, use mobile). */
  telecom?: FhirContactPoint[];
  address?: PatientAddress[];
  maritalStatus?: FhirCodeableConcept;
  /** 0 = bukan kembar; ≥1 = nomor urut kelahiran kembar */
  multipleBirthInteger?: number;
  contact?: PatientContact[];
  communication?: PatientCommunication[];
}

// ─────────────────────────────────────────────
// ServiceRequest
// Ref: https://www.hl7.org/fhir/servicerequest.html
// Permintaan lab, radiologi, jadwal kontrol, EKG, dan rawat inap (SPRI).
// ─────────────────────────────────────────────

export type ServiceRequestStatus =
  | "draft"
  | "active"
  | "on-hold"
  | "revoked"
  | "completed"
  | "entered-in-error"
  | "unknown";

export type ServiceRequestIntent =
  | "proposal"
  | "plan"
  | "directive"
  | "order"
  | "original-order"
  | "reflex-order"
  | "filler-order"
  | "instance-order"
  | "option";

export type ServiceRequestPriority = "routine" | "urgent" | "asap" | "stat";

/**
 * Satu entri orderDetail. Coding bisa parsial: modalitas DICOM punya code
 * tanpa display, AE title punya display tanpa code; rencana tindakan SPRI
 * hanya `text`.
 */
export interface ServiceRequestOrderDetail {
  coding?: Array<{ system?: string; code?: string; display?: string }>;
  text?: string;
}

/** CodeableConcept yang boleh hanya berisi teks (mis. alasan lab SIMGOS). */
export interface ServiceRequestConcept {
  coding?: FhirCoding[];
  text?: string;
}

/**
 * Payload ServiceRequest yang dikirim ke Satu Sehat. Field opsional ditandai "?".
 * Pelaksana (performer) wajib di Satu Sehat (Rule 10377) walau opsional di FHIR.
 */
export interface ServiceRequestPayload {
  resourceType: "ServiceRequest";
  /** ID resource — wajib untuk PUT (sama dengan ID di URL). */
  id?: string;
  /**
   * [0] No. permintaan (sys-ids.kemkes.go.id/servicerequest/{Org_id}, official);
   * radiologi menambah ACSN (use usual, type ACSN, sys-ids.kemkes.go.id/acsn/{Org_id}).
   */
  identifier?: FhirIdentifier[];
  status: ServiceRequestStatus;
  intent: ServiceRequestIntent;
  priority?: ServiceRequestPriority;
  /** Lab/Radiologi/Kontrol: SNOMED CT; EKG & SPRI: terminology.kemkes.go.id. */
  category?: { coding: FhirCoding[]; text?: string }[];
  /** Lab/Radiologi: LOINC (+ KPTL); Kontrol: SNOMED; EKG: ICD-9-CM + KPTL; SPRI: kemkes `spri`. */
  code: FhirCodeableConcept;
  /** Radiologi: modalitas DICOM + AE title; SPRI: rencana tindakan (`text`). */
  orderDetail?: ServiceRequestOrderDetail[];
  subject: FhirReference;
  encounter?: FhirReference;
  /** Waktu pemeriksaan / tanggal kontrol. */
  occurrenceDateTime?: string;
  /** SPRI: rencana masuk rawat inap (`start`). */
  occurrencePeriod?: { start?: string; end?: string };
  /** Waktu order dibuat. */
  authoredOn?: string;
  requester?: FhirReference;
  /** Practitioner dan/atau Organization pelaksana. */
  performer?: FhirReference[];
  /** Kontrol: lokasi (Location) tempat kontrol. */
  locationReference?: FhirReference[];
  reasonCode?: ServiceRequestConcept[];
  /** SPRI: Condition yang mendasari. */
  reasonReference?: FhirReference[];
  bodySite?: { coding: FhirCoding[] }[];
  supportingInfo?: FhirReference[];
  note?: { text: string }[];
  /** Kontrol: instruksi untuk pasien. */
  patientInstruction?: string;
}

// ─────────────────────────────────────────────
// Organization
// Ref: https://www.hl7.org/fhir/organization.html
// ─────────────────────────────────────────────

export interface OrganizationTelecom {
  system: "phone" | "email" | "url";
  value: string;
  use: "work" | "home" | "temp" | "old" | "mobile";
}

export interface OrganizationAddressExtensionItem {
  url: string;
  valueCode: string;
}

export interface OrganizationAddress {
  use: "work" | "home" | "temp" | "old";
  type: "postal" | "physical" | "both";
  line: string[];
  city: string;
  postalCode: string;
  country: string;
  extension: {
    url: "https://fhir.kemkes.go.id/r4/StructureDefinition/administrativeCode";
    extension: OrganizationAddressExtensionItem[];
  }[];
}

export interface OrganizationPayload {
  resourceType: "Organization";
  id?: string;
  active: boolean;
  identifier: { use: string; system: string; value: string }[];
  type: { coding: FhirCoding[] }[];
  name: string;
  telecom?: OrganizationTelecom[];
  address?: OrganizationAddress[];
  partOf?: FhirReference;
}

/**
 * Composition (Resume Medis / discharge summary). Dokumen FHIR yang kompleks &
 * bervariasi (section bertingkat, attester, custodian, dst.); payload di aplikasi
 * ini datang dari autofill panel SIMGOS / Raw JSON, jadi tipe dibuat permisif —
 * hanya `resourceType` yang dipatok.
 */
export interface CompositionPayload {
  resourceType: "Composition";
  id?: string;
  [key: string]: unknown;
}

/**
 * Kode jawaban valueCoding untuk Q0007.
 * Digunakan untuk pertanyaan dengan pilihan "Sesuai" atau "Tidak Sesuai".
 */
export const QUESTIONNAIRE_CODING_ANSWERS = {
  SESUAI: {
    system: "http://terminology.kemkes.go.id/CodeSystem/clinical-term",
    code: "OV000052",
    display: "Sesuai",
  },
  TIDAK_SESUAI: {
    system: "http://terminology.kemkes.go.id/CodeSystem/clinical-term",
    code: "OV000053",
    display: "Tidak Sesuai",
  },
} as const;
