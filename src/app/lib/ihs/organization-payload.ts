// lib/ihs/organization-payload.ts
// ─────────────────────────────────────────────────────────────
// Organization: lengkapi payload staging SIMGOS — murni read-side (SELECT saja,
// tidak menulis apa pun ke SIMGOS).
//
//   • active — kolom staging hanya disalin dari master.ruangan.STATUS oleh
//     trigger BEFORE UPDATE, jadi basi bila ruangan dinonaktifkan setelah baris
//     terakhir diperbarui (3 unit terkirim masih active=true padahal master
//     nonaktif). Diambil LIVE dari master.ruangan.
//   • identifier — kosong di semua baris; diisi kode unit SIMGOS dengan sistem
//     `http://sys-ids.kemkes.go.id/organization/{id RS}` agar unit bisa dicari
//     per identifier. id RS = id baris induk (refId '1', diberikan DTO), cadangan
//     NEXT_PUBLIC_SATU_SEHAT_ORG_ID.
//
// Hierarki: induk unit = refId tanpa 2 digit terakhir (1 → 3 → 5 → 7 → 9 digit).
// ─────────────────────────────────────────────────────────────

import { simgosQuery } from "@/app/lib/db/simgos";

export const ORGANIZATION_SYSTEM_BASE = "http://sys-ids.kemkes.go.id/organization/";

/** Jenjang unit dari panjang kode (master.ruangan.JENIS 1–5). */
export const ORGANIZATION_LEVELS: Record<number, string> = {
  1: "Rumah sakit",
  3: "Bidang",
  5: "Instalasi",
  7: "Unit",
  9: "Ruangan",
};

/** Kode unit induk ("10105" → "101"); null untuk induk RS. */
export function parentUnitCode(refId: string): string | null {
  return refId.length > 1 ? refId.slice(0, -2) || null : null;
}

type LiveRow = { STATUS: unknown; root: string | null };

/**
 * Timpa `active` dari master & isi `identifier` bila kosong pada payload hasil
 * `getModulePayload`. Mengembalikan nama field yang diisi/diubah.
 */
export async function enrichOrganizationPayload(refId: string, payload: Record<string, unknown>): Promise<string[]> {
  const enriched: string[] = [];
  const [row] = await simgosQuery<LiveRow>(
    `SELECT r.STATUS,
            (SELECT o.id FROM \`kemkes-ihs\`.organization o WHERE o.refId = '1' LIMIT 1) AS root
       FROM \`master\`.ruangan r
      WHERE r.ID = ?
      LIMIT 1`,
    [refId],
  );

  if (row && row.STATUS != null) {
    const live = Number(row.STATUS) === 1;
    if (payload.active !== live) {
      payload.active = live;
      enriched.push("active");
    }
  }

  const orgId = (row?.root ?? "").trim() || (process.env.NEXT_PUBLIC_SATU_SEHAT_ORG_ID ?? "").trim();
  const ident = payload.identifier;
  if (orgId && (!Array.isArray(ident) || ident.length === 0)) {
    payload.identifier = [{ use: "official", system: `${ORGANIZATION_SYSTEM_BASE}${orgId}`, value: refId }];
    enriched.push("identifier");
  }
  return enriched;
}
