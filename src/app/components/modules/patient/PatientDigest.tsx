"use client";

import { CircleCheckIcon, CircleSlashIcon, CrossIcon, UserRoundIcon } from "lucide-react";
import {
  DigestCard,
  DigestProblem,
  digestStr as str,
  firstCoding,
  isDigestObj as isObj,
  useJsonDigest,
  type DigestObj as Obj,
} from "@/app/components/modules/form/DigestCard";
import { NIK_REGEX, ageOf, comparePlain, plainFromIso, todayWita } from "@/app/lib/schemas/patient.schema";
import {
  ADMIN_CODE_URL,
  ID_SYSTEM,
  MARITAL_SYSTEM,
  PROFILE_URL,
  formatAge,
  formatPlainDate,
  genderMeta,
  maritalMeta,
} from "./patient-options";

export interface PatientDigestData {
  title: string;
  identifier: string | null;
  badge: string | null;
  active: boolean;
  deceased: boolean;
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

/** Kode administrativeCode alamat pertama → { province, city, … }. */
function adminCodes(address: Obj | null): Record<string, string> {
  const out: Record<string, string> = {};
  const exts = address && Array.isArray(address.extension) ? address.extension.filter(isObj) : [];
  const admin = exts.find((e) => e.url === ADMIN_CODE_URL);
  const subs = admin && Array.isArray(admin.extension) ? admin.extension.filter(isObj) : [];
  for (const s of subs) {
    const url = str(s.url);
    const code = str(s.valueCode);
    if (url && code) out[url] = code;
  }
  return out;
}

const LEVELS = [
  ["province", "city", 2, 4],
  ["city", "district", 4, 6],
  ["district", "village", 6, 10],
] as const;

/** Ringkasan Patient + peringatan yang membuat Create by NIK ditolak / janggal. */
export function digestPatient(p: Obj): PatientDigestData {
  const ids = Array.isArray(p.identifier) ? p.identifier.filter(isObj) : [];
  const nikId = ids.find((i) => str(i.system) === ID_SYSTEM.nik);
  const motherId = ids.find((i) => str(i.system) === ID_SYSTEM["nik-ibu"]);
  const mainId = nikId ?? motherId ?? null;
  const nik = mainId ? str(mainId.value) : null;
  const names = Array.isArray(p.name) ? p.name.filter(isObj) : [];
  const name = names.length ? (str(names[0].text) ?? null) : null;
  const gender = str(p.gender);
  const birthRaw = str(p.birthDate);
  const birth = plainFromIso(birthRaw);
  const addresses = Array.isArray(p.address) ? p.address.filter(isObj) : [];
  const address = addresses[0] ?? null;
  const codes = adminCodes(address);
  const lines = address && Array.isArray(address.line) ? address.line.filter((x): x is string => typeof x === "string") : [];
  const telecom = Array.isArray(p.telecom) ? p.telecom.filter(isObj) : [];
  const phone = telecom.find((t) => str(t.system) === "phone");
  const maritalCoding = firstCoding(p.maritalStatus);
  const marital = str(maritalCoding?.code);
  const comm = Array.isArray(p.communication) ? p.communication.filter(isObj) : [];
  const language = comm.length ? (str(firstCoding(comm[0].language)?.display) ?? str(isObj(comm[0].language) ? comm[0].language.text : null)) : null;
  const active = p.active !== false;
  const deceased = p.deceasedBoolean === true || typeof p.deceasedDateTime === "string";
  const multiple = typeof p.multipleBirthInteger === "number" ? p.multipleBirthInteger : null;
  const profiles = isObj(p.meta) && Array.isArray(p.meta.profile) ? p.meta.profile : [];

  const warnings: string[] = [];
  const notes: string[] = [];

  if (p.identifier !== undefined && !Array.isArray(p.identifier)) warnings.push("identifier harus array.");
  if (!mainId) warnings.push("Tanpa NIK (identifier /id/nik) — Create by NIK butuh NIK pasien atau NIK ibu.");
  else if (!nik || !NIK_REGEX.test(nik)) warnings.push("NIK harus 16 digit angka.");
  else if (/^0+$/.test(nik)) warnings.push("NIK nol semua — pasti ditolak Dukcapil (perbaiki di SIMGOS).");
  if (!name) warnings.push("Tanpa nama — harus sama dengan Dukcapil (galat “nama_lengkap TIDAK SESUAI”).");
  if (!gender) warnings.push("Tanpa jenis kelamin.");
  else if (!genderMeta(gender)) warnings.push(`Jenis kelamin “${gender}” — Dukcapil hanya mengenal laki-laki / perempuan.`);
  if (!birthRaw) warnings.push("Tanpa tanggal lahir.");
  else if (!birth) warnings.push(`Tanggal lahir “${birthRaw}” bukan format YYYY-MM-DD yang valid.`);
  else if (comparePlain(birth, todayWita()) > 0) warnings.push("Tanggal lahir setelah hari ini.");
  if (!address) warnings.push("Tanpa alamat — SIMGOS hanya menandai siap kirim bila alamat ada.");
  else {
    if (!lines.length) notes.push("Alamat tanpa baris jalan (line).");
    for (const k of ["province", "city", "district"] as const) {
      if (!codes[k]) warnings.push(`Kode ${k === "province" ? "provinsi" : k === "city" ? "kabupaten/kota" : "kecamatan"} kosong (administrativeCode).`);
    }
    for (const [parent, child, pl, cl] of LEVELS) {
      const a = codes[parent];
      const b = codes[child];
      if (a && a.length !== pl) warnings.push(`Kode ${parent} “${a}” harus ${pl} digit.`);
      if (b && b.length !== cl) warnings.push(`Kode ${child} “${b}” harus ${cl} digit.`);
      if (a && b && !b.startsWith(a)) warnings.push(`Kode ${child} “${b}” tidak diawali kode ${parent} “${a}”.`);
    }
    if (!codes.village) notes.push("Tanpa kode desa — opsional; dipakai sakelar “Lewati kode desa ditolak” (Rule 10621).");
  }
  if (addresses.length > 1 && JSON.stringify(addresses[0]) === JSON.stringify(addresses[1])) notes.push("Alamat ganda yang identik.");
  if (!profiles.includes(PROFILE_URL)) notes.push("Tanpa meta.profile Patient Kemkes — SIMGOS selalu menyertakannya.");
  if (maritalCoding && str(maritalCoding.system) !== MARITAL_SYSTEM) notes.push("Sistem status kawin bukan v3-MaritalStatus.");
  if (!phone) notes.push("Tanpa nomor HP (telecom) — opsional.");
  if (motherId && !nikId) notes.push("Bayi didaftarkan dengan NIK ibu.");
  if (!active) notes.push("Pasien ditandai tidak aktif (active false).");
  if (deceased) notes.push("Pasien ditandai meninggal.");
  if (p.multipleBirthBoolean !== undefined && multiple !== null) warnings.push("multipleBirthBoolean dan multipleBirthInteger tidak boleh bersamaan.");

  const age = birth ? formatAge(ageOf(birth)) : null;
  const region = ["province", "city", "district", "village"].map((k) => codes[k]).filter(Boolean).join(" › ");
  const rtrw = codes.rt || codes.rw ? `RT ${codes.rt ?? "—"} / RW ${codes.rw ?? "—"}` : null;
  const genderLabel = genderMeta(gender)?.label ?? gender;

  return {
    title: name ?? "Nama belum diisi",
    identifier: nik ? `${motherId && !nikId ? "NIK ibu" : "NIK"} ${nik}` : null,
    badge: [genderLabel, age].filter(Boolean).join(" · ") || null,
    active,
    deceased,
    meta: [
      ["Tanggal lahir", birth ? `${formatPlainDate(birth)}${age ? ` (${age})` : ""}` : birthRaw],
      ["Alamat", lines.join(", ") || null],
      ["Wilayah", region || null],
      ["RT / RW", rtrw],
      ["Kode pos", address ? str(address.postalCode) : null],
      ["HP", phone ? str(phone.value) : null],
      ["Status kawin", marital ? (maritalMeta(marital)?.label ?? marital) : null],
      ["Kembar", multiple && multiple > 0 ? `ke-${multiple}` : null],
      ["Bahasa", language],
    ],
    warnings,
    notes,
  };
}

export function usePatientDigest(json: string) {
  return useJsonDigest(json, "Patient", digestPatient);
}

/** Kartu ringkasan Patient: nama, NIK, jenis kelamin & umur, status, alamat, peringatan. */
export function PatientDigest({
  digest,
  problem,
  className,
}: {
  digest: PatientDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const StatusIcon = digest.deceased ? CrossIcon : digest.active ? CircleCheckIcon : CircleSlashIcon;
  return (
    <DigestCard
      label="Ringkasan pasien"
      icon={UserRoundIcon}
      title={digest.title}
      code={digest.identifier ?? undefined}
      badge={digest.badge ?? undefined}
      className={className}
      aside={
        <p className="inline-flex items-center gap-1 text-sm font-medium">
          <StatusIcon aria-hidden className="size-3.5 text-muted-foreground" />
          {digest.deceased ? "Meninggal" : digest.active ? "Aktif" : "Tidak aktif"}
        </p>
      }
      meta={digest.meta}
      warnings={digest.warnings}
      notes={digest.notes}
    />
  );
}
