"use client";

import { PillIcon, TriangleAlertIcon } from "lucide-react";
import {
  DigestCard,
  DigestProblem,
  digestStr as str,
  isDigestObj as isObj,
  refOf,
  useJsonDigest,
  type DigestObj as Obj,
} from "@/app/components/modules/form/DigestCard";
import { cn } from "@/lib/utils";
import { DEN_UNITS, KFA_SYSTEM, NUM_UNITS, TYPE_SYSTEM, statusMeta, typeMeta, unitOf } from "./medication-options";

export interface IngredientSummary {
  name: string;
  code: string | null;
  active: boolean;
  /** "500 mg / 1 Tablet" atau null bila tanpa kekuatan. */
  strength: string | null;
  /** Masalah pada bahan ini (ditampilkan di baris bahan + jumlah di peringatan). */
  problem: string | null;
}

export interface MedicationDigestData {
  title: string;
  kfa: string | null;
  status: string | null;
  type: string | null;
  ingredients: IngredientSummary[];
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

const fmtNum = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 4 });

/** Satu sisi rasio kekuatan → "500 mg"; galat bila nilai/satuan/sistem tidak lengkap. */
function quantity(q: unknown, side: "num" | "den"): { text: string | null; problem: string | null } {
  if (!isObj(q)) return { text: null, problem: null };
  const value = typeof q.value === "number" ? q.value : null;
  const code = str(q.code);
  const system = str(q.system);
  const unit = unitOf(side === "num" ? NUM_UNITS : DEN_UNITS, code)?.label ?? code;
  const text = value !== null ? `${fmtNum(value)}${unit ? ` ${unit}` : ""}` : null;
  if (value === null || value <= 0) return { text, problem: "kekuatan 0 atau kosong" };
  if (!code || !system) return { text, problem: "satuan tanpa kode/sistem (Rule 10030)" };
  return { text, problem: null };
}

function ingredientOf(it: Obj): IngredientSummary {
  const coding = isObj(it.itemCodeableConcept) && Array.isArray(it.itemCodeableConcept.coding) ? it.itemCodeableConcept.coding.find(isObj) : undefined;
  const ref = refOf(it.itemReference);
  const name = str(coding?.display) ?? ref ?? "(tanpa nama)";
  const code = str(coding?.code);
  let problem: string | null = null;
  if (!ref && (!code || !str(coding?.system))) problem = "kode bahan tanpa sistem KFA";
  let strength: string | null = null;
  const s = isObj(it.strength) ? it.strength : null;
  if (s) {
    const num = quantity(s.numerator, "num");
    const den = quantity(s.denominator, "den");
    if (num.text && !den.text) problem ??= "pembilang tanpa penyebut — melanggar aturan strength";
    else problem ??= num.problem ?? den.problem;
    strength = [num.text, den.text].filter(Boolean).join(" / ") || null;
  }
  return { name, code, active: it.isActive !== false, strength, problem };
}

