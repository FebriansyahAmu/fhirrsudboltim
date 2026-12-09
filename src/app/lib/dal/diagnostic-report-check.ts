// lib/dal/diagnostic-report-check.ts
// ─────────────────────────────────────────────────────────────
// DiagnosticReport (laporan lab): PERIKSA kesiapan kirim — murni BACA.
//
// Baris `diagnostic_report` DIBUAT prosedur `catatanHasilLabToDignosticReport`
// yang dipanggil trigger `observation_after_update` setiap Observation lab
// (jenis 6) terkirim. Prosedur menyusun SELURUH payload: basedOn/encounter dari
// ServiceRequest, specimen, subject, kode LOINC, status `final`, waktu final
// hasil, performer = [Organization, dokter penulis `catatan_hasil_lab`], dan
// result[] = Observation lab tindakan itu yang SUDAH terkirim. Observation yang
// terkirim belakangan memperbarui result[] laporan yang belum terkirim.
// Yang diperiksa:
//   • siap & lengkap (performer ada + semua Observation lab terkirim + tanpa catatan);
//   • hasil belum lengkap — masih ada Observation lab tindakan itu yang belum
//     terkirim (tidak menahan antrean, hanya informasi);
//   • tanpa performer (Rule 10384) — 2026+ bisa diisi sakelar Performer default,
//     2025 ke bawah tidak;
//   • bercatatan, rentang antrean, tanpa kesimpulan;
//   • galat & kirim sukses terakhir dari log kirim.
//
// SIMGOS: hanya SELECT (`simgosQuery`). DB kita: SELECT `ihs_row_notes` +
// `delivery_logs`. Tidak menulis apa pun.
// ─────────────────────────────────────────────────────────────

import { prisma } from "@/app/lib/db/prisma";
import { simgosQuery } from "@/app/lib/db/simgos";
import { isYear2026OrLater } from "@/app/lib/ihs/servicerequest-performer";
import { num } from "./delivery-agg";
import { resourceFailures, type DeliveryFailure } from "./delivery-failures";

export interface DiagnosticReportCheck {
  total: number;
  sent: number;
  /** Belum terkirim, performer ada, semua Observation lab terkirim, tanpa catatan. */
  readyOk: number;
  /** Belum terkirim (performer ada, tanpa catatan) yang Observation lab-nya belum semua terkirim. */
  incomplete: number;
  /** Jumlah Observation lab belum terkirim di laporan-laporan tersebut. */
  incompleteObs: number;
  /** Belum terkirim tanpa performer — pasti ditolak (Rule 10384). */
  noPerformer: number;
  /** …di antaranya data 2026+ (bisa diisi sakelar Performer default). */
  noPerformerFixable: number;
  /** Belum terkirim yang bercatatan (dilewati Kirim antrian & Auto kirim). */
  noted: number;
  notedYellow: number;
  /** …di antaranya baris tanpa performer (catatan dari galat 10384). */
  notedNoPerformer: number;
  /** Bercatatan, tanpa performer, data 2026+ → hapus catatan setelah sakelar aktif. */
  notedFixable: number;
  /** Belum terkirim yang ditahan SIMGOS (send=0) — informasi, tak menahan antrean. */
  held: number;
  backlogOldest: string | null;
  backlogLatest: string | null;
  /** Seluruh data tanpa kesimpulan (conclusion kosong) — opsional. */
  noConclusion: number;
  /** Seluruh data per kategori (kode v2-0074). */
  categories: { code: string; total: number }[];
  latestNopen: string | null;
  failures: DeliveryFailure[];
  lastSuccessAt: string | null;
}

const SENT = "(d.id IS NOT NULL AND d.id <> '')";
const KEY_RE = /^\d{1,15}$/;
const NOPEN_RE = /^\d{1,10}$/;

type MainRow = Record<"total" | "sent" | "noConclusion", unknown> & { latestNopen: string | null };
type CatRow = { code: string | null; total: unknown };
type UnsentRow = { refId: unknown; nopen: string; send: unknown; perf: unknown; obsUnsent: unknown };

