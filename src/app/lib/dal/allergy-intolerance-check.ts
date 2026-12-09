// lib/dal/allergy-intolerance-check.ts
// ─────────────────────────────────────────────────────────────
// AllergyIntolerance (alergi pasien): PERIKSA kesiapan kirim — murni BACA.
//
// Baris `allergy_intolerance` DIBUAT prosedur `riwayatAlergiToAllergyIntolerance`
// (jendela 2 hari) dari `medicalrecord.riwayat_alergi`; trigger
// `allergy_intolerance_before_insert/_update` menyusun SELURUH payload: status
// klinis/verifikasi tetap active/confirmed, kode = KODE_REFERENSI apa adanya,
// kategori dari JENIS (kosong → `[null]`), pasien/Encounter dari nopen SAAT ITU
// (basi bila keduanya terkirim belakangan), `send` dipaksa 0 bila Encounter
// kosong. Flag `send` TIDAK menahan Kirim antrian — rujukan basi diisi saat
// kirim (encounter-ref / resolvePatientRefByNopen), jadi kesiapan dihitung dari
// rujukan yang BISA diselesaikan, bukan dari kolomnya.
// Yang diperiksa:
//   • siap & lengkap (rujukan terselesaikan + kategori ada + tanpa catatan);
//   • tanpa kategori (Rule 10075), menunggu Encounter / pasien, bercatatan;
//   • rentang antrean belum terkirim;
//   • isi: "tidak ada alergi" dicatat sebagai alergi aktif, keterangan kosong;
//   • galat & kirim sukses terakhir dari log kirim.
//
// SIMGOS: hanya SELECT (`simgosQuery`). DB kita: SELECT `ihs_row_notes` +
// `delivery_logs`. Tidak menulis apa pun.
// ─────────────────────────────────────────────────────────────

import { prisma } from "@/app/lib/db/prisma";
import { simgosQuery } from "@/app/lib/db/simgos";
import { num } from "./delivery-agg";
import { resourceFailures, type DeliveryFailure } from "./delivery-failures";
import { NO_KNOWN_ALLERGY_CODES } from "@/app/components/modules/allergy-intolerance/allergy-intolerance-options";

export interface AllergyIntoleranceCheck {
  total: number;
  sent: number;
  /** Belum terkirim, rujukan terselesaikan, berkategori, tanpa catatan → ikut Kirim antrian. */
  readyOk: number;
  /** Belum terkirim tanpa kategori (`[null]`) — pasti ditolak (Rule 10075). */
  noCategory: number;
  /** Belum terkirim yang Encounter kunjungannya belum terkirim. */
  waitingEncounter: number;
  /** Belum terkirim yang pasiennya belum punya IHS id (bisa beririsan dengan di atas). */
  waitingPatient: number;
  /** Rujukan kosong di SIMGOS tetapi sudah bisa diisi saat kirim. */
  staleEncounter: number;
  stalePatient: number;
  /** Belum terkirim yang bercatatan (dilewati Kirim antrian & Auto kirim). */
  noted: number;
  /** …di antaranya catatan kuning (otomatis dari kiriman gagal). */
  notedYellow: number;
  /** Belum terkirim yang ditahan SIMGOS (send=0) — informasi, tak menahan antrean. */
  held: number;
  backlogOldest: string | null;
  backlogLatest: string | null;
  /** Seluruh data: "tidak ada alergi" (No known allergies / Nothing) — & yang sudah terkirim. */
  noKnownAllergy: number;
  noKnownAllergySent: number;
  /** Seluruh data tanpa keterangan (code.text kosong / "-"). */
  noTextCount: number;
  latestNopen: string | null;
  failures: DeliveryFailure[];
  lastSuccessAt: string | null;
}

const SENT = "(a.id IS NOT NULL AND a.id <> '')";
const str = (col: string, path: string) => `IFNULL(JSON_UNQUOTE(JSON_EXTRACT(a.${col}, '${path}')), '')`;
const HAS = (col: string, path: string) => `(${str(col, path)} NOT IN ('', 'null'))`;
const HAS_ENC = `(${HAS("encounter", "$.reference")} OR e.refId IS NOT NULL)`;
const HAS_PAT = `(${HAS("patient", "$.reference")} OR pt.refId IS NOT NULL)`;
const HAS_CAT = HAS("category", "$[0]");
const NKA = `(${str("code", "$.coding[0].code")} IN (${NO_KNOWN_ALLERGY_CODES.filter((c) => /^\d+$/.test(c)).map((c) => `'${c}'`).join(", ")}))`;
const NO_TEXT = `(TRIM(${str("code", "$.text")}) IN ('', '-', 'null'))`;
const NOPEN_RE = /^\d{1,10}$/;
const KEY_RE = /^\d{1,12}$/;

