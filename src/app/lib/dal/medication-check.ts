// lib/dal/medication-check.ts
// ─────────────────────────────────────────────────────────────
// Medication (definisi obat / KFA): PERIKSA kesiapan kirim — murni BACA.
//
// Baris `medication` dibangun proc SIMGOS (orderResepToMedication = resep,
// pelayanaResepToMedication = penyerahan). Yang sering tertahan:
//   • obat belum dipetakan ke KFA → `code.coding[0]` hanya berisi display
//     (log: "Invalid coding system" Rule 10027 / 10030) — harus dipetakan di
//     master SIMGOS, tidak bisa diperbaiki dari aplikasi;
//   • Encounter kunjungannya belum terkirim;
//   • resep terkirim yang MedicationRequest-nya belum dibuat (send masih 1) dan
//     penyerahan yang authorizingPrescription-nya kini bisa diisi — keduanya
//     ditangani alat "Sesuaikan resep" (tulisan tersanksi yang sudah ada).
//
// Hanya SELECT agregat (`simgosQuery`) — tidak menulis apa pun.
// ─────────────────────────────────────────────────────────────

import { simgosQuery } from "@/app/lib/db/simgos";

/** Kunci `refId_barang_group_racikan` ≤ 35 karakter × 24 < batas GROUP_CONCAT 1.024. */
const SAMPLE = 24;
/** Nama obat tanpa KFA yang paling sering — untuk dipetakan di master SIMGOS. */
const TOP_NAMES = 6;

/** Regex UUID (SQL) — `id` terkirim berbentuk UUID Satu Sehat. */
export const UUID_RE_SQL = "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$";

export interface MedicationCheck {
  total: number;
  sent: number;
  unsentResep: number;
  unsentPenyerahan: number;
  /** Belum terkirim, kode KFA lengkap, Encounter kunjungannya terkirim. */
  ready: number;
  /** Belum terkirim tanpa kode KFA (system/code kosong) → pasti ditolak. */
  noKfa: string[];
  noKfaCount: number;
  /** Nama obat tanpa KFA terbanyak (bukan data pasien). */
  noKfaNames: { name: string; count: number }[];
  /** Belum terkirim, ber-KFA, tanpa bahan (ingredient) — tetap diterima Satu Sehat. */
  noIngredientCount: number;
  /** Belum terkirim, Encounter kunjungannya belum terkirim. */
  waitingEncounter: number;
  /** Resep terkirim tetapi send masih 1 → MedicationRequest belum dibuat. */
  requestPending: number;
  /** Penyerahan belum terkirim tanpa authorizingPrescription, resepnya kini terkirim. */
  dispenseAuthFillable: number;
}

const n = (v: unknown) => Number(v ?? 0);

/**
 * Penyerahan belum terkirim yang authorizingPrescription-nya kini bisa diisi
 * (resepnya terkirim). Cermin SELECT dari reconcileMedicationDispenseAuth (join
 * trigger SIMGOS). Dipakai Periksa obat & Periksa resep.
 */
export async function countDispenseAuthFillable(): Promise<number> {
  const authSql = `
    SELECT COUNT(*) AS cnt
    FROM \`kemkes-ihs\`.medication_dispanse d
    JOIN \`layanan\`.farmasi o ON o.KUNJUNGAN = d.refId AND o.FARMASI = d.barang
    JOIN \`layanan\`.order_detil_resep odr ON odr.ID = o.ID_ORDER_DETAIL
    JOIN \`kemkes-ihs\`.medication_request mreq
      ON mreq.refId = odr.ORDER_ID AND mreq.barang = odr.FARMASI AND mreq.group_racikan = odr.GROUP_RACIKAN
    WHERE d.status_racikan = 0 AND d.id IS NULL AND mreq.id REGEXP ?
      AND (d.authorizingPrescription IS NULL
        OR NOT (JSON_UNQUOTE(JSON_EXTRACT(d.authorizingPrescription, '$[0].reference')) <=> CONCAT('MedicationRequest/', mreq.id)))`;
  const rows = await simgosQuery<{ cnt: unknown }>(authSql, [UUID_RE_SQL]);
  return n(rows[0]?.cnt);
}

