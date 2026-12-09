// lib/dal/medication-dispense-check.ts
// ─────────────────────────────────────────────────────────────
// MedicationDispense (penyerahan obat): PERIKSA kesiapan kirim — murni BACA.
//
// Baris `medication_dispanse` dibuat trigger SIMGOS saat obat penyerahan
// (`medication` jenis 2) terkirim. `medication_dispanse_before_update` menyusun
// ulang SELURUH payload pada setiap UPDATE (resep `authorizingPrescription`
// diambil dari MedicationRequest terkirim lewat `order_detil_resep`); `send`
// dipaksa 0 bila Encounter / apoteker / Medication kosong — TIDAK bila resep
// kosong. Yang diperiksa:
//   • siap & benar-benar lolos vs siap tapi pasti ditolak: satuan jumlah/dosis
//     tanpa sistem (Rule 10050 / 10357) — berasal dari pemetaan satuan BZA obat
//     di master SIMGOS — dan tanpa resep (Rule 10393);
//   • penyebab tanpa resep: tanpa order resep elektronik, resep belum dibangun,
//     resep ada tapi belum terkirim, resep terkirim tapi tautan basi (jalur REF);
//   • tanpa apoteker (performer), menunggu Encounter / Medication, frekuensi 0;
//   • aturan pakai tanpa teks; hilir MedicationStatement; galat dari log kirim.
//
// SIMGOS: hanya SELECT (`simgosQuery`). Log: SELECT `delivery_logs` (DB kita).
// Tidak menulis apa pun.
// ─────────────────────────────────────────────────────────────

import { prisma } from "@/app/lib/db/prisma";
import { simgosQuery } from "@/app/lib/db/simgos";
import { parseIssueMessage } from "@/app/components/dashboard/issue";
import { iso, num } from "./delivery-agg";
import { countDispenseAuthFillable } from "./medication-check";

/** Obat penyebab satuan kosong yang ditampilkan (terbanyak dulu). */
const DRUG_LIMIT = 12;

export interface BlockedDrug {
  /** ID barang SIMGOS (inventory.barang). */
  barang: number;
  name: string;
  /** Penyerahan belum terkirim yang terhambat obat ini. */
  rows: number;
  /** true = obat belum punya baris `barang_to_bza`; false = ada, satuannya tak terpetakan. */
  noBza: boolean;
}

export interface DispenseFailure {
  message: string;
  rule: string | null;
  total: number;
  lastAt: string | null;
}

export interface MedicationDispenseCheck {
  total: number;
  sent: number;
  /** Belum terkirim dengan flag siap (send=1). */
  ready: number;
  /** Siap DAN lengkap: satuan bersistem, resep, apoteker, Encounter, Medication, frekuensi > 0. */
  readyOk: number;
  /** Siap tapi satuan jumlah/dosis tanpa sistem → pasti ditolak (Rule 10050 / 10357). */
  readyNoUnit: number;
  /** Siap tapi tanpa resep → ditahan panel (Menunggu MedicationRequest), Rule 10393. */
  readyNoAuth: number;
  /** Belum terkirim dengan satuan tanpa sistem (siap maupun tidak). */
  noUnitCount: number;
  /** Obat penyebab satuan kosong. */
  blockedDrugs: BlockedDrug[];
  /** Belum terkirim tanpa resep (authorizingPrescription). */
  noAuthCount: number;
  /** …karena obatnya tidak berasal dari order resep elektronik → tak akan tertaut. */
  noAuthNoOrder: number;
  /** …order resep ada, MedicationRequest-nya belum dibangun (obat resep hulu belum terkirim). */
  noAuthRequestMissing: number;
  /** …MedicationRequest ada tapi belum terkirim. */
  noAuthRequestUnsent: number;
  /**
   * …MedicationRequest SUDAH terkirim tapi penyerahan tak pernah disusun ulang:
   * resep tertaut lewat `order_detil_resep.REF`, sedangkan trigger
   * `medication_request_after_update` hanya memicu jalur `ID_ORDER_DETAIL`.
   */
  noAuthRequestSent: number;
  /** Belum terkirim tanpa resep, resepnya kini terkirim (bisa ditautkan ulang). */
  dispenseAuthFillable: number;
  /** Belum terkirim tanpa apoteker (performer) — NIP petugas farmasi tak terpetakan. */
  noPerformerCount: number;
  waitingEncounter: number;
  waitingMedication: number;
  /** Belum terkirim dengan frekuensi aturan pakai 0. */
  zeroFrequencyCount: number;
  /** Seluruh penyerahan tanpa teks aturan pakai. */
  noInstructionCount: number;
  /** No. Pendaftaran terbaru yang punya penyerahan (YYMMDD…). */
  latestNopen: string | null;
  statementTotal: number;
  statementSent: number;
  /** Galat kirim MedicationDispense terbanyak (semua waktu). */
  failures: DispenseFailure[];
  /** Kiriman MedicationDispense sukses terakhir. */
  lastSuccessAt: string | null;
}

