"use client";

import { Building2Icon } from "lucide-react";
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
import { ACTIVE_META, ADMIN_CODE_URL, ORG_FALLBACK_ICON, levelOfCode, typeMeta } from "./organization-options";

export interface OrganizationDigestData {
  title: string;
  code: string | null;
  level: string | null;
  levelDigits: number | null;
  typeCode: string | null;
  active: boolean | null;
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

const ADMIN_PATTERN: Record<string, RegExp> = {
  province: /^\d{2}$/,
  city: /^\d{4}$/,
  district: /^\d{6}$/,
  village: /^\d{8,10}$/,
};

/** Ringkasan Organization + peringatan yang membuat kiriman ditolak / janggal. */
export function digestOrganization(p: Obj): OrganizationDigestData {
  const name = str(p.name);
  const typeCoding = Array.isArray(p.type) ? firstCoding(p.type.find(isObj)) : null;
  const typeCode = str(typeCoding?.code);
  const type = typeMeta(typeCode);
  const partOf = refOf(p.partOf);
  const partOfName = isObj(p.partOf) ? str(p.partOf.display) : null;
  const identifier = Array.isArray(p.identifier) ? p.identifier.find(isObj) : isObj(p.identifier) ? p.identifier : null;
  const code = identifier ? str(identifier.value) : null;
  const level = levelOfCode(code);
  const telecom = Array.isArray(p.telecom)
    ? p.telecom.filter(isObj).map((t) => str(t.value)).filter(Boolean).join(" · ")
    : null;
  const address = Array.isArray(p.address) ? p.address.find(isObj) : null;
  const addrText = address
    ? [Array.isArray(address.line) ? address.line.map(str).filter(Boolean).join(", ") : null, str(address.city), str(address.postalCode)]
        .filter(Boolean)
        .join(" · ")
    : null;
  const adminExt = address && Array.isArray(address.extension)
    ? address.extension.find((e) => isObj(e) && e.url === ADMIN_CODE_URL)
    : null;
  const adminCodes =
    isObj(adminExt) && Array.isArray(adminExt.extension)
      ? adminExt.extension.filter(isObj).map((e) => [str(e.url), str(e.valueCode)] as const)
      : [];

  const warnings: string[] = [];
  const notes: string[] = [];
  const rawActive = p.active;

  if (!name) warnings.push("Tanpa nama unit (name).");
  if (rawActive === undefined || rawActive === null) warnings.push("Status aktif (active) belum diisi.");
  else if (typeof rawActive !== "boolean") {
    warnings.push(`active berupa ${typeof rawActive === "number" ? `angka (${rawActive})` : `“${String(rawActive)}”`} — Satu Sehat minta true / false.`);
  }
  if (!typeCode) warnings.push("Tanpa tipe organisasi (type) — SIMGOS memakai dept (Hospital Department).");
  else if (!type) notes.push(`Tipe “${typeCode}” di luar pilihan umum rumah sakit.`);
  if (isObj(p.partOf) && !partOf) {
    warnings.push("partOf tanpa reference — unit induk belum terkirim. Kirim induknya dulu.");
  } else if (partOf && !partOf.startsWith("Organization/")) {
    warnings.push("partOf harus merujuk Organization/<id>.");
  } else if (!partOf && typeCode === "dept") {
    warnings.push("Departemen tanpa unit induk (partOf) — SIMGOS selalu menautkan ke unit di atasnya.");
  }
  if (p.identifier !== undefined && !Array.isArray(p.identifier)) warnings.push("identifier harus array.");
  if (!identifier) notes.push("Tanpa identifier — Satu Sehat tetap menerima, tetapi unit sulit dicari ulang per kode.");
  else if (code && /^\d+$/.test(code) && !level) notes.push(`Kode ${code.length} digit tidak cocok dengan jenjang unit SIMGOS (1/3/5/7/9 digit).`);
  for (const [url, value] of adminCodes) {
    if (url && value && ADMIN_PATTERN[url] && !ADMIN_PATTERN[url].test(value)) {
      warnings.push(`Kode wilayah ${url} “${value}” tidak sesuai format Kemendagri.`);
    }
  }
  if (address && !adminExt) notes.push("Alamat tanpa kode wilayah (administrativeCode).");
  if (rawActive === false) notes.push("Unit nonaktif — tidak lagi dipakai sebagai pengelola lokasi baru.");

  return {
    title: name ?? "Unit belum bernama",
    code,
    level: level?.label ?? null,
    levelDigits: level?.digits ?? null,
    typeCode,
    active: typeof rawActive === "boolean" ? rawActive : null,
    meta: [
      ["Tipe", type ? `${type.label} (${typeCode})` : typeCode],
      ["Induk", partOfName ? `${partOfName}${partOf ? ` (${partOf})` : ""}` : partOf],
      ["Kontak", telecom || null],
      ["Alamat", addrText || null],
      ["Wilayah", adminCodes.length ? adminCodes.map(([, v]) => v).filter(Boolean).join(" › ") : null],
    ],
    warnings,
    notes,
  };
}

export function useOrganizationDigest(json: string) {
  return useJsonDigest(json, "Organization", digestOrganization);
}

/** Kartu ringkasan Organization: nama, kode, jenjang, status, induk, peringatan. */
export function OrganizationDigest({
  digest,
  problem,
  className,
}: {
  digest: OrganizationDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = digest.active === null ? null : ACTIVE_META[digest.active ? "true" : "false"];
  const StatusIcon = status?.icon;
  const Icon = digest.typeCode === "dept" || !digest.typeCode ? Building2Icon : (typeMeta(digest.typeCode)?.icon ?? ORG_FALLBACK_ICON);
  return (
    <DigestCard
      label="Ringkasan organisasi"
      icon={Icon}
      title={digest.title}
      code={digest.code}
      badge={digest.level}
      className={className}
      aside={
        <p className="inline-flex items-center gap-1 text-sm font-medium">
          {StatusIcon && <StatusIcon aria-hidden className="size-3.5 text-muted-foreground" />}
          {status?.label ?? "Status ?"}
        </p>
      }
      meta={digest.meta}
      warnings={digest.warnings}
      notes={digest.notes}
    />
  );
}
