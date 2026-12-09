// lib/ihs/lab-performer-lead.ts
// Dokter PK penanggung jawab laboratorium — performer LEAD statis untuk
// ServiceRequest / Observation / DiagnosticReport lab. Modul tanpa akses DB →
// aman diimpor klien (templat form) maupun server (embed performer default).

/** Performer LEAD (dokter PK penanggung jawab) — SELALU statis, tak diganggu. */
export const DEFAULT_PERFORMER_LEAD = {
  display: "dr. ISWANTO KOROMPOT, Sp.PK",
  reference: "Practitioner/10012124306",
} as const;
