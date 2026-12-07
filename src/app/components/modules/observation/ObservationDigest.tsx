"use client";

import { useDeferredValue, useMemo } from "react";
import { CircleAlertIcon, ClipboardCheckIcon, GaugeIcon, TriangleAlertIcon, type LucideIcon } from "lucide-react";
import { APP_TIME_ZONE, APP_TIME_ZONE_LABEL } from "@/app/lib/datetime-wita";
import { safeJsonParse } from "@/app/lib/utils/security";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  CODE_SYSTEMS,
  STATUS_LABEL,
  categoryOf,
  fmtNumber,
  presetForCode,
} from "./observation-options";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const firstCoding = (cc: unknown): Obj | null => {
  const coding = isObj(cc) && Array.isArray(cc.coding) ? cc.coding : [];
  return coding.find(isObj) ?? null;
};

const timeFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: APP_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** dateTime FHIR → "7 Des 2026, 10.20 WITA"; teks asli bila tidak terurai. */
function fmtTime(v: string | null): string | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? v : `${timeFmt.format(t)} ${APP_TIME_ZONE_LABEL}`;
}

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
  const subject = isObj(p.subject) ? str(p.subject.reference) : null;
  const encounter = isObj(p.encounter) ? str(p.encounter.reference) : null;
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
  const deferred = useDeferredValue(json);
  return useMemo(() => {
    if (!deferred.trim()) return { digest: null, problem: null };
    const parsed = safeJsonParse(deferred);
    if (!isObj(parsed)) return { digest: null, problem: "JSON belum valid — ringkasan muncul setelah JSON bisa dibaca." };
    if (parsed.resourceType !== "Observation") {
      return { digest: null, problem: "Bukan resource Observation (resourceType)." };
    }
    return { digest: digestObservation(parsed), problem: null };
  }, [deferred]);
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
  if (!digest) {
    if (!problem) return null;
    return (
      <p className={cn("flex items-center gap-1.5 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground", className)}>
        <CircleAlertIcon aria-hidden className="size-3.5 shrink-0" />
        {problem}
      </p>
    );
  }
  const CatIcon = digest.categoryIcon ?? ClipboardCheckIcon;
  const meta: [string, string | null][] = [
    ["Status", digest.status ? (STATUS_LABEL[digest.status] ?? digest.status) : null],
    ["Waktu periksa", digest.effective],
    ["Waktu hasil", digest.issued],
    ["Pasien", digest.subject],
    ["Kunjungan", digest.encounter],
    ["Pelaksana", digest.performers ? `${digest.performers} referensi` : null],
  ];

  return (
    <section aria-label="Ringkasan observasi" className={cn("@container/digest rounded-lg bg-muted/50 p-3 dark:bg-input/20", className)}>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
            <CatIcon className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">{digest.title}</p>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {digest.codeLabel && <span className="font-mono text-[11px]">{digest.codeLabel}</span>}
              {digest.categoryLabel && (
                <Badge variant="secondary" className="font-normal">
                  {digest.categoryLabel}
                </Badge>
              )}
            </p>
          </div>
        </div>
        <div className="text-right">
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
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 border-t border-foreground/5 pt-2.5 text-xs @sm/digest:grid-cols-2 @xl/digest:grid-cols-3">
        {meta.map(([label, v]) => (
          <div key={label} className="flex min-w-0 items-baseline gap-2">
            <dt className="shrink-0 text-muted-foreground">{label}</dt>
            <dd className={cn("min-w-0 truncate", !v && "text-muted-foreground")} title={v ?? undefined}>
              {v ?? "—"}
            </dd>
          </div>
        ))}
      </dl>

      {digest.warnings.length > 0 && (
        <ul className="mt-2.5 space-y-1 text-xs text-warning">
          {digest.warnings.map((w) => (
            <li key={w} className="flex items-start gap-1.5">
              <TriangleAlertIcon aria-hidden className="mt-px size-3.5 shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
