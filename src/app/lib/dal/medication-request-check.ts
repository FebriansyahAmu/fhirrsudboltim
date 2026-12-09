// lib/dal/medication-request-check.ts
// ─────────────────────────────────────────────────────────────
// MedicationRequest (resep): PERIKSA kesiapan kirim — murni BACA.
//
// Baris `medication_request` dibuat trigger SIMGOS saat obat resep
// (`medication` jenis 1) terkirim & `send` dibalik 1 → 0. Payload disusun ulang
// `medication_request_before_update` pada setiap UPDATE; `send` dipaksa 0 bila
// Encounter / Medication / requester belum ada. Yang diperiksa:
//   • siap kirim vs menunggu Medication / Encounter, tanpa pasien (Rule 10136),
//     tanpa dokter peresep;
//   • kelengkapan aturan pakai — SIMGOS hanya mengisi teks (KETERANGAN, sering
//     kosong) + rute, tidak pernah jadwal/dosis;
//   • hulu: obat resep belum terkirim / terkirim tanpa MedicationRequest;
//   • hilir: penyerahan yang sudah/belum tertaut ke resepnya.
//
// Hanya SELECT agregat (`simgosQuery`) — tidak menulis apa pun.
// ─────────────────────────────────────────────────────────────

import { simgosQuery } from "@/app/lib/db/simgos";
import { UUID_RE_SQL, countDispenseAuthFillable } from "./medication-check";

/** Kunci `refId_barang_group_racikan` ≤ 35 karakter × 24 < batas GROUP_CONCAT 1.024. */
const SAMPLE = 24;

export interface MedicationRequestCheck {
  total: number;
  sent: number;
  /** Belum terkirim, semua rujukan (pasien, Encounter, Medication, dokter) siap. */
  ready: number;
  /** Belum terkirim, obatnya (Medication) belum terkirim. */
  waitingMedication: number;
  /** Belum terkirim, Encounter kunjungannya belum terkirim. */
  waitingEncounter: number;
  /** Belum terkirim tanpa pasien (subject) → Rule 10136. */
  noSubject: string[];
  noSubjectCount: number;
  /** Belum terkirim tanpa dokter peresep (requester). */
  noRequesterCount: number;
  /** Seluruh resep tanpa teks aturan pakai. */
  noInstructionCount: number;
  /** Seluruh resep tanpa jadwal (timing) & dosis (doseQuantity). */
  noScheduleCount: number;
  /** No. Pendaftaran terbaru yang punya resep (YYMMDD… → tanggal kunjungan). */
  latestNopen: string | null;
  /** Hulu: obat resep (medication jenis 1) belum terkirim. */
  upstreamUnsent: number;
  /** Hulu: obat resep terkirim tetapi MedicationRequest-nya belum dibuat (send masih 1). */
  requestPending: number;
  /** Hilir: penyerahan belum terkirim. */
  dispenseUnsent: number;
  /** Hilir: penyerahan belum terkirim yang sudah tertaut ke resep (authorizingPrescription). */
  dispenseLinked: number;
  /** Hilir: penyerahan belum terkirim tanpa tautan, resepnya kini terkirim (bisa disesuaikan). */
  dispenseAuthFillable: number;
}

const n = (v: unknown) => Number(v ?? 0);

const SENT = (a: string) => `(${a}.id IS NOT NULL AND ${a}.id <> '')`;
const REF = (a: string, col: string) => `JSON_UNQUOTE(JSON_EXTRACT(${a}.${col}, '$.reference'))`;
const HAS_REF = (a: string, col: string) => `IFNULL(${REF(a, col)}, '') NOT IN ('', 'null')`;
const MED_SENT =
  "EXISTS (SELECT 1 FROM `kemkes-ihs`.medication m WHERE m.refId = r.refId AND m.barang = r.barang" +
  ` AND m.group_racikan = r.group_racikan AND m.jenis = 1 AND ${SENT("m")})`;
const ENC_SENT = `EXISTS (SELECT 1 FROM \`kemkes-ihs\`.encounter e WHERE e.refId = r.nopen AND ${SENT("e")})`;
const NO_TEXT = "IFNULL(TRIM(JSON_UNQUOTE(JSON_EXTRACT(r.dosageInstruction, '$[0].text'))), '') IN ('', 'null')";
const NO_SCHEDULE =
  "JSON_EXTRACT(r.dosageInstruction, '$[0].timing') IS NULL" +
  " AND JSON_EXTRACT(r.dosageInstruction, '$[0].doseAndRate[0].doseQuantity') IS NULL";