type MainRow = Record<"total" | "sent" | "noKnownAllergy" | "noKnownAllergySent" | "noTextCount", unknown> & {
  latestNopen: string | null;
};
type UnsentRow = { refId: unknown; nopen: string; send: unknown; enc: unknown; pat: unknown; encCol: unknown; patCol: unknown; cat: unknown };

/** Periksa kesiapan kirim AllergyIntolerance (SELECT agregat + per-baris belum terkirim + catatan + log). */
export async function checkAllergyIntolerance(): Promise<AllergyIntoleranceCheck> {
  const mainSql = `
    SELECT
      COUNT(*) AS total,
      SUM(${SENT}) AS sent,
      SUM(${NKA}) AS noKnownAllergy,
      SUM(${NKA} AND ${SENT}) AS noKnownAllergySent,
      SUM(${NO_TEXT}) AS noTextCount,
      MAX(a.nopen) AS latestNopen
    FROM \`kemkes-ihs\`.allergy_intolerance a`;

  // Belum terkirim per baris (ratusan) — rujukan yang bisa diselesaikan saat kirim
  // dihitung lewat Encounter/pasien MILIK nopen-nya (sama dengan route payload).
  const unsentSql = `
    SELECT a.refId, a.nopen, a.send,
      ${HAS_ENC} AS enc, ${HAS_PAT} AS pat,
      ${HAS("encounter", "$.reference")} AS encCol, ${HAS("patient", "$.reference")} AS patCol,
      ${HAS_CAT} AS cat
    FROM \`kemkes-ihs\`.allergy_intolerance a
    LEFT JOIN \`kemkes-ihs\`.encounter e ON e.refId = a.nopen AND e.id IS NOT NULL AND e.id <> ''
    LEFT JOIN pendaftaran.pendaftaran p ON p.NOMOR = a.nopen
    LEFT JOIN \`kemkes-ihs\`.patient pt ON pt.refId = p.NORM AND pt.id IS NOT NULL AND pt.id <> ''
    WHERE NOT ${SENT}`;

  const [mainRows, unsentRows, notes, logs] = await Promise.all([
    simgosQuery<MainRow>(mainSql),
    simgosQuery<UnsentRow>(unsentSql),
    prisma.ihs_row_notes.findMany({ where: { module: "allergy" }, select: { ref_key: true, mark: true } }),
    resourceFailures("AllergyIntolerance"),
  ]);
  const noteByKey = new Map(notes.filter((n) => KEY_RE.test(n.ref_key)).map((n) => [n.ref_key, n.mark]));

  const flag = (v: unknown) => num(v) === 1;
  let readyOk = 0;
  let noCategory = 0;
  let waitingEncounter = 0;
  let waitingPatient = 0;
  let staleEncounter = 0;
  let stalePatient = 0;
  let noted = 0;
  let notedYellow = 0;
  let held = 0;
  let oldest: string | null = null;
  let latest: string | null = null;

  // Pasangan (refId) di DB kita tidak dijoin ke SIMGOS → dihitung di sini.
  for (const r of unsentRows) {
    const enc = flag(r.enc);
    const pat = flag(r.pat);
    const cat = flag(r.cat);
    const key = String(r.refId);
    const mark = noteByKey.get(key);
    if (!enc) waitingEncounter++;
    if (!pat) waitingPatient++;
    if (enc && !flag(r.encCol)) staleEncounter++;
    if (pat && !flag(r.patCol)) stalePatient++;
    if (!cat) noCategory++;
    if (noteByKey.has(key)) {
      noted++;
      if (mark === "kuning") notedYellow++;
    }
    if (num(r.send) !== 1) held++;
    if (enc && pat && cat && !noteByKey.has(key)) readyOk++;
    if (NOPEN_RE.test(r.nopen)) {
      if (!oldest || r.nopen < oldest) oldest = r.nopen;
      if (!latest || r.nopen > latest) latest = r.nopen;
    }
  }

  const m = mainRows[0];
  return {
    total: num(m?.total),
    sent: num(m?.sent),
    readyOk,
    noCategory,
    waitingEncounter,
    waitingPatient,
    staleEncounter,
    stalePatient,
    noted,
    notedYellow,
    held,
    backlogOldest: oldest,
    backlogLatest: latest,
    noKnownAllergy: num(m?.noKnownAllergy),
    noKnownAllergySent: num(m?.noKnownAllergySent),
    noTextCount: num(m?.noTextCount),
    latestNopen: m?.latestNopen ?? null,
    failures: logs.failures,
    lastSuccessAt: logs.lastSuccessAt,
  };
}