const SENT = "(d.id IS NOT NULL AND d.id <> '')";
const str = (path: string, col: string) => `IFNULL(JSON_UNQUOTE(JSON_EXTRACT(d.${col}, '${path}')), '')`;
const HAS = (col: string, path: string) => `(${str(path, col)} NOT IN ('', 'null'))`;
const QTY_BAD = `(${str("$.system", "quantity")} IN ('', 'null'))`;
const DOSE_BAD = `(${str("$[0].doseAndRate[0].doseQuantity.system", "dosageInstruction")} IN ('', 'null'))`;
const UNIT_BAD = `(${QTY_BAD} OR ${DOSE_BAD})`;
const HAS_AUTH = HAS("authorizingPrescription", "$[0].reference");
const HAS_PERF = HAS("performer", "$[0].actor.reference");
const HAS_CTX = HAS("context", "$.reference");
const HAS_MED = HAS("medicationReference", "$.reference");
const ZERO_FREQ = "(JSON_EXTRACT(d.dosageInstruction, '$[0].timing.repeat.frequency') = 0)";
const NO_TEXT = `(TRIM(${str("$[0].text", "dosageInstruction")}) IN ('', 'null'))`;

// Jalur resep meniru trigger: farmasi → order_detil_resep (ID_ORDER_DETAIL, atau REF) → medication_request.
const ORDER_JOIN =
  "FROM layanan.farmasi o JOIN layanan.order_detil_resep x ON (x.ID = o.ID_ORDER_DETAIL OR x.REF = o.ID)" +
  " WHERE o.KUNJUNGAN = d.refId AND o.FARMASI = d.barang";
const HAS_ORDER = `EXISTS (SELECT 1 ${ORDER_JOIN})`;
const requestExists = (extra = "") =>
  "EXISTS (SELECT 1 FROM layanan.farmasi o JOIN layanan.order_detil_resep x ON (x.ID = o.ID_ORDER_DETAIL OR x.REF = o.ID)" +
  " JOIN `kemkes-ihs`.medication_request r ON r.refId = x.ORDER_ID AND r.barang = x.FARMASI AND r.group_racikan = x.GROUP_RACIKAN" +
  ` WHERE o.KUNJUNGAN = d.refId AND o.FARMASI = d.barang${extra})`;
const HAS_REQUEST = requestExists();
const HAS_REQUEST_SENT = requestExists(" AND r.id IS NOT NULL AND r.id <> ''");

type MainRow = Record<"total" | "sent" | "noInstructionCount", unknown> & { latestNopen: string | null };

type UnsentRow = Record<
  | "ready"
  | "readyOk"
  | "readyNoUnit"
  | "readyNoAuth"
  | "noUnitCount"
  | "noAuthCount"
  | "noPerformerCount"
  | "waitingEncounter"
  | "waitingMedication"
  | "zeroFrequencyCount",
  unknown
>;

type AuthRow = Record<"noOrder" | "requestMissing" | "requestUnsent" | "requestSent", unknown>;
type DrugRow = { barang: unknown; name: string | null; rows: unknown; noBza: unknown };

async function dispenseFailures(): Promise<{ failures: DispenseFailure[]; lastSuccessAt: string | null }> {
  type Row = { msg: string | null; total: unknown; lastAt: unknown };
  const [rows, last] = await Promise.all([
    prisma.$queryRaw<Row[]>`
      SELECT COALESCE(JSON_UNQUOTE(JSON_EXTRACT(response, '$.issue[0].details.text')),
                      JSON_UNQUOTE(JSON_EXTRACT(response, '$.issue[0].diagnostics'))) AS msg,
             CAST(COUNT(*) AS SIGNED) AS total,
             MAX(sent_at)             AS lastAt
        FROM delivery_logs
       WHERE resource_type = 'MedicationDispense' AND status = 'error'
       GROUP BY msg
       ORDER BY total DESC
       LIMIT 4`,
    prisma.delivery_logs.findFirst({
      where: { resource_type: "MedicationDispense", status: "success" },
      orderBy: { sent_at: "desc" },
      select: { sent_at: true },
    }),
  ]);
  return {
    failures: rows.map((r) => {
      const { message, rule } = parseIssueMessage(r.msg);
      return { message: message ?? "Galat tanpa pesan OperationOutcome", rule, total: num(r.total), lastAt: iso(r.lastAt) };
    }),
    lastSuccessAt: last ? last.sent_at.toISOString() : null,
  };
}