type MainRow = Record<
  | "total"
  | "sent"
  | "noSubjectCount"
  | "noRequesterCount"
  | "noInstructionCount"
  | "noScheduleCount",
  unknown
> & { noSubject: string | null; latestNopen: string | null };

type UnsentRow = Record<"ready" | "waitingMedication" | "waitingEncounter", unknown>;

/** Periksa kesiapan kirim MedicationRequest (empat SELECT agregat paralel). */
export async function checkMedicationRequest(): Promise<MedicationRequestCheck> {
  const key = "CONCAT(r.refId, '_', r.barang, '_', r.group_racikan)";
  const mainSql = `
    SELECT
      COUNT(*) AS total,
      SUM(${SENT("r")}) AS sent,
      SUM(NOT ${SENT("r")} AND NOT ${HAS_REF("r", "subject")}) AS noSubjectCount,
      SUBSTRING_INDEX(GROUP_CONCAT(IF(NOT ${SENT("r")} AND NOT ${HAS_REF("r", "subject")}, ${key}, NULL)
        ORDER BY r.refId DESC SEPARATOR ','), ',', ${SAMPLE}) AS noSubject,
      SUM(NOT ${SENT("r")} AND NOT ${HAS_REF("r", "requester")}) AS noRequesterCount,
      SUM(${NO_TEXT}) AS noInstructionCount,
      SUM(${NO_SCHEDULE}) AS noScheduleCount,
      MAX(r.nopen) AS latestNopen
    FROM \`kemkes-ihs\`.medication_request r`;

  // Hanya baris belum terkirim (sedikit) → EXISTS berkorelasi murah.
  const unsentSql = `
    SELECT
      SUM(${HAS_REF("r", "subject")} AND ${HAS_REF("r", "requester")} AND ${MED_SENT} AND ${ENC_SENT}) AS ready,
      SUM(NOT ${MED_SENT}) AS waitingMedication,
      SUM(NOT ${ENC_SENT}) AS waitingEncounter
    FROM \`kemkes-ihs\`.medication_request r
    WHERE NOT ${SENT("r")}`;

  const upstreamSql = `
    SELECT
      SUM(NOT ${SENT("m")}) AS upstreamUnsent,
      SUM(${SENT("m")} AND m.send = 1 AND m.id REGEXP ?) AS requestPending
    FROM \`kemkes-ihs\`.medication m
    WHERE m.jenis = 1`;

  const dispenseSql = `
    SELECT
      COUNT(*) AS dispenseUnsent,
      SUM(IFNULL(JSON_UNQUOTE(JSON_EXTRACT(d.authorizingPrescription, '$[0].reference')), '') NOT IN ('', 'null')) AS dispenseLinked
    FROM \`kemkes-ihs\`.medication_dispanse d
    WHERE NOT ${SENT("d")}`;

  const [mainRows, unsentRows, upRows, dispRows, dispenseAuthFillable] = await Promise.all([
    simgosQuery<MainRow>(mainSql),
    simgosQuery<UnsentRow>(unsentSql),
    simgosQuery<{ upstreamUnsent: unknown; requestPending: unknown }>(upstreamSql, [UUID_RE_SQL]),
    simgosQuery<{ dispenseUnsent: unknown; dispenseLinked: unknown }>(dispenseSql),
    countDispenseAuthFillable(),
  ]);
  const r = mainRows[0];
  const u = unsentRows[0];

  return {
    total: n(r?.total),
    sent: n(r?.sent),
    ready: n(u?.ready),
    waitingMedication: n(u?.waitingMedication),
    waitingEncounter: n(u?.waitingEncounter),
    noSubject: r?.noSubject ? r.noSubject.split(",") : [],
    noSubjectCount: n(r?.noSubjectCount),
    noRequesterCount: n(r?.noRequesterCount),
    noInstructionCount: n(r?.noInstructionCount),
    noScheduleCount: n(r?.noScheduleCount),
    latestNopen: r?.latestNopen ?? null,
    upstreamUnsent: n(upRows[0]?.upstreamUnsent),
    requestPending: n(upRows[0]?.requestPending),
    dispenseUnsent: n(dispRows[0]?.dispenseUnsent),
    dispenseLinked: n(dispRows[0]?.dispenseLinked),
    dispenseAuthFillable,
  };
}
