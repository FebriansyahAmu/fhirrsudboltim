"use client";

import { MapPinIcon } from "lucide-react";
import {
  DigestCard,
  DigestProblem,
  digestStr as str,
  firstCoding,
  isDigestObj as isObj,
  refOf,
  useJsonDigest,
  type DigestObj as Obj,
} from "@/app/components/modules/form/DigestCard";
import {
  LOCATION_FALLBACK_ICON,
  SERVICE_CLASS_URL,
  modeMeta,
  operationalMeta,
  physicalTypeMeta,
  statusMeta,
} from "./location-options";

export interface LocationDigestData {
  title: string;
  code: string | null;
  physicalType: string | null;
  physicalCode: string | null;
  status: string | null;
  operational: string | null;
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

/** Ringkasan Location + peringatan yang membuat kiriman ditolak / janggal. */
export function digestLocation(p: Obj): LocationDigestData {
  const name = str(p.name);
  const ptCode = str(firstCoding(p.physicalType)?.code);
  const pt = physicalTypeMeta(ptCode);
  const rawStatus = p.status;
  const status = typeof rawStatus === "string" ? rawStatus : null;
  const op = isObj(p.operationalStatus) ? str(p.operationalStatus.code) : null;
  const mode = str(p.mode);
  const partOf = refOf(p.partOf);
  const partOfName = isObj(p.partOf) ? str(p.partOf.display) : null;
  const org = refOf(p.managingOrganization);
  const identifier = Array.isArray(p.identifier) ? p.identifier.find(isObj) : isObj(p.identifier) ? p.identifier : null;
  const ext = Array.isArray(p.extension)
    ? p.extension.find((e) => isObj(e) && e.url === SERVICE_CLASS_URL)
    : null;
  const serviceClass = isObj(ext) ? str(firstCoding(ext.valueCodeableConcept)?.display) : null;
  const telecom = Array.isArray(p.telecom)
    ? p.telecom.filter(isObj).map((t) => str(t.value)).filter(Boolean).join(" · ")
    : null;
  const position = isObj(p.position) ? `${p.position.latitude ?? "?"}, ${p.position.longitude ?? "?"}` : null;

  const warnings: string[] = [];
  const notes: string[] = [];
  const childLevel = ptCode === "ro" || ptCode === "bd";

  if (!name) warnings.push("Tanpa nama lokasi (name).");
  if (rawStatus === undefined || rawStatus === null || rawStatus === "") warnings.push("Status belum diisi.");
  else if (typeof rawStatus !== "string") {
    warnings.push(`Status berupa angka (${String(rawStatus)}) — Satu Sehat minta kode active / suspended / inactive.`);
  } else if (!statusMeta(rawStatus)) warnings.push(`Status “${rawStatus}” tidak dikenal.`);
  if (!ptCode) warnings.push("Tanpa tipe fisik (physicalType).");
  else if (!pt) notes.push(`Tipe fisik “${ptCode}” di luar pilihan umum rumah sakit.`);
  if (!org) warnings.push("Tanpa organisasi pengelola (managingOrganization).");
  else if (!org.startsWith("Organization/")) warnings.push("managingOrganization harus merujuk Organization/<id>.");
  if (isObj(p.partOf) && !partOf) {
    warnings.push("partOf tanpa reference — lokasi induk belum terkirim. Kirim induknya dulu.");
  } else if (childLevel && !partOf) {
    warnings.push(`${ptCode === "bd" ? "Tempat tidur" : "Ruang"} tanpa lokasi induk (partOf) — SIMGOS selalu menautkannya.`);
  } else if (partOf && !partOf.startsWith("Location/")) {
    warnings.push("partOf harus merujuk Location/<id>.");
  }
  if (ptCode === "bd" && !op) warnings.push("Tempat tidur tanpa hunian (operationalStatus).");
  if (op && ptCode !== "bd") notes.push("Hunian (operationalStatus) biasanya hanya untuk tempat tidur.");
  if (op && !operationalMeta(op)) warnings.push(`Hunian “${op}” bukan kode v2-0116.`);
  if (childLevel && !serviceClass && ptCode === "bd") notes.push("Tanpa kelas layanan — SIMGOS mewariskan kelas kamar ke tempat tidur.");
  if (!mode) notes.push("Tanpa mode — panel SIMGOS mengisi “instance”.");
  if (p.identifier !== undefined && !Array.isArray(p.identifier)) warnings.push("identifier harus array.");
  if (!identifier) notes.push("Tanpa identifier — Satu Sehat tetap menerima, tetapi sulit dicari ulang.");
  if (status === "inactive") notes.push("Lokasi nonaktif — tidak lagi dirujuk Encounter baru.");

  const opMeta = operationalMeta(op);
  return {
    title: name ?? "Lokasi belum bernama",
    code: identifier ? str(identifier.value) : null,
    physicalType: pt?.label ?? ptCode,
    physicalCode: ptCode,
    status,
    operational: op ? (opMeta?.label ?? op) : null,
    meta: [
      ["Induk", partOfName ? `${partOfName}${partOf ? ` (${partOf})` : ""}` : partOf],
      ["Pengelola", org],
      ["Kelas layanan", serviceClass],
      ["Mode", mode ? (modeMeta(mode)?.label ?? mode) : null],
      ["Kontak", telecom || null],
      ["Koordinat", position],
      ["Deskripsi", str(p.description)],
    ],
    warnings,
    notes,
  };
}

export function useLocationDigest(json: string) {
  return useJsonDigest(json, "Location", digestLocation);
}

/** Kartu ringkasan Location: nama, tipe, status, hunian, induk, pengelola, peringatan. */
export function LocationDigest({
  digest,
  problem,
  className,
}: {
  digest: LocationDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = statusMeta(digest.status);
  const StatusIcon = status?.icon;
  const Icon = physicalTypeMeta(digest.physicalCode)?.icon ?? (digest.physicalCode ? LOCATION_FALLBACK_ICON : MapPinIcon);
  return (
    <DigestCard
      label="Ringkasan lokasi"
      icon={Icon}
      title={digest.title}
      code={digest.code}
      badge={digest.physicalType}
      className={className}
      aside={
        <div className="space-y-0.5 text-right">
          <p className="inline-flex items-center gap-1 text-sm font-medium">
            {StatusIcon && <StatusIcon aria-hidden className="size-3.5 text-muted-foreground" />}
            {digest.status ? (status?.label ?? digest.status) : "Tanpa status"}
          </p>
          {digest.operational && <p className="text-xs text-muted-foreground">Hunian: {digest.operational}</p>}
        </div>
      }
      meta={digest.meta}
      warnings={digest.warnings}
      notes={digest.notes}
    />
  );
}
