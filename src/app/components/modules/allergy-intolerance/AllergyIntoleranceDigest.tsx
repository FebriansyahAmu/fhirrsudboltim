"use client";

import { TriangleAlertIcon } from "lucide-react";
import {
  DigestCard,
  DigestProblem,
  digestStr as str,
  firstCoding,
  fmtDigestTime,
  isDigestObj as isObj,
  refOf,
  useJsonDigest,
  type DigestObj as Obj,
} from "@/app/components/modules/form/DigestCard";
import {
  KFA_SYSTEM,
  NO_KNOWN_ALLERGY_CODES,
  SNOMED_SYSTEM,
  categoryMeta,
  clinicalMeta,
  verificationMeta,
} from "./allergy-intolerance-options";

export interface AllergyIntoleranceDigestData {
  title: string;
  code: string | null;
  category: string | null;
  clinical: string | null;
  verification: string | null;
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

/** Ringkasan AllergyIntolerance + peringatan yang membuat kiriman ditolak / janggal. */
export function digestAllergyIntolerance(p: Obj): AllergyIntoleranceDigestData {
  const coding = firstCoding(p.code);
  const codeValue = str(coding?.code);
  const system = str(coding?.system);
  const display = str(coding?.display);
  const text = isObj(p.code) ? str(p.code.text) : null;
  const title = display ?? text ?? "Alergen belum diisi";

  const patient = refOf(p.patient);
  const patientName = isObj(p.patient) ? str(p.patient.display) : null;
  const encounter = refOf(p.encounter);
  const recorder = refOf(p.recorder);
  const recorderName = isObj(p.recorder) ? str(p.recorder.display) : null;
  const clinical = str(firstCoding(p.clinicalStatus)?.code);
  const verification = str(firstCoding(p.verificationStatus)?.code);
  const recorded = str(p.recordedDate);

  const categories = Array.isArray(p.category) ? p.category : null;
  const category = categories ? (str(categories[0]) ?? null) : null;

  const warnings: string[] = [];
  const notes: string[] = [];

  if (!patient) warnings.push("Tanpa pasien (patient).");
  if (!encounter) warnings.push("Tanpa Encounter — ditolak Satu Sehat (Rule 10374).");
  if (p.category !== undefined && !categories) warnings.push("category harus array, mis. [\"food\"].");
  else if (!category) warnings.push("Tanpa kategori — ditolak Satu Sehat (Rule 10075).");
  else if (!categoryMeta(category)) warnings.push(`Kategori “${category}” tidak dikenal FHIR R4.`);
  if (!codeValue) warnings.push("Tanpa kode alergen (code.coding).");
  else if (!system) warnings.push("Kode alergen tanpa sistem (SNOMED CT / KFA).");
  if (system === KFA_SYSTEM && category && category !== "medication") {
    warnings.push("Kode KFA (obat) dengan kategori selain Obat — periksa kembali.");
  }
  if (category === "medication" && system === SNOMED_SYSTEM && !NO_KNOWN_ALLERGY_CODES.includes(codeValue ?? "")) {
    notes.push("Alergi obat dengan kode SNOMED — SIMGOS memakai KFA untuk obat.");
  }
  if (!verification) warnings.push("Status verifikasi belum diisi.");
  else if (!verificationMeta(verification)) warnings.push(`Status verifikasi “${verification}” tidak dikenal.`);
  // Invarian FHIR ait-1 / ait-2.
  if (verification === "entered-in-error" && isObj(p.clinicalStatus)) {
    warnings.push("Salah input tidak boleh membawa status klinis (ait-2) — hapus clinicalStatus.");
  } else if (verification !== "entered-in-error" && !clinical) {
    warnings.push("Status klinis wajib kecuali verifikasi Salah input (ait-1).");
  }
  if (!recorded) warnings.push("Tanpa waktu dicatat (recordedDate).");
  if (!recorder) warnings.push("Tanpa pencatat (recorder Practitioner).");
  else if (!recorder.startsWith("Practitioner/")) notes.push("Pencatat bukan Practitioner — SIMGOS selalu Practitioner.");
  if (p.identifier !== undefined && !Array.isArray(p.identifier)) {
    warnings.push("identifier harus array — objek ditolak “expected array” (panel membungkusnya otomatis).");
  }

  if (codeValue && NO_KNOWN_ALLERGY_CODES.includes(codeValue)) {
    notes.push(
      clinical === "active"
        ? "“Tidak ada alergi” dicatat sebagai alergi aktif — pola SIMGOS (92% data), tetap diterima Satu Sehat."
        : "Pernyataan “tidak ada alergi”.",
    );
  }
  if (!text) notes.push("Tanpa keterangan (code.text) — opsional.");

  const identifier = Array.isArray(p.identifier) ? p.identifier.find(isObj) : isObj(p.identifier) ? p.identifier : null;
  return {
    title,
    code: codeValue ? `${system === KFA_SYSTEM ? "KFA" : system === SNOMED_SYSTEM ? "SNOMED" : "Kode"} ${codeValue}` : null,
    category: categoryMeta(category)?.label ?? category,
    clinical,
    verification,
    meta: [
      ["Pasien", patientName ? `${patientName} (${patient ?? "—"})` : patient],
      ["Encounter", encounter],
      ["Dicatat", fmtDigestTime(recorded)],
      ["Pencatat", recorderName ? `${recorderName} (${recorder ?? "—"})` : recorder],
      ["Keterangan", text],
      ["Identifier", identifier ? str(identifier.value) : null],
    ],
    warnings,
    notes,
  };
}

export function useAllergyIntoleranceDigest(json: string) {
  return useJsonDigest(json, "AllergyIntolerance", digestAllergyIntolerance);
}

/** Kartu ringkasan AllergyIntolerance: alergen, kategori, status, pasien, pencatatan, peringatan. */
export function AllergyIntoleranceDigest({
  digest,
  problem,
  className,
}: {
  digest: AllergyIntoleranceDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const clinical = clinicalMeta(digest.clinical);
  const verification = verificationMeta(digest.verification);
  const ClinicalIcon = clinical?.icon;
  const VerificationIcon = verification?.icon;
  return (
    <DigestCard
      label="Ringkasan alergi"
      icon={TriangleAlertIcon}
      title={digest.title}
      code={digest.code ?? undefined}
      badge={digest.category ?? undefined}
      className={className}
      aside={
        <div className="space-y-0.5">
          <p className="inline-flex items-center gap-1 text-sm font-medium">
            {ClinicalIcon && <ClinicalIcon aria-hidden className="size-3.5 text-muted-foreground" />}
            {digest.clinical ? (clinical?.label ?? digest.clinical) : "Tanpa status klinis"}
          </p>
          <p className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
            {VerificationIcon && <VerificationIcon aria-hidden className="size-3.5" />}
            {digest.verification ? (verification?.label ?? digest.verification) : "Tanpa verifikasi"}
          </p>
        </div>
      }
      meta={digest.meta}
      warnings={digest.warnings}
      notes={digest.notes}
    />
  );
}
