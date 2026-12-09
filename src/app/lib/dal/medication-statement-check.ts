// lib/dal/medication-statement-check.ts
// ─────────────────────────────────────────────────────────────
// MedicationStatement (riwayat pemakaian obat): PERIKSA kesiapan kirim — murni BACA.
//
// Baris `medication_statement` DIBUAT trigger `medication_dispanse_after_update`
// begitu penyerahan punya id (terkirim) — 1:1 dengan penyerahan terkirim.
// `medication_statement_before_insert/_update` menyusun ulang SELURUH payload:
// status `completed`, kategori `outpatient` (tetap, apa pun kelas kunjungannya),
// obat dari `medication` jenis 2, Encounter dari `getEncounter`, waktu pakai =
// waktu dicatat = tgl. keluar kunjungan, aturan pakai dari signa farmasi,
// sumber informasi = pasien. `send` dipaksa 0 hanya bila Encounter/obat kosong.
// Yang diperiksa:
//   • siap & lengkap vs menunggu Medication / Encounter, frekuensi 0;
//   • rentang antrean belum terkirim; penyerahan hulu belum terkirim (belum
//     punya baris riwayat);
//   • teks aturan pakai kosong; kategori Rawat jalan pada kunjungan rawat
//     inap / IGD (informasi — diterima Satu Sehat);
//   • galat & kirim sukses terakhir dari log kirim.
//
// SIMGOS: hanya SELECT (`simgosQuery`). Log: SELECT `delivery_logs` (DB kita).
// Tidak menulis apa pun.
// ─────────────────────────────────────────────────────────────

import { simgosQuery } from "@/app/lib/db/simgos";
import { num } from "./delivery-agg";
import { resourceFailures, type DeliveryFailure } from "./delivery-failures";

export interface MedicationStatementCheck {
  total: number;
  sent: number;
  /** Belum terkirim dengan flag siap (send=1). */
  ready: number;
  /** Siap DAN lengkap: obat & Encounter terisi, frekuensi > 0. */
  readyOk: number;
  /** Belum terkirim yang ditahan SIMGOS (send=0). */
  held: number;
  waitingMedication: number;
  waitingEncounter: number;
  /** Belum terkirim dengan frekuensi aturan pakai 0. */
  zeroFrequencyCount: number;
  /** No. Pendaftaran tertua & terbaru yang riwayatnya belum terkirim (YYMMDD…). */
  backlogOldest: string | null;
  backlogLatest: string | null;
  /** Penyerahan belum terkirim → riwayat pemakaiannya belum dibuat SIMGOS. */
  dispenseUnsent: number;
  /** Seluruh riwayat tanpa teks aturan pakai. */
  noTextCount: number;
  /** Riwayat berkategori Rawat jalan yang kunjungannya rawat inap / IGD. */
  outpatientOnInpatient: number;
  outpatientOnEmergency: number;
  /** No. Pendaftaran terbaru yang punya riwayat (YYMMDD…). */
  latestNopen: string | null;
  failures: DeliveryFailure[];
  lastSuccessAt: string | null;
}

const SENT = "(s.id IS NOT NULL AND s.id <> '')";
const str = (col: string, path: string) => `IFNULL(JSON_UNQUOTE(JSON_EXTRACT(s.${col}, '${path}')), '')`;
const HAS = (col: string, path: string) => `(${str(col, path)} NOT IN ('', 'null'))`;
const HAS_CTX = HAS("context", "$.reference");
const HAS_MED = HAS("medicationReference", "$.reference");
const ZERO_FREQ = "(JSON_EXTRACT(s.dosage, '$[0].timing.repeat.frequency') = 0)";
const NO_TEXT = `(TRIM(${str("dosage", "$[0].text")}) IN ('', 'null'))`;
const OUTPATIENT = `(${str("category", "$.coding[0].code")} = 'outpatient')`;

type MainRow = Record<"total" | "sent" | "noTextCount", unknown> & { latestNopen: string | null };
type UnsentRow = Record<"ready" | "readyOk" | "held" | "waitingMedication" | "waitingEncounter" | "zeroFrequencyCount", unknown> & {
  backlogOldest: string | null;
  backlogLatest: string | null;
};
type ClassRow = Record<"inpatient" | "emergency", unknown>;

/** Periksa kesiapan kirim MedicationStatement (SELECT agregat paralel + log kirim). */
export async function checkMedicationStatement(): Promise<MedicationStatementCheck> {
  const mainSql = `
    SELECT
      COUNT(*) AS total,
      SUM(${SENT}) AS sent,
      SUM(${NO_TEXT}) AS noTextCount,
      MAX(s.nopen) AS latestNopen
    FROM \`kemkes-ihs\`.medication_statement s`;

  const unsentSql = `
    SELECT
      SUM(s.send = 1) AS ready,
      SUM(s.send = 1 AND ${HAS_MED} AND ${HAS_CTX} AND NOT ${ZERO_FREQ}) AS readyOk,
      SUM(s.send <> 1) AS held,
      SUM(NOT ${HAS_MED}) AS waitingMedication,
      SUM(NOT ${HAS_CTX}) AS waitingEncounter,
      SUM(${ZERO_FREQ}) AS zeroFrequencyCount,
      MIN(s.nopen) AS backlogOldest,
      MAX(s.nopen) AS backlogLatest
    FROM \`kemkes-ihs\`.medication_statement s
    WHERE NOT ${SENT}`;

  // Kelas kunjungan dari Encounter yang dirujuk (context) — hanya baris berkategori Rawat jalan.
  const classSql = `
    SELECT
      SUM(c = 'IMP') AS inpatient,
      SUM(c = 'EMER') AS emergency
    FROM (
      SELECT JSON_UNQUOTE(JSON_EXTRACT(e.class, '$.code')) AS c
      FROM \`kemkes-ihs\`.medication_statement s
      JOIN \`kemkes-ihs\`.encounter e
        ON CONCAT('Encounter/', e.id) = JSON_UNQUOTE(JSON_EXTRACT(s.context, '$.reference'))
      WHERE ${OUTPATIENT}
    ) x`;

  const dispenseSql = `
    SELECT SUM(d.id IS NULL OR d.id = '') AS unsent
    FROM \`kemkes-ihs\`.medication_dispanse d`;

  const [mainRows, unsentRows, classRows, dispRows, logs] = await Promise.all([
    simgosQuery<MainRow>(mainSql),
    simgosQuery<UnsentRow>(unsentSql),
    simgosQuery<ClassRow>(classSql),
    simgosQuery<{ unsent: unknown }>(dispenseSql),
    resourceFailures("MedicationStatement"),
  ]);
  const r = mainRows[0];
  const u = unsentRows[0];
  const c = classRows[0];

  return {
    total: num(r?.total),
    sent: num(r?.sent),
    ready: num(u?.ready),
    readyOk: num(u?.readyOk),
    held: num(u?.held),
    waitingMedication: num(u?.waitingMedication),
    waitingEncounter: num(u?.waitingEncounter),
    zeroFrequencyCount: num(u?.zeroFrequencyCount),
    backlogOldest: u?.backlogOldest ?? null,
    backlogLatest: u?.backlogLatest ?? null,
    dispenseUnsent: num(dispRows[0]?.unsent),
    noTextCount: num(r?.noTextCount),
    outpatientOnInpatient: num(c?.inpatient),
    outpatientOnEmergency: num(c?.emergency),
    latestNopen: r?.latestNopen ?? null,
    failures: logs.failures,
    lastSuccessAt: logs.lastSuccessAt,
  };
}
