// lib/dal/patient-check.ts
// ─────────────────────────────────────────────────────────────
// Patient: PERIKSA pasien belum terkirim — murni BACA.
//
// Baris `kemkes-ihs.patient` dibuat prosedur `pasienToPatient` (refId = NORM,
// nik = NIK KTP saat itu) dan diselesaikan bridge SIMGOS dengan GET by NIK.
// Baris yang belum punya id = NIK tak ditemukan di Satu Sehat; kolom JSON-nya
// kosong, jadi aplikasi merakit payload POST (Create by NIK) dari master.
// Yang diperiksa, per pasien belum terkirim, dari HASIL KIRIM TERAKHIR di log:
//   • NIK tidak valid (kosong / bukan 16 digit / nol semua) — perbaiki di SIMGOS;
//   • NIK tidak ada di Dukcapil ("Citizen Not Exists") — perbaiki di SIMGOS;
//   • data tidak cocok Dukcapil (nama / tanggal lahir / jenis kelamin);
//   • sudah ada di Satu Sehat (duplikat 20002) → cari ID by NIK;
//   • kode desa ditolak (Rule 10621) → sakelar "Lewati kode desa ditolak";
//   • sisanya siap kirim (termasuk yang belum pernah dicoba).
// Ditambah NIK staging basi (≠ NIK master), catatan baris, dan Encounter yang
// tertahan menunggu pasien ini.
//
// SIMGOS: hanya SELECT. DB kita: SELECT `delivery_logs` + `ihs_row_notes`.
// ─────────────────────────────────────────────────────────────

import { prisma } from "@/app/lib/db/prisma";
import { simgosQuery } from "@/app/lib/db/simgos";
import { getRejectedVillageCodes, villageCodesOf } from "@/app/lib/ihs/patient-village";
import { num } from "./delivery-agg";

export type PatientClass = "invalid-nik" | "citizen" | "mismatch" | "exists" | "village" | "ready";
export type MismatchField = "nama" | "tanggal_lahir" | "jenis_kelamin";

export interface PatientGroup {
  count: number;
  /** …di antaranya bercatatan (dilewati Kirim antrian & Auto kirim). */
  noted: number;
  /** NORM, terbaru dulu. */
  keys: string[];
}

export interface PatientCheck {
  total: number;
  sent: number;
  unsent: number;
  groups: Record<PatientClass, PatientGroup>;
  mismatch: Record<MismatchField, number>;
  /** Siap kirim yang belum pernah dicoba sama sekali. */
  neverTried: number;
  /** NIK staging berbeda dengan NIK master (GET bridge memakai NIK lama). */
  staleNik: PatientGroup;
  /** Sasaran "Cari ID by NIK": sudah ada di Satu Sehat + NIK basi (NIK = master). */
  resolveTargets: { key: string; nik: string }[];
  /** Kode desa yang pernah ditolak Rule 10621 (dipelajari dari log). */
  rejectedVillageCodes: number;
  /** Encounter belum terkirim milik pasien-pasien ini. */
  encounters: { unsent: number; unsent2026: number; patients2026: number };
  lastSuccessAt: string | null;
}

const NIK_RE = /^\d{16}$/;
const KEY_RE = /^\d{1,10}$/;

type UnsentRow = { refId: unknown; nik: string | null; mnik: string | null; address: unknown };
type MainRow = { total: unknown; sent: unknown };
type EncRow = { unsent: unknown; unsent2026: unknown; patients2026: unknown };
type LogRow = {
  method: string;
  status: string;
  endpoint: string;
  pnik: string | null;
  total: unknown;
  msg: string | null;
};

type Outcome =
  | { kind: "ok" | "get-found" | "get-empty" | "exists" | "citizen" | "village" | "other" }
  | { kind: "mismatch"; field: MismatchField };

/** Hasil satu kiriman Patient → kategori (lihat log galat 2026). */
function classify(l: LogRow): Outcome {
  if (l.status === "success") {
    if (l.method !== "GET") return { kind: "ok" };
    return num(l.total) > 0 ? { kind: "get-found" } : { kind: "get-empty" };
  }
  const m = l.msg ?? "";
  if (/RuleNumber: 20002|Patient data exists/i.test(m)) return { kind: "exists" };
  if (/Citizen Not Exists|Failed to get citizen/i.test(m)) return { kind: "citizen" };
  const mm = /^(nama_lengkap|tanggal_lahir|jenis_kelamin) TIDAK SESUAI/i.exec(m);
  if (mm) {
    const f = mm[1].toLowerCase();
    return { kind: "mismatch", field: f === "nama_lengkap" ? "nama" : (f as MismatchField) };
  }
  if (/RuleNumber: 10621/.test(m)) return { kind: "village" };
  return { kind: "other" };
}

/** NIK sebuah log: identifier payload POST, atau parameter `identifier` GET. */
function nikOfLog(l: LogRow): string | null {
  if (l.pnik && NIK_RE.test(l.pnik)) return l.pnik;
  let ep = l.endpoint;
  try {
    ep = decodeURIComponent(ep);
  } catch {
    /* biarkan apa adanya */
  }
  const m = /\/nik\|(\d{16})/.exec(ep);
  return m ? m[1] : null;
}

function parseJson(v: unknown): unknown {
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}

const emptyGroup = (): PatientGroup => ({ count: 0, noted: 0, keys: [] });

