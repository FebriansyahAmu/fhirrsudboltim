"use client";

import { PackageCheckIcon } from "lucide-react";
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
  quantityOf,
  type DosageSummary,
} from "@/app/components/modules/medication-request/MedicationRequestDigest";
import { dispenseCategoryMeta, dispenseStatusMeta } from "./medication-dispense-options";

export interface MedicationDispenseDigestData {
  title: string;
  medicationRef: string | null;
  status: string | null;
  category: string | null;
  dosage: DosageSummary | null;
  /** "15 Tablet · untuk 5 hari" / null. */
  quantity: string | null;
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Ringkasan MedicationDispense + peringatan yang membuat kiriman ditolak. */
export function digestMedicationDispense(p: Obj): MedicationDispenseDigestData {
  const med = isObj(p.medicationReference) ? p.medicationReference : null;
  const medRef = refOf(med);
  const title = str(med?.display) ?? (medRef ? "Obat tanpa nama (display)" : "Obat belum dipilih");

  const subject = refOf(p.subject);
  const subjectName = isObj(p.subject) ? str(p.subject.display) : null;
  const context = refOf(p.context);
  const auths = Array.isArray(p.authorizingPrescription) ? p.authorizingPrescription.filter(isObj) : [];
  const auth = refOf(auths[0]);
  const performers = Array.isArray(p.performer) ? p.performer.filter(isObj) : [];
  const actor = isObj(performers[0]?.actor) ? performers[0].actor : null;
  const performer = refOf(actor);
  const performerName = str(actor?.display);
  const location = isObj(p.location) ? p.location : null;
  const status = str(p.status);
  const categoryCode = str(firstCoding(p.category)?.code);
  const identifiers = Array.isArray(p.identifier) ? p.identifier.filter(isObj) : [];
  const prescriptionNo = str(identifiers.find((i) => (str(i.system) ?? "").includes("/prescription/"))?.value);
  const prepared = str(p.whenPrepared);
  const handed = str(p.whenHandedOver);

  const warnings: string[] = [];
  const notes: string[] = [];

  if (!subject) warnings.push("Tanpa pasien (subject).");
  if (!medRef) warnings.push("Tanpa obat (medicationReference) — isi ID Medication yang sudah terkirim.");
  else if (!medRef.startsWith("Medication/")) warnings.push("medicationReference harus merujuk Medication/{id}.");
  if (!context) warnings.push("Tanpa Encounter (context) — penyerahan harus terikat kunjungan.");
  if (!auth) warnings.push("Tanpa resep (authorizingPrescription) — Satu Sehat menolak (Rule 10393).");
  else if (!auth.startsWith("MedicationRequest/")) warnings.push("authorizingPrescription harus merujuk MedicationRequest/{id}.");
  if (!performer) warnings.push("Tanpa apoteker (performer) — SIMGOS menahan penyerahan seperti ini.");
  if (!status) warnings.push("Status belum diisi.");
  if (identifiers.some((i) => !str(i.system))) warnings.push("Identifier tanpa sistem.");

  let quantity: string | null = null;
  if (p.quantity !== undefined && p.quantity !== null) {
    const q = quantityOf(p.quantity);
    if (q.noSystem) warnings.push("Satuan jumlah tanpa sistem — Satu Sehat menolak (Rule 10050).");
    else if (q.problem) warnings.push("Jumlah tanpa nilai/satuan lengkap.");
    const days = isObj(p.daysSupply) ? num(p.daysSupply.value) : null;
    quantity = [q.text, days ? `untuk ${days.toLocaleString("id-ID")} hari` : null].filter(Boolean).join(" · ") || null;
  } else {
    notes.push("Tanpa jumlah diserahkan (quantity).");
  }

  const dosages = Array.isArray(p.dosageInstruction) ? p.dosageInstruction.filter(isObj) : [];
  const first = dosages[0] ? dosageOf(dosages[0], { doseRule: "10357" }) : null;
  if (first) warnings.push(...first.problems);

  if (prepared && handed) {
    const a = Date.parse(prepared);
    const b = Date.parse(handed);
    if (Number.isFinite(a) && Number.isFinite(b) && b < a) warnings.push("Waktu diserahkan lebih awal dari waktu disiapkan.");
  }

  if (!first) notes.push("Tanpa aturan pakai (dosageInstruction).");
  else if (!first.summary.text && !first.summary.patientInstruction) {
    notes.push("Aturan pakai tanpa teks — ±61% penyerahan SIMGOS juga kosong; pasien tidak mendapat petunjuk tertulis.");
  }

  const handedLabel = fmtDigestTime(handed);
  return {
    title,
    medicationRef: medRef,
    status,
    category: dispenseCategoryMeta(categoryCode)?.label ?? categoryCode,
    dosage: first?.summary ?? null,
    quantity,
    meta: [
      ["Pasien", subjectName ? `${subjectName} (${subject ?? "—"})` : subject],
      ["Encounter", context],
      ["Resep", auth],
      ["Apoteker", performerName ?? performer],
      ["Lokasi", str(location?.display) ?? refOf(location)],
      ["Disiapkan", fmtDigestTime(prepared)],
      ["Diserahkan", handed && handed === prepared ? `${handedLabel ?? handed} (sama)` : handedLabel],
      ["No. resep", prescriptionNo],
    ],
    warnings,
    notes,
  };
}

export function useMedicationDispenseDigest(json: string) {
  return useJsonDigest(json, "MedicationDispense", digestMedicationDispense);
}

/** Kartu ringkasan MedicationDispense: obat, jumlah, aturan pakai, apoteker, resep, peringatan. */
export function MedicationDispenseDigest({
  digest,
  problem,
  className,
}: {
  digest: MedicationDispenseDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = dispenseStatusMeta(digest.status);
  const StatusIcon = status?.icon;
  return (
    <DigestCard
      label="Ringkasan penyerahan"
      icon={PackageCheckIcon}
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
      <DosageBlock dosage={digest.dosage} dispense={digest.quantity} dispenseLabel="Jumlah" />
    </DigestCard>
  );
}