const SENT = "(m.id IS NOT NULL AND m.id <> '')";
const HAS_KFA =
  "(JSON_UNQUOTE(JSON_EXTRACT(m.code, '$.coding[0].system')) IS NOT NULL" +
  " AND IFNULL(JSON_UNQUOTE(JSON_EXTRACT(m.code, '$.coding[0].code')), '') NOT IN ('', 'null'))";
const ENC_SENT =
  "EXISTS (SELECT 1 FROM `kemkes-ihs`.encounter e WHERE e.refId = m.nopen AND e.id IS NOT NULL AND e.id <> '')";

type MainRow = Record<
  | "total"
  | "sent"
  | "unsentResep"
  | "unsentPenyerahan"
  | "ready"
  | "noKfaCount"
  | "noIngredientCount"
  | "waitingEncounter"
  | "requestPending",
  unknown
> & { noKfa: string | null };

/** Periksa kesiapan kirim Medication (satu SELECT agregat + dua pelengkap). */
export async function checkMedication(): Promise<MedicationCheck> {
  const key = "CONCAT(m.refId, '_', m.barang, '_', m.group_racikan)";
  const mainSql = `
    SELECT
      COUNT(*) AS total,
      SUM(${SENT}) AS sent,
      SUM(NOT ${SENT} AND m.jenis = 1) AS unsentResep,
      SUM(NOT ${SENT} AND m.jenis = 2) AS unsentPenyerahan,
      SUM(NOT ${SENT} AND ${HAS_KFA} AND ${ENC_SENT}) AS ready,
      SUM(NOT ${SENT} AND NOT ${HAS_KFA}) AS noKfaCount,
      SUBSTRING_INDEX(GROUP_CONCAT(IF(NOT ${SENT} AND NOT ${HAS_KFA}, ${key}, NULL)
        ORDER BY m.refId DESC SEPARATOR ','), ',', ${SAMPLE}) AS noKfa,
      SUM(NOT ${SENT} AND ${HAS_KFA} AND m.ingredient IS NULL) AS noIngredientCount,
      SUM(NOT ${SENT} AND NOT ${ENC_SENT}) AS waitingEncounter,
      SUM(${SENT} AND m.jenis = 1 AND m.send = 1 AND m.id REGEXP ?) AS requestPending
    FROM \`kemkes-ihs\`.medication m`;

  const namesSql = `
    SELECT TRIM(JSON_UNQUOTE(JSON_EXTRACT(m.code, '$.coding[0].display'))) AS name, COUNT(*) AS cnt
    FROM \`kemkes-ihs\`.medication m
    WHERE NOT ${SENT} AND NOT ${HAS_KFA}
    GROUP BY name
    ORDER BY cnt DESC
    LIMIT ${TOP_NAMES}`;

  const [mainRows, nameRows, dispenseAuthFillable] = await Promise.all([
    simgosQuery<MainRow>(mainSql, [UUID_RE_SQL]),
    simgosQuery<{ name: string | null; cnt: unknown }>(namesSql),
    countDispenseAuthFillable(),
  ]);
  const r = mainRows[0];

  return {
    total: n(r?.total),
    sent: n(r?.sent),
    unsentResep: n(r?.unsentResep),
    unsentPenyerahan: n(r?.unsentPenyerahan),
    ready: n(r?.ready),
    noKfa: r?.noKfa ? r.noKfa.split(",") : [],
    noKfaCount: n(r?.noKfaCount),
    noKfaNames: nameRows.map((x) => ({ name: x.name || "(tanpa nama)", count: n(x.cnt) })),
    noIngredientCount: n(r?.noIngredientCount),
    waitingEncounter: n(r?.waitingEncounter),
    requestPending: n(r?.requestPending),
    dispenseAuthFillable,
  };
}
