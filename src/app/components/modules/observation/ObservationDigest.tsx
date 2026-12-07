"use client";

import { ClipboardCheckIcon, GaugeIcon, type LucideIcon } from "lucide-react";
import {
  DigestCard,
  DigestProblem,
  digestStr as str,
  firstCoding,
  fmtDigestTime as fmtTime,
  isDigestObj as isObj,
  refOf,
  useJsonDigest,
  type DigestObj as Obj,
} from "@/app/components/modules/form/DigestCard";
import { cn } from "@/lib/utils";
import {
  CODE_SYSTEMS,
  STATUS_LABEL,
  categoryOf,
  fmtNumber,
  presetForCode,
} from "./observation-options";

type DigestValue =
  | { kind: "quantity"; number: string; unit: string; raw: number | null }
  | { kind: "text"; text: string };

export interface ObservationDigestData {
  title: string;
  codeLabel: string | null;
  categoryLabel: string | null;
  categoryIcon: LucideIcon | null;
  value: DigestValue | null;
  range: { low: number; high: number; unit: string; out: boolean } | null;
  status: string | null;
  effective: string | null;
  issued: string | null;
  subject: string | null;
  encounter: string | null;
  performers: number;
  warnings: string[];
}

/** Ringkasan Observation yang mudah dibaca + peringatan aturan Satu Sehat. */
export function digestObservation(p: Obj): ObservationDigestData {
  const coding = firstCoding(p.code);
  const system = str(coding?.system) ?? undefined;
  const code = str(coding?.code) ?? undefined;
  const preset = presetForCode(system, code);
  const sysLabel = Object.values(CODE_SYSTEMS).find((s) => s.uri === system)?.label ?? "Kode";
  const catCoding = Array.isArray(p.category) ? firstCoding(p.category.find(isObj)) : null;
  const category = categoryOf(str(catCoding?.code) ?? "");

  let value: DigestValue | null = null;
  if (isObj(p.valueQuantity)) {
    const q = p.valueQuantity;
    const raw = typeof q.value === "number" ? q.value : null;
    value = {
      kind: "quantity",
      number: raw !== null ? fmtNumber(raw) : String(q.value ?? "—"),
      // Kode UCUM lebih ringkas & baku (Cel, /min); teks satuan bila tidak ada.
      unit: str(q.code) ?? str(q.unit) ?? "",
      raw,
    };
  } else if (str(p.valueString)) {
    value = { kind: "text", text: str(p.valueString)! };
  } else if (isObj(p.valueCodeableConcept)) {
    const c = firstCoding(p.valueCodeableConcept);
    value = { kind: "text", text: str(c?.display) ?? str(p.valueCodeableConcept.text) ?? str(c?.code) ?? "—" };
  } else if (typeof p.valueBoolean === "boolean") {
    value = { kind: "text", text: p.valueBoolean ? "Ya" : "Tidak" };
  } else if (typeof p.valueInteger === "number") {
    value = { kind: "quantity", number: fmtNumber(p.valueInteger), unit: "", raw: p.valueInteger };
  } else if (Array.isArray(p.component) && p.component.length > 0) {
    value = { kind: "text", text: `${p.component.length} komponen` };
  }

  const range =
    preset?.range && value?.kind === "quantity" && value.raw !== null
      ? {
          low: preset.range[0],
          high: preset.range[1],
          unit: preset.ucum,
          out: value.raw < preset.range[0] || value.raw > preset.range[1],
        }
      : null;

  const effectiveRaw = str(p.effectiveDateTime) ?? (isObj(p.effectivePeriod) ? str(p.effectivePeriod.start) : null);
  const issuedRaw = str(p.issued);
  const subject = refOf(p.subject);
  const encounter = refOf(p.encounter);
  const performers = Array.isArray(p.performer) ? p.performer.length : 0;

  const warnings: string[] = [];
  if (!issuedRaw) warnings.push("issued kosong — Satu Sehat menolak tanpa waktu hasil (Rule 10296).");
  else if (effectiveRaw && Date.parse(issuedRaw) < Date.parse(effectiveRaw)) {
    warnings.push("issued lebih awal dari waktu periksa.");
  }
  if (!subject) warnings.push("Pasien (subject) belum diisi.");
  if (!encounter) warnings.push("Kunjungan (encounter) belum diisi.");
  if (!code) warnings.push("Kode observasi belum diisi.");
  if (!value && !isObj(p.dataAbsentReason)) warnings.push("Belum ada nilai hasil (value[x]).");

  return {
    title: preset?.label ?? str(coding?.display) ?? "Observasi",
    codeLabel: code ? `${sysLabel} ${code}` : null,
    categoryLabel: category?.label ?? str(catCoding?.display),
    categoryIcon: category?.icon ?? null,
    value,
    range,
    status: str(p.status),
    effective: fmtTime(effectiveRaw),
    issued: fmtTime(issuedRaw),
    subject,
    encounter,
    performers,
    warnings,
  };
}

/** Ringkasan JSON mentah: diurai tertunda agar mengetik tetap ringan. */
export function useObservationDigest(json: string) {
  return useJsonDigest(json, "Observation", digestObservation);
}

/**
 * Kartu ringkasan: nilai besar + satuan, kode, status, waktu, referensi, dan
 * peringatan yang membuat kiriman kemungkinan ditolak.
 */
export function ObservationDigest({
  digest,
  problem,
  className,
}: {
  digest: ObservationDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  return (
    <DigestCard
      label="Ringkasan observasi"
      icon={digest.categoryIcon ?? ClipboardCheckIcon}
      title={digest.title}
      code={digest.codeLabel}
      badge={digest.categoryLabel}
      className={className}
      aside={
        <>
          {digest.value?.kind === "quantity" ? (
            <p className="font-heading leading-none">
              <span className="text-2xl font-semibold">{digest.value.number}</span>
              {digest.value.unit && <span className="ml-1 text-sm text-muted-foreground">{digest.value.unit}</span>}
            </p>
          ) : digest.value ? (
            <p className="line-clamp-3 max-w-64 text-sm text-pretty">{digest.value.text}</p>
          ) : (
            <p className="text-sm text-muted-foreground">Belum ada nilai</p>
          )}
          {digest.range && (
            <p
              className={cn(
                "mt-1 inline-flex items-center gap-1 text-xs",
                digest.range.out ? "text-warning" : "text-muted-foreground",
              )}
            >
              <GaugeIcon aria-hidden className="size-3.5" />
              {digest.range.out ? "Di luar rentang umum" : "Rentang umum"} {fmtNumber(digest.range.low)}–
              {fmtNumber(digest.range.high)} {digest.range.unit}
            </p>
          )}
        </>
      }
      meta={[
        ["Status", digest.status ? (STATUS_LABEL[digest.status] ?? digest.status) : null],
        ["Waktu periksa", digest.effective],
        ["Waktu hasil", digest.issued],
        ["Pasien", digest.subject],
        ["Kunjungan", digest.encounter],
        ["Pelaksana", digest.performers ? `${digest.performers} referensi` : null],
      ]}
      warnings={digest.warnings}
    />
  );
}
