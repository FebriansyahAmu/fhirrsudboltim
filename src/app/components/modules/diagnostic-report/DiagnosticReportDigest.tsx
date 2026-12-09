"use client";

import { FileChartColumnIcon } from "lucide-react";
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
import { LOINC_REGEX } from "@/app/lib/schemas/diagnostic-report.schema";
import { CATEGORY_SYSTEM, LOINC_SYSTEM, categoryMeta, statusMeta } from "./diagnostic-report-options";

export interface DiagnosticReportDigestData {
  title: string;
  code: string | null;
  category: string | null;
  status: string | null;
  results: number;
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

const refsOf = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => refOf(x)).filter((x): x is string => !!x) : [];

/** Ringkasan DiagnosticReport + peringatan yang membuat kiriman ditolak / janggal. */
export function digestDiagnosticReport(p: Obj): DiagnosticReportDigestData {
  const coding = firstCoding(p.code);
  const code = str(coding?.code);
  const system = str(coding?.system);
  const display = str(coding?.display);
  const title = display ?? (isObj(p.code) ? str(p.code.text) : null) ?? "Pemeriksaan belum diisi";

  const categories = Array.isArray(p.category) ? p.category : null;
  const catCoding = categories ? firstCoding(categories[0]) : null;
  const category = str(catCoding?.code);
  const status = str(p.status);

  const subject = refOf(p.subject);
  const subjectName = isObj(p.subject) ? str(p.subject.display) : null;
  const encounter = refOf(p.encounter);
  const results = refsOf(p.result);
  const performers = Array.isArray(p.performer) ? p.performer.filter(isObj) : [];
  const performerRefs = refsOf(p.performer);
  const doctor = performers.find((x) => str(x.reference)?.startsWith("Practitioner/"));
  const basedOn = refsOf(p.basedOn);
  const specimen = refsOf(p.specimen);
  const effective = str(p.effectiveDateTime);
  const issued = str(p.issued);
  const conclusion = str(p.conclusion);

  const warnings: string[] = [];
  const notes: string[] = [];

  if (!status) warnings.push("Status laporan belum diisi.");
  else if (!statusMeta(status)) warnings.push(`Status “${status}” tidak dikenal FHIR R4.`);
  if (p.category !== undefined && !categories) warnings.push("category harus array CodeableConcept.");
  else if (!category) warnings.push("Tanpa kategori pemeriksaan (category v2-0074).");
  else if (catCoding && str(catCoding.system) !== CATEGORY_SYSTEM) notes.push("Sistem kategori bukan v2-0074 — SIMGOS selalu v2-0074.");
  if (!code) warnings.push("Tanpa kode pemeriksaan (code.coding).");
  else if (system !== LOINC_SYSTEM) notes.push("Kode pemeriksaan bukan LOINC — SIMGOS selalu LOINC.");
  else if (!LOINC_REGEX.test(code)) warnings.push(`Kode “${code}” bukan format LOINC (angka-digit).`);
  if (!subject) warnings.push("Tanpa pasien (subject).");
  if (!encounter) warnings.push("Tanpa Encounter — laporan lab selalu dalam satu kunjungan.");
  if (!performerRefs.length) warnings.push("Tanpa pelaksana — ditolak Satu Sehat (Rule 10384).");
  else if (!doctor) notes.push("Pelaksana tanpa dokter (Practitioner) — SIMGOS mengirim Organization + dokter.");
  if (!results.length) warnings.push("Tanpa hasil (result) — laporan lab merangkum Observation yang sudah terkirim.");
  else if (results.some((r) => !r.startsWith("Observation/"))) warnings.push("result hanya boleh merujuk Observation.");
  if (!effective) warnings.push("Tanpa waktu pemeriksaan (effectiveDateTime).");
  if (!issued) warnings.push("Tanpa waktu terbit (issued).");
  else if (effective && Date.parse(issued) < Date.parse(effective)) warnings.push("Waktu terbit lebih awal dari waktu pemeriksaan.");
  if (!basedOn.length) notes.push("Tanpa ServiceRequest (basedOn) — SIMGOS selalu menautkannya.");
  if (!specimen.length) notes.push("Tanpa Specimen — SIMGOS selalu menautkannya.");
  if (status === "entered-in-error" || status === "cancelled") notes.push("Laporan batal / salah input — tidak dihitung sebagai hasil.");
  if (!conclusion) notes.push("Tanpa kesimpulan (conclusion) — opsional.");
  if (p.identifier !== undefined && !Array.isArray(p.identifier)) warnings.push("identifier harus array.");

  const identifier = Array.isArray(p.identifier) ? p.identifier.find(isObj) : isObj(p.identifier) ? p.identifier : null;
  return {
    title,
    code: code ? `LOINC ${code}` : null,
    category: categoryMeta(category)?.label ?? category,
    status,
    results: results.length,
    meta: [
      ["Pasien", subjectName ? `${subjectName} (${subject ?? "—"})` : subject],
      ["Encounter", encounter],
      ["Hasil", results.length ? `${results.length} Observation` : null],
      ["Pelaksana", doctor ? (str(doctor.display) ?? str(doctor.reference)) : (performerRefs[0] ?? null)],
      ["Pemeriksaan", fmtDigestTime(effective)],
      ["Terbit", issued && issued !== effective ? fmtDigestTime(issued) : issued ? "sama dengan pemeriksaan" : null],
      ["ServiceRequest", basedOn[0] ?? null],
      ["Specimen", specimen[0] ?? null],
      ["Kesimpulan", conclusion],
      ["Identifier", identifier ? str(identifier.value) : null],
    ],
    warnings,
    notes,
  };
}

export function useDiagnosticReportDigest(json: string) {
  return useJsonDigest(json, "DiagnosticReport", digestDiagnosticReport);
}

/** Kartu ringkasan DiagnosticReport: pemeriksaan, kategori, status, hasil, rujukan, peringatan. */
export function DiagnosticReportDigest({
  digest,
  problem,
  className,
}: {
  digest: DiagnosticReportDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = statusMeta(digest.status);
  const StatusIcon = status?.icon;
  return (
    <DigestCard
      label="Ringkasan laporan"
      icon={FileChartColumnIcon}
      title={digest.title}
      code={digest.code ?? undefined}
      badge={digest.category ?? undefined}
      className={className}
      aside={
        <div className="space-y-0.5">
          <p className="inline-flex items-center gap-1 text-sm font-medium">
            {StatusIcon && <StatusIcon aria-hidden className="size-3.5 text-muted-foreground" />}
            {digest.status ? (status?.label ?? digest.status) : "Tanpa status"}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {digest.results ? `${digest.results} hasil` : "Tanpa hasil"}
          </p>
        </div>
      }
      meta={digest.meta}
      warnings={digest.warnings}
      notes={digest.notes}
    />
  );
}
