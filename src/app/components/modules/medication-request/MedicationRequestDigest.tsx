"use client";

import { CalendarClockIcon, MessageSquareTextIcon, PackageIcon, ReceiptTextIcon } from "lucide-react";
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
  categoryMeta,
  courseMeta,
  priorityMeta,
  quantityText,
  routeOf,
  statusMeta,
  timingText,
} from "./medication-request-options";

export interface DosageSummary {
  /** "Oral" / null. */
  route: string | null;
  /** "3 × sehari" / null. */
  timing: string | null;
  /** "1 Tablet" / null. */
  dose: string | null;
  text: string | null;
  patientInstruction: string | null;
}

export interface MedicationRequestDigestData {
  title: string;
  medicationRef: string | null;
  status: string | null;
  category: string | null;
  dosage: DosageSummary | null;
  /** "15 Tablet · untuk 5 hari" / null. */
  dispense: string | null;
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Quantity → "1 Tablet"; masalah bila nilai/satuan/sistem tidak lengkap. */
export function quantityOf(q: unknown): { text: string | null; problem: boolean; noSystem: boolean } {
  if (!isObj(q)) return { text: null, problem: false, noSystem: false };
  const value = num(q.value);
  const code = str(q.code) ?? str(q.unit);
  const text = value !== null ? quantityText(value, code) : null;
  const noSystem = !str(q.system);
  return { text, problem: value === null || value <= 0 || !str(q.code) || noSystem, noSystem };
}

/** dosageInstruction[0] → ringkasan terbaca + masalah (dipakai resep & penyerahan). */
export function dosageOf(d: Obj, opts: { doseRule?: string } = {}): { summary: DosageSummary; problems: string[] } {
  const problems: string[] = [];
  const routeCoding = firstCoding(d.route);
  const routeCode = str(routeCoding?.code);
  const route = routeOf(routeCode)?.label ?? str(routeCoding?.display) ?? routeCode;
  if (routeCoding && (!routeCode || !str(routeCoding.system))) problems.push("Rute tanpa kode/sistem ATC.");

  let timing: string | null = null;
  const repeat = isObj(d.timing) && isObj(d.timing.repeat) ? d.timing.repeat : null;
  if (repeat) {
    const f = num(repeat.frequency);
    const p = num(repeat.period);
    const u = str(repeat.periodUnit);
    if (f === 0 || p === 0) problems.push("Jadwal berisi 0 — frekuensi & periode harus ≥ 1 (signa kosong di SIMGOS).");
    else if (f && p && u) timing = timingText(f, p, u);
    else problems.push("Jadwal (timing.repeat) belum lengkap — frekuensi, periode, dan satuannya wajib bersama.");
  }

  let dose: string | null = null;
  const dr = Array.isArray(d.doseAndRate) ? d.doseAndRate.find(isObj) : undefined;
  if (dr && dr.doseQuantity !== undefined) {
    const q = quantityOf(dr.doseQuantity);
    dose = q.text;
    if (q.noSystem && opts.doseRule) problems.push(`Satuan dosis tanpa sistem — Satu Sehat menolak (Rule ${opts.doseRule}).`);
    else if (q.problem) problems.push("Dosis tanpa nilai/satuan/sistem lengkap.");
  }

  return {
    summary: {
      route,
      timing,
      dose,
      text: str(d.text),
      patientInstruction: str(d.patientInstruction),
    },
    problems,
  };
}

/** Ringkasan MedicationRequest + peringatan yang membuat kiriman ditolak. */
export function digestMedicationRequest(p: Obj): MedicationRequestDigestData {
  const med = isObj(p.medicationReference) ? p.medicationReference : null;
  const medRef = refOf(med);
  const medCoding = firstCoding(p.medicationCodeableConcept);
  const title = str(med?.display) ?? str(medCoding?.display) ?? (medRef ? "Obat tanpa nama (display)" : "Obat belum dipilih");

  const subject = refOf(p.subject);
  const subjectName = isObj(p.subject) ? str(p.subject.display) : null;
  const encounter = refOf(p.encounter);
  const requester = refOf(p.requester);
  const requesterName = isObj(p.requester) ? str(p.requester.display) : null;
  const status = str(p.status);
  const categoryCode = str(firstCoding(Array.isArray(p.category) ? p.category.find(isObj) : undefined)?.code);
  const courseCode = str(firstCoding(p.courseOfTherapyType)?.code);
  const reason = firstCoding(Array.isArray(p.reasonCode) ? p.reasonCode.find(isObj) : undefined);
  const identifiers = Array.isArray(p.identifier) ? p.identifier.filter(isObj) : [];
  const prescriptionNo = str(identifiers.find((i) => (str(i.system) ?? "").includes("/prescription/"))?.value);

  const warnings: string[] = [];
  const notes: string[] = [];

  if (!subject) warnings.push("Tanpa pasien (subject) — Satu Sehat menolak (Rule 10136).");
  if (!medRef && !medCoding) warnings.push("Tanpa obat (medicationReference) — isi ID Medication yang sudah terkirim.");
  else if (medRef && !medRef.startsWith("Medication/")) warnings.push("medicationReference harus merujuk Medication/{id}.");
  if (!encounter) warnings.push("Tanpa Encounter — resep harus terikat kunjungan.");
  if (!requester) warnings.push("Tanpa dokter peresep (requester) — SIMGOS menahan resep seperti ini.");
  if (!status) warnings.push("Status belum diisi.");
  if (!str(p.intent)) warnings.push("Intent belum diisi.");
  if (identifiers.some((i) => !str(i.system))) warnings.push("Identifier tanpa sistem.");

  const dosages = Array.isArray(p.dosageInstruction) ? p.dosageInstruction.filter(isObj) : [];
  const first = dosages[0] ? dosageOf(dosages[0]) : null;
  if (first) warnings.push(...first.problems);

  let dispense: string | null = null;
  const dreq = isObj(p.dispenseRequest) ? p.dispenseRequest : null;
  if (dreq) {
    const q = dreq.quantity !== undefined ? quantityOf(dreq.quantity) : null;
    if (q?.problem) warnings.push("Jumlah diserahkan tanpa nilai/satuan/sistem lengkap.");
    const days = isObj(dreq.expectedSupplyDuration) ? num(dreq.expectedSupplyDuration.value) : null;
    dispense = [q?.text, days ? `untuk ${days.toLocaleString("id-ID")} hari` : null].filter(Boolean).join(" · ") || null;
  }

  if (!first) notes.push("Tanpa aturan pakai (dosageInstruction).");
  else {
    if (!first.summary.text && !first.summary.patientInstruction) {
      notes.push("Aturan pakai tanpa teks — ±60% resep SIMGOS juga kosong; apoteker & pasien tidak mendapat petunjuk.");
    }
    if (!first.summary.timing && !first.summary.dose) {
      notes.push("Tanpa jadwal & dosis terstruktur (gaya SIMGOS) — diterima, tetapi kurang informatif.");
    }
  }

  return {
    title,
    medicationRef: medRef,
    status,
    category: categoryMeta(categoryCode)?.label ?? categoryCode,
    dosage: first?.summary ?? null,
    dispense,
    meta: [
      ["Pasien", subjectName ? `${subjectName} (${subject ?? "—"})` : subject],
      ["Encounter", encounter],
      ["Dokter", requesterName ?? requester],
      ["Waktu resep", fmtDigestTime(str(p.authoredOn))],
      ["No. resep", prescriptionNo],
      ["Prioritas", priorityMeta(str(p.priority))?.label ?? str(p.priority)],
      ["Terapi", courseCode ? (courseMeta(courseCode)?.label ?? courseCode) : null],
      ["Alasan", reason ? [str(reason.code), str(reason.display)].filter(Boolean).join(" · ") : null],
    ],
    warnings,
    notes,
  };
}

export function useMedicationRequestDigest(json: string) {
  return useJsonDigest(json, "MedicationRequest", digestMedicationRequest);
}

/** Aturan pakai dalam satu baris terbaca + teks petunjuk + jumlah serah. */
export function DosageBlock({
  dosage,
  dispense,
  dispenseLabel = "Diserahkan",
}: {
  dosage: DosageSummary | null;
  dispense: string | null;
  dispenseLabel?: string;
}) {
  if (!dosage && !dispense) return null;
  const parts = dosage ? [dosage.timing, dosage.dose, dosage.route].filter(Boolean) : [];
  return (
    <div className="mt-3 space-y-1.5 rounded-md bg-card px-3 py-2.5 text-xs ring-1 ring-foreground/5 dark:bg-input/30">
      {dosage && (
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <CalendarClockIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="sr-only">Aturan pakai: </span>
          {parts.length > 0 ? (
            <span className="font-medium">{parts.join(" · ")}</span>
          ) : (
            <span className="text-muted-foreground">Tanpa jadwal, dosis, dan rute</span>
          )}
        </p>
      )}
      {dosage?.text && (
        <p className="flex items-start gap-1.5 text-pretty">
          <MessageSquareTextIcon aria-hidden className="mt-px size-3.5 shrink-0 text-muted-foreground" />
          <span>
            <span className="text-muted-foreground">Teks: </span>
            {dosage.text}
          </span>
        </p>
      )}
      {dosage?.patientInstruction && dosage.patientInstruction !== dosage.text && (
        <p className="pl-5 text-pretty text-muted-foreground">Untuk pasien: {dosage.patientInstruction}</p>
      )}
      {dispense && (
        <p className="flex items-center gap-1.5">
          <PackageIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span>
            <span className="text-muted-foreground">{dispenseLabel}: </span>
            <span className="tabular-nums">{dispense}</span>
          </span>
        </p>
      )}
    </div>
  );
}

/** Kartu ringkasan MedicationRequest: obat, aturan pakai, pasien, dokter, peringatan. */
export function MedicationRequestDigest({
  digest,
  problem,
  className,
}: {
  digest: MedicationRequestDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = statusMeta(digest.status);
  const StatusIcon = status?.icon;
  return (
    <DigestCard
      label="Ringkasan resep"
      icon={ReceiptTextIcon}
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
      <DosageBlock dosage={digest.dosage} dispense={digest.dispense} />
    </DigestCard>
  );
}