/** Periksa pasien belum terkirim (SELECT SIMGOS + log kirim + catatan). */
export async function checkPatient(): Promise<PatientCheck> {
  const mainSql = `
    SELECT COUNT(*) AS total, SUM(p.id IS NOT NULL AND p.id <> '') AS sent
      FROM \`kemkes-ihs\`.patient p`;

  // Belum terkirim (ratusan): NIK staging vs NIK KTP master + alamat master
  // (fungsi SIMGOS yang sama dengan trigger) untuk deteksi kode desa ditolak.
  const unsentSql = `
    SELECT p.refId, p.nik, kip.NOMOR AS mnik,
           \`kemkes-ihs\`.getPatientAddress(p.refId) AS address
      FROM \`kemkes-ihs\`.patient p
      LEFT JOIN \`master\`.kartu_identitas_pasien kip ON kip.NORM = p.refId AND kip.JENIS = 1
     WHERE p.id IS NULL OR p.id = ''
     ORDER BY p.refId DESC`;

  // Encounter belum terkirim yang pasiennya belum punya IHS id.
  const encSql = `
    SELECT COUNT(*) AS unsent,
           SUM(pd.TANGGAL >= '2026-01-01') AS unsent2026,
           COUNT(DISTINCT IF(pd.TANGGAL >= '2026-01-01', p.refId, NULL)) AS patients2026
      FROM \`kemkes-ihs\`.encounter e
      JOIN pendaftaran.pendaftaran pd ON pd.NOMOR = e.refId
      JOIN \`kemkes-ihs\`.patient p ON p.refId = pd.NORM
     WHERE (p.id IS NULL OR p.id = '') AND (e.id IS NULL OR e.id = '')`;

  const [mainRows, unsentRows, encRows, logs, notes, rejected, lastOk] = await Promise.all([
    simgosQuery<MainRow>(mainSql),
    simgosQuery<UnsentRow>(unsentSql),
    simgosQuery<EncRow>(encSql),
    prisma.$queryRaw<LogRow[]>`
      SELECT method, status, endpoint,
             JSON_UNQUOTE(JSON_EXTRACT(payload, '$.identifier[0].value')) AS pnik,
             JSON_EXTRACT(response, '$.total') AS total,
             COALESCE(JSON_UNQUOTE(JSON_EXTRACT(response, '$.issue[0].details.text')),
                      JSON_UNQUOTE(JSON_EXTRACT(response, '$.issue[0].diagnostics'))) AS msg
        FROM delivery_logs
       WHERE resource_type = 'Patient'
       ORDER BY sent_at`,
    prisma.ihs_row_notes.findMany({ where: { module: "patient" }, select: { ref_key: true } }),
    getRejectedVillageCodes(),
    prisma.delivery_logs.findFirst({
      where: { resource_type: "Patient", status: "success", method: "POST" },
      orderBy: { sent_at: "desc" },
      select: { sent_at: true },
    }),
  ]);

  // Hasil terakhir per NIK (log urut waktu → yang terakhir menang).
  const lastByNik = new Map<string, Outcome>();
  for (const l of logs) {
    const nik = nikOfLog(l);
    if (nik) lastByNik.set(nik, classify(l));
  }
  const noted = new Set(notes.map((n) => n.ref_key).filter((k) => KEY_RE.test(k)));

  const groups: Record<PatientClass, PatientGroup> = {
    "invalid-nik": emptyGroup(),
    citizen: emptyGroup(),
    mismatch: emptyGroup(),
    exists: emptyGroup(),
    village: emptyGroup(),
    ready: emptyGroup(),
  };
  const mismatch: Record<MismatchField, number> = { nama: 0, tanggal_lahir: 0, jenis_kelamin: 0 };
  const staleNik = emptyGroup();
  const resolveTargets: { key: string; nik: string }[] = [];
  let neverTried = 0;

  const add = (g: PatientGroup, key: string, isNoted: boolean) => {
    g.count++;
    if (isNoted) g.noted++;
    g.keys.push(key);
  };

  for (const r of unsentRows) {
    const key = String(r.refId);
    if (!KEY_RE.test(key)) continue;
    const isNoted = noted.has(key);
    const stagingNik = r.nik ? String(r.nik).trim() : "";
    const masterNik = r.mnik ? String(r.mnik).trim() : "";
    const nik = masterNik || stagingNik;
    const nikOk = NIK_RE.test(nik) && !/^0+$/.test(nik);
    const stale = !!masterNik && !!stagingNik && masterNik !== stagingNik;
    // Hasil terakhir: utamakan NIK master (yang dipakai payload), lalu NIK staging.
    const last = lastByNik.get(masterNik) ?? lastByNik.get(stagingNik) ?? null;
    const hasRejectedVillage = villageCodesOf({ address: parseJson(r.address) }).some((c) => rejected.has(c));

    if (stale) add(staleNik, key, isNoted);

    let cls: PatientClass;
    if (!nikOk) cls = "invalid-nik";
    else if (last?.kind === "citizen") cls = "citizen";
    else if (last?.kind === "mismatch") {
      cls = "mismatch";
      mismatch[last.field]++;
    } else if (last?.kind === "exists") cls = "exists";
    else if (last?.kind === "village" || hasRejectedVillage) cls = "village";
    else {
      cls = "ready";
      if (!last) neverTried++;
    }
    add(groups[cls], key, isNoted);
    if (nikOk && (cls === "exists" || stale) && !resolveTargets.some((t) => t.key === key)) {
      resolveTargets.push({ key, nik });
    }
  }

  const m = mainRows[0];
  const e = encRows[0];
  const total = num(m?.total);
  const sent = num(m?.sent);
  return {
    total,
    sent,
    unsent: total - sent,
    groups,
    mismatch,
    neverTried,
    staleNik,
    resolveTargets,
    rejectedVillageCodes: rejected.size,
    encounters: {
      unsent: num(e?.unsent),
      unsent2026: num(e?.unsent2026),
      patients2026: num(e?.patients2026),
    },
    lastSuccessAt: lastOk ? lastOk.sent_at.toISOString() : null,
  };
}