/** Ringkasan Medication + peringatan yang membuat kiriman ditolak. */
export function digestMedication(p: Obj): MedicationDigestData {
  const codeCoding = isObj(p.code) && Array.isArray(p.code.coding) ? p.code.coding.find(isObj) : undefined;
  const kfaCode = str(codeCoding?.code);
  const kfaSystem = str(codeCoding?.system);
  const name = str(codeCoding?.display) ?? (isObj(p.code) ? str(p.code.text) : null);

  const formCoding = isObj(p.form) && Array.isArray(p.form.coding) ? p.form.coding.find(isObj) : undefined;
  const formText = str(formCoding?.display) ?? str(formCoding?.code);

  const ext = Array.isArray(p.extension) ? p.extension.filter(isObj) : [];
  const typeExt = ext.find((e) => (str(e.url) ?? "").endsWith("/MedicationType"));
  const typeCoding =
    typeExt && isObj(typeExt.valueCodeableConcept) && Array.isArray(typeExt.valueCodeableConcept.coding)
      ? typeExt.valueCodeableConcept.coding.find(isObj)
      : undefined;
  const typeCode = str(typeCoding?.code);
  const type = typeMeta(typeCode);

  const ingredients = (Array.isArray(p.ingredient) ? p.ingredient.filter(isObj) : []).map(ingredientOf);
  const status = str(p.status);
  const identifier = Array.isArray(p.identifier) ? p.identifier.find(isObj) : undefined;

  const warnings: string[] = [];
  if (!kfaCode || !kfaSystem) {
    warnings.push("Kode obat tanpa sistem/kode KFA — Satu Sehat menolak (“Invalid coding system”, Rule 10027/10030). Petakan obat ke KFA dulu.");
  } else if (kfaSystem !== KFA_SYSTEM) {
    warnings.push(`Sistem kode obat bukan KFA (${kfaSystem}).`);
  }
  if (!name) warnings.push("Nama obat (display) belum diisi.");
  if (!status) warnings.push("Status belum diisi.");
  if (!typeCode) warnings.push("Tipe obat (extension MedicationType) belum diisi.");
  else if (typeCoding && str(typeCoding.system) !== TYPE_SYSTEM) warnings.push("Sistem kode tipe obat tidak dikenal.");
  if ((typeCode === "SD" || typeCode === "EP") && ingredients.length === 0) {
    warnings.push("Obat racikan tanpa bahan (ingredient) — cantumkan komposisinya.");
  }
  const bad = ingredients.filter((i) => i.problem);
  if (bad.length > 0) warnings.push(`${bad.length} bahan bermasalah — lihat daftar bahan.`);

  const notes: string[] = [];
  if (!formText) notes.push("Tanpa bentuk sediaan — boleh, tetapi sebaiknya diisi (BSxxx).");
  if (ingredients.length === 0 && typeCode !== "SD" && typeCode !== "EP") {
    notes.push("Tanpa bahan (ingredient) — tetap diterima Satu Sehat.");
  }
  const sameRatio = ingredients.some((i) => {
    const parts = i.strength?.split(" / ");
    return parts?.length === 2 && parts[0] === parts[1];
  });
  if (sameRatio) {
    notes.push("Kekuatan ditulis sama di pembilang & penyebut (gaya SIMGOS, mis. 500 mg / 500 mg) — diterima, tetapi lebih tepat per satuan sediaan (500 mg / 1 Tablet).");
  }
  if (status && status !== "active") notes.push(`Status ${statusMeta(status)?.label ?? status} — obat tidak dipakai untuk resep baru.`);
  if (identifier && !str(identifier.system)) notes.push("Identifier tanpa sistem.");

  return {
    title: name ?? "Obat belum dipilih",
    kfa: kfaCode,
    status,
    type: type?.label ?? typeCode,
    ingredients,
    meta: [
      ["Kode KFA", kfaCode],
      ["Bentuk", formText],
      ["Tipe", type ? `${type.label} (${type.value})` : typeCode],
      ["Identifier", str(identifier?.value)],
      ["Pabrik", refOf(p.manufacturer)],
    ],
    warnings,
    notes,
  };
}

export function useMedicationDigest(json: string) {
  return useJsonDigest(json, "Medication", digestMedication);
}

/** Daftar bahan: nama, kekuatan, penanda tidak aktif, dan masalah per bahan. */
function IngredientList({ ingredients }: { ingredients: IngredientSummary[] }) {
  if (ingredients.length === 0) return null;
  return (
    <ul aria-label="Bahan" className="mt-3 divide-y divide-foreground/5 rounded-md bg-card ring-1 ring-foreground/5 dark:bg-input/30">
      {ingredients.map((i, idx) => (
        <li key={`${i.code ?? i.name}-${idx}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-2.5 py-1.5 text-xs">
          <span className="font-medium">{i.name}</span>
          {i.code && <span className="font-mono text-[11px] text-muted-foreground">{i.code}</span>}
          {!i.active && (
            <span className="rounded-full bg-muted px-1.5 py-px text-[11px] text-muted-foreground dark:bg-input/40">tidak aktif</span>
          )}
          <span className={cn("ml-auto tabular-nums", i.strength ? "text-foreground" : "text-muted-foreground")}>
            {i.strength ?? "tanpa kekuatan"}
          </span>
          {i.problem && (
            <span className="flex basis-full items-center gap-1 text-[11px] text-warning">
              <TriangleAlertIcon aria-hidden className="size-3 shrink-0" />
              {i.problem}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Kartu ringkasan Medication: nama obat, KFA, bentuk, tipe, bahan, peringatan. */
export function MedicationDigest({
  digest,
  problem,
  className,
}: {
  digest: MedicationDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = statusMeta(digest.status);
  const StatusIcon = status?.icon;
  return (
    <DigestCard
      label="Ringkasan obat"
      icon={PillIcon}
      title={digest.title}
      code={digest.kfa ? `KFA ${digest.kfa}` : undefined}
      badge={digest.type ?? undefined}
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
      <IngredientList ingredients={digest.ingredients} />
    </DigestCard>
  );
}
