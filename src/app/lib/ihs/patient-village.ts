// lib/ihs/patient-village.ts
// ─────────────────────────────────────────────────────────────
// Patient: kode desa (administrativeCode `village`) yang DITOLAK Satu Sehat.
//
// Sejak Agu 2026 sebagian POST Patient gagal 400 "Code not found: '<kode>' in
// system: http://sys-ids.kemkes.go.id/administrative-area (RuleNumber: 10621)".
// Kodenya selalu sama (± 22 kode desa, mis. desa hasil pemekaran yang belum ada
// di terminologi Satu Sehat) dan TIDAK PERNAH lolos — semua POST sukses memakai
// kode desa lain. Daftar dipelajari dari `delivery_logs` (DB kita), bukan
// ditulis tangan, jadi kode baru yang ditolak otomatis ikut.
//
// Sakelar "Lewati kode desa ditolak" (`?skipVillage=1`) membuang HANYA
// sub-extension `village` yang kodenya ada di daftar ini — kode desa lain,
// provinsi/kota/kecamatan, RT/RW, dan alamat tidak disentuh. Read-side;
// tidak menulis ke SIMGOS.
// ─────────────────────────────────────────────────────────────

import { prisma } from "@/app/lib/db/prisma";

const ADMIN_CODE_URL = "https://fhir.kemkes.go.id/r4/StructureDefinition/administrativeCode";
const CODE_NOT_FOUND_RE = /Code not found: '(\d{2,13})' in system: http:\/\/sys-ids\.kemkes\.go\.id\/administrative-area/g;
const TTL_MS = 5 * 60 * 1000;

let cache: { at: number; codes: Set<string> } | null = null;

/** Kode wilayah yang pernah ditolak Rule 10621 (cache 5 menit). */
export async function getRejectedVillageCodes(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.codes;
  const rows = await prisma.$queryRaw<{ r: string | null }[]>`
    SELECT CAST(response AS CHAR) AS r
      FROM delivery_logs
     WHERE resource_type = 'Patient' AND status = 'error' AND response LIKE '%10621%'`;
  const codes = new Set<string>();
  for (const row of rows) {
    if (!row.r) continue;
    for (const m of row.r.matchAll(CODE_NOT_FOUND_RE)) codes.add(m[1]);
  }
  cache = { at: Date.now(), codes };
  return codes;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Kode desa pada alamat payload Patient (urut alamat). */
export function villageCodesOf(payload: unknown): string[] {
  if (!isRecord(payload) || !Array.isArray(payload.address)) return [];
  const out: string[] = [];
  for (const addr of payload.address) {
    if (!isRecord(addr) || !Array.isArray(addr.extension)) continue;
    for (const ext of addr.extension) {
      if (!isRecord(ext) || ext.url !== ADMIN_CODE_URL || !Array.isArray(ext.extension)) continue;
      for (const sub of ext.extension) {
        if (isRecord(sub) && sub.url === "village" && typeof sub.valueCode === "string") out.push(sub.valueCode);
      }
    }
  }
  return out;
}

/**
 * Buang sub-extension `village` yang kodenya ditolak (mutasi payload). Mengembalikan
 * kode yang dibuang (unik) — kosong bila tidak ada yang berubah.
 */
export function stripRejectedVillage(payload: Record<string, unknown>, rejected: ReadonlySet<string>): string[] {
  if (!Array.isArray(payload.address) || rejected.size === 0) return [];
  const removed = new Set<string>();
  for (const addr of payload.address) {
    if (!isRecord(addr) || !Array.isArray(addr.extension)) continue;
    for (const ext of addr.extension) {
      if (!isRecord(ext) || ext.url !== ADMIN_CODE_URL || !Array.isArray(ext.extension)) continue;
      ext.extension = ext.extension.filter((sub) => {
        const drop = isRecord(sub) && sub.url === "village" && typeof sub.valueCode === "string" && rejected.has(sub.valueCode);
        if (drop) removed.add(String((sub as Record<string, unknown>).valueCode));
        return !drop;
      });
    }
  }
  return [...removed];
}