/** Periksa kesiapan kirim MedicationDispense (SELECT agregat paralel + log kirim). */
export async function checkMedicationDispense(): Promise<MedicationDispenseCheck> {
  const mainSql = `
    SELECT
      COUNT(*) AS total,
      SUM(${SENT}) AS sent,
      SUM(${NO_TEXT}) AS noInstructionCount,
      MAX(d.nopen) AS latestNopen
    FROM \`kemkes-ihs\`.medication_dispanse d`;

  const complete = `${HAS_AUTH} AND ${HAS_PERF} AND ${HAS_CTX} AND ${HAS_MED} AND NOT ${UNIT_BAD} AND NOT ${ZERO_FREQ}`;
  const unsentSql = `
    SELECT
      SUM(d.send = 1) AS ready,
      SUM(d.send = 1 AND ${complete}) AS readyOk,
      SUM(d.send = 1 AND ${UNIT_BAD}) AS readyNoUnit,
      SUM(d.send = 1 AND NOT ${HAS_AUTH}) AS readyNoAuth,
      SUM(${UNIT_BAD}) AS noUnitCount,
      SUM(NOT ${HAS_AUTH}) AS noAuthCount,
      SUM(NOT ${HAS_PERF}) AS noPerformerCount,
      SUM(NOT ${HAS_CTX}) AS waitingEncounter,
      SUM(NOT ${HAS_MED}) AS waitingMedication,
      SUM(${ZERO_FREQ}) AS zeroFrequencyCount
    FROM \`kemkes-ihs\`.medication_dispanse d
    WHERE NOT ${SENT}`;

  // Hanya baris belum terkirim tanpa resep (ratusan) → EXISTS berkorelasi.
  const authSql = `
    SELECT
      SUM(NOT ${HAS_ORDER}) AS noOrder,
      SUM(${HAS_ORDER} AND NOT ${HAS_REQUEST}) AS requestMissing,
      SUM(${HAS_REQUEST} AND NOT ${HAS_REQUEST_SENT}) AS requestUnsent,
      SUM(${HAS_REQUEST_SENT}) AS requestSent
    FROM \`kemkes-ihs\`.medication_dispanse d
    WHERE NOT ${SENT} AND NOT ${HAS_AUTH}`;

  const drugSql = `
    SELECT
      d.barang AS barang,
      MAX(b.NAMA) AS name,
      COUNT(*) AS \`rows\`,
      NOT EXISTS (SELECT 1 FROM \`kemkes-ihs\`.barang_to_bza z WHERE z.BARANG = d.barang) AS noBza
    FROM \`kemkes-ihs\`.medication_dispanse d
    LEFT JOIN inventory.barang b ON b.ID = d.barang
    WHERE NOT ${SENT} AND ${UNIT_BAD}
    GROUP BY d.barang
    ORDER BY \`rows\` DESC
    LIMIT ${DRUG_LIMIT}`;

  const statementSql = `
    SELECT COUNT(*) AS total, SUM(s.id IS NOT NULL AND s.id <> '') AS sent
    FROM \`kemkes-ihs\`.medication_statement s`;

  const [mainRows, unsentRows, authRows, drugRows, stmtRows, dispenseAuthFillable, logs] = await Promise.all([
    simgosQuery<MainRow>(mainSql),
    simgosQuery<UnsentRow>(unsentSql),
    simgosQuery<AuthRow>(authSql),
    simgosQuery<DrugRow>(drugSql),
    simgosQuery<{ total: unknown; sent: unknown }>(statementSql),
    countDispenseAuthFillable(),
    dispenseFailures(),
  ]);
  const r = mainRows[0];
  const u = unsentRows[0];
  const a = authRows[0];

  return {
    total: num(r?.total),
    sent: num(r?.sent),
    ready: num(u?.ready),
    readyOk: num(u?.readyOk),
    readyNoUnit: num(u?.readyNoUnit),
    readyNoAuth: num(u?.readyNoAuth),
    noUnitCount: num(u?.noUnitCount),
    blockedDrugs: drugRows.map((d) => ({
      barang: num(d.barang),
      name: d.name?.trim() || `Barang #${num(d.barang)}`,
      rows: num(d.rows),
      noBza: num(d.noBza) === 1,
    })),
    noAuthCount: num(u?.noAuthCount),
    noAuthNoOrder: num(a?.noOrder),
    noAuthRequestMissing: num(a?.requestMissing),
    noAuthRequestUnsent: num(a?.requestUnsent),
    noAuthRequestSent: num(a?.requestSent),
    dispenseAuthFillable,
    noPerformerCount: num(u?.noPerformerCount),
    waitingEncounter: num(u?.waitingEncounter),
    waitingMedication: num(u?.waitingMedication),
    zeroFrequencyCount: num(u?.zeroFrequencyCount),
    noInstructionCount: num(r?.noInstructionCount),
    latestNopen: r?.latestNopen ?? null,
    statementTotal: num(stmtRows[0]?.total),
    statementSent: num(stmtRows[0]?.sent),
    failures: logs.failures,
    lastSuccessAt: logs.lastSuccessAt,
  };
}