/** Periksa kesiapan kirim DiagnosticReport (SELECT agregat + per-baris belum terkirim + catatan + log). */
export async function checkDiagnosticReport(): Promise<DiagnosticReportCheck> {
  const mainSql = `
    SELECT
      COUNT(*) AS total,
      SUM(${SENT}) AS sent,
      SUM(d.conclusion IS NULL OR TRIM(d.conclusion) = '') AS noConclusion,
      MAX(d.nopen) AS latestNopen
    FROM \`kemkes-ihs\`.diagnostic_report d`;

  const catSql = `
    SELECT JSON_UNQUOTE(JSON_EXTRACT(d.category, '$[0].coding[0].code')) AS code, COUNT(*) AS total
    FROM \`kemkes-ihs\`.diagnostic_report d
    GROUP BY 1
    ORDER BY total DESC`;

  // Belum terkirim per baris (ratusan). Observation lab tindakan = hasil_lab
  // dengan TINDAKAN_MEDIS = refId laporan (sama dengan subquery prosedur).
  const unsentSql = `
    SELECT d.refId, d.nopen, d.send,
      (d.performer IS NOT NULL AND JSON_LENGTH(d.performer) > 0) AS perf,
      (SELECT COUNT(*)
         FROM \`kemkes-ihs\`.observation ob
         JOIN layanan.hasil_lab hl ON hl.ID = ob.refId
        WHERE ob.jenis = 6 AND hl.TINDAKAN_MEDIS = d.refId
          AND (ob.id IS NULL OR ob.id = '')) AS obsUnsent
    FROM \`kemkes-ihs\`.diagnostic_report d
    WHERE NOT ${SENT}`;

  const [mainRows, catRows, unsentRows, notes, logs] = await Promise.all([
    simgosQuery<MainRow>(mainSql),
    simgosQuery<CatRow>(catSql),
    simgosQuery<UnsentRow>(unsentSql),
    prisma.ihs_row_notes.findMany({ where: { module: "diagnostic-report" }, select: { ref_key: true, mark: true } }),
    resourceFailures("DiagnosticReport"),
  ]);
  const noteByKey = new Map(notes.filter((n) => KEY_RE.test(n.ref_key)).map((n) => [n.ref_key, n.mark]));

  let readyOk = 0;
  let incomplete = 0;
  let incompleteObs = 0;
  let noPerformer = 0;
  let noPerformerFixable = 0;
  let noted = 0;
  let notedYellow = 0;
  let notedNoPerformer = 0;
  let notedFixable = 0;
  let held = 0;
  let oldest: string | null = null;
  let latest: string | null = null;

  // Catatan (DB kita) tidak dijoin ke SIMGOS → dihitung di sini.
  for (const r of unsentRows) {
    const key = String(r.refId).trim();
    const perf = num(r.perf) === 1;
    const obsUnsent = num(r.obsUnsent);
    const fixable = !perf && isYear2026OrLater(r.nopen);
    const isNoted = noteByKey.has(key);
    if (!perf) {
      noPerformer++;
      if (fixable) noPerformerFixable++;
    }
    if (isNoted) {
      noted++;
      if (noteByKey.get(key) === "kuning") notedYellow++;
      if (!perf) notedNoPerformer++;
      if (fixable) notedFixable++;
    }
    if (num(r.send) !== 1) held++;
    if (perf && !isNoted) {
      if (obsUnsent > 0) {
        incomplete++;
        incompleteObs += obsUnsent;
      } else {
        readyOk++;
      }
    }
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
    incomplete,
    incompleteObs,
    noPerformer,
    noPerformerFixable,
    noted,
    notedYellow,
    notedNoPerformer,
    notedFixable,
    held,
    backlogOldest: oldest,
    backlogLatest: latest,
    noConclusion: num(m?.noConclusion),
    categories: catRows.filter((c) => c.code).map((c) => ({ code: String(c.code), total: num(c.total) })),
    latestNopen: m?.latestNopen ?? null,
    failures: logs.failures,
    lastSuccessAt: logs.lastSuccessAt,
  };
}
