"use client";

import { NotebookPenIcon } from "lucide-react";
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
  DosageBlock,
  dosageOf,
  type DosageSummary,
} from "@/app/components/modules/medication-request/MedicationRequestDigest";
import { statementCategoryMeta, statementStatusMeta } from "./medication-statement-options";

export interface MedicationStatementDigestData {
  title: string;
  medicationRef: string | null;
  status: string | null;
  category: string | null;
  dosage: DosageSummary | null;
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

/** Ringkasan MedicationStatement + peringatan yang membuat kiriman ditolak / janggal. */
export function digestMedicationStatement(p: Obj): MedicationStatementDigestData {
  const med = isObj(p.medicationReference) ? p.medicationReference : null;
  const medRef = refOf(med);
  const title = str(med?.display) ?? (medRef ? "Obat tanpa nama (display)" : "Obat belum dipilih");

  const subject = refOf(p.subject);
  const subjectName = isObj(p.subject) ? str(p.subject.display) : null;
  const context = refOf(p.context);
  const source = refOf(p.informationSource);
  const status = str(p.status);
  const categoryCode = str(firstCoding(p.category)?.code);
  const effective = str(p.effectiveDateTime);
  const asserted = str(p.dateAsserted);

  const warnings: string[] = [];
  const notes: string[] = [];

  if (!subject) warnings.push("Tanpa pasien (subject).");
  if (!medRef) warnings.push("Tanpa obat (medicationReference) — isi ID Medication yang sudah terkirim.");
  else if (!medRef.startsWith("Medication/")) warnings.push("medicationReference harus merujuk Medication/{id}.");
  if (!context) warnings.push("Tanpa Encounter (context) — riwayat harus terikat kunjungan.");
  if (!status) warnings.push("Status belum diisi.");
  else if (!statementStatusMeta(status)) warnings.push(`Status “${status}” tidak dikenal FHIR R4.`);
  if (!effective && !isObj(p.effectivePeriod)) warnings.push("Tanpa waktu pakai (effectiveDateTime).");
  // Sumber = pasien tanpa ID sudah tercakup "Tanpa pasien" → jangan ganda.
  if (isObj(p.informationSource) && !source && subject) warnings.push("Sumber informasi tanpa rujukan.");

  if (effective && asserted) {
    const a = Date.parse(effective);
    const b = Date.parse(asserted);
    if (Number.isFinite(a) && Number.isFinite(b) && b < a && status !== "intended") {
      warnings.push("Waktu dicatat lebih awal dari waktu pakai — wajar hanya untuk status Akan dipakai.");
    }
  }

  const dosages = Array.isArray(p.dosage) ? p.dosage.filter(isObj) : [];
  const first = dosages[0] ? dosageOf(dosages[0]) : null;
  if (first) warnings.push(...first.problems);

  if (!first) notes.push("Tanpa aturan pakai (dosage).");
  else if (!first.summary.text && !first.summary.patientInstruction) {
    notes.push("Aturan pakai tanpa teks — ±60% riwayat SIMGOS juga kosong; tetap diterima.");
  }

  const assertedLabel = fmtDigestTime(asserted);
  const sourceLabel = !source ? null : source === subject ? "Pasien (sama dengan subject)" : source;
  return {
    title,
    medicationRef: medRef,
    status,
    category: statementCategoryMeta(categoryCode)?.label ?? categoryCode,
    dosage: first?.summary ?? null,
    meta: [
      ["Pasien", subjectName ? `${subjectName} (${subject ?? "—"})` : subject],
      ["Encounter", context],
      ["Dipakai", fmtDigestTime(effective)],
      ["Dicatat", asserted && asserted === effective ? `${assertedLabel ?? asserted} (sama)` : assertedLabel],
      ["Sumber", sourceLabel],
    ],
    warnings,
    notes,
  };
}

export function useMedicationStatementDigest(json: string) {
  return useJsonDigest(json, "MedicationStatement", digestMedicationStatement);
}

/** Kartu ringkasan MedicationStatement: obat, aturan pakai, pasien, waktu, sumber, peringatan. */
export function MedicationStatementDigest({
  digest,
  problem,
  className,
}: {
  digest: MedicationStatementDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = statementStatusMeta(digest.status);
  const StatusIcon = status?.icon;
  return (
    <DigestCard
      label="Ringkasan riwayat obat"
      icon={NotebookPenIcon}
      title={digest.title}
      code={digest.medicationRef ?? undefined}
      badge={digest.category ?? undefined}
      className={className}
      aside={
        <p className="inline-flex items-center gap-1 text-sm font-medium">
          {StatusIcon && <StatusIcon aria-hidden className="size-3.5 text-muted-foreground" />}
          {digest.status ? (status?.label ?? digest.status) : "Tanpa status"}
        </p>
      }
      meta={digest.meta}
      warnings={digest.warnings}
      notes={digest.notes}
    >
      <DosageBlock dosage={digest.dosage} dispense={null} />
    </DigestCard>
  );
}
