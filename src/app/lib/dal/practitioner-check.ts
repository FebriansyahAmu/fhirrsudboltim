// lib/dal/practitioner-check.ts
// ─────────────────────────────────────────────────────────────
// Practitioner: PERIKSA tenaga kesehatan — murni BACA.
//
// Baris `kemkes-ihs.practitioner` (refId = NIK KTP pegawai) dibuat event SIMGOS
// `autoExecuteIhsMaster` → `pegawaiToPractitioner` (tiap 2 menit, pegawai yang
// berubah setelah `sinkronisasi#3`), lalu bridge SIMGOS mencari ID nakes by NIK.
// Practitioner tidak pernah dibuat dari faskes — yang belum ber-ID hanya bisa
// dicari ulang. Yang diperiksa:
//   • cakupan: dokter aktif, pegawai aktif ber-KTP, dan per profesi;
//   • belum ber-ID: NIK tidak valid · NIK tak cocok KTP pegawai mana pun ·
//     pegawai nonaktif · tidak ditemukan (per profesi; Administrasi wajar);
//   • sinkron master pegawai (tanggal terakhir, pegawai lebih baru, tanpa baris);
//   • riwayat cari dari aplikasi (delivery_logs GET).
//
// SIMGOS: hanya SELECT. DB kita: SELECT `delivery_logs` + `ihs_row_notes`.
// ─────────────────────────────────────────────────────────────

import { prisma } from "@/app/lib/db/prisma";
import { simgosQuery } from "@/app/lib/db/simgos";
import { num } from "./delivery-agg";

export type PractitionerClass = "invalid" | "orphan" | "inactive" | "notFound";

export interface PractitionerGroup {
  count: number;
  /** …di antaranya bercatatan (dilewati Cari antrian & Auto cari). */
  noted: number;
  /** NIK, terbaru dulu. */
  keys: string[];
}

export interface PractitionerCheck {
  total: number;
  resolved: number;
  groups: Record<PractitionerClass, PractitionerGroup>;
  /** Tidak ditemukan per profesi; `nakes=false` untuk Administrasi / tanpa profesi. */
  notFoundByProfesi: { label: string; count: number; nakes: boolean }[];
  doctors: { active: number; resolved: number; noKtp: number };
  staff: { active: number; noKtp: number; withKtp: number; resolved: number; noRow: number };
  /** Pegawai aktif ber-KTP per profesi (urut jumlah). */
  profesi: { label: string; total: number; resolved: number }[];
  sync: { lastAt: string | null; enabled: boolean; pending: number; eventEnabled: boolean | null; intervalMin: number | null };
  logs: { searched: number; found: number; notFound: number; lastSearchAt: string | null };
}

const NIK_RE = /^\d{16}$/;
/** Profesi bukan tenaga kesehatan (referensi JENIS=36). */
const NON_NAKES = new Set(["Administrasi"]);

type MainRow = { total: unknown; resolved: unknown };
type UnresolvedRow = { refId: unknown; nmatch: unknown; st: unknown; profesi: string | null };
type DoctorRow = { n: unknown; ok: unknown; noktp: unknown };
type StaffRow = { n: unknown; noktp: unknown; withktp: unknown; ok: unknown; norow: unknown };
type ProfRow = { profesi: string | null; n: unknown; ok: unknown };
type SyncRow = { lastAt: Date | string | null; st: unknown; pending: unknown };
type EventRow = { STATUS: string | null; INTERVAL_VALUE: unknown; INTERVAL_FIELD: string | null };
type LogRow = { endpoint: string; status: string; total: unknown };

const emptyGroup = (): PractitionerGroup => ({ count: 0, noted: 0, keys: [] });

/** NIK dari endpoint GET `…identifier=…/nik|<NIK>` (bisa ter-encode). */
function nikOfEndpoint(ep: string): string | null {
  let s = ep;
  try {
    s = decodeURIComponent(ep);
  } catch {
    /* biarkan apa adanya */
  }
  const m = /\/nik\|(\d{16})/.exec(s);
  return m ? m[1] : null;
}

function isoDate(v: Date | string | null): string | null {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Periksa tenaga kesehatan (SELECT SIMGOS + log kirim + catatan). */
export async function checkPractitioner(): Promise<PractitionerCheck> {
  const ktpJoin = "pegawai.kartu_identitas ki ON ki.NIP = mp.NIP AND ki.JENIS = 1";

  const [main, unresolved, doctors, staff, prof, sync, events, logs, notes] = await Promise.all([
    simgosQuery<MainRow>(
      "SELECT COUNT(*) AS total, SUM(id IS NOT NULL AND id <> '') AS resolved FROM `kemkes-ihs`.practitioner",
    ),
    // Belum ber-ID (puluhan): cocokkan NIK ke KTP pegawai → status & profesi.
    simgosQuery<UnresolvedRow>(
      `SELECT pr.refId, COUNT(DISTINCT mp.NIP) AS nmatch, MAX(mp.STATUS) AS st,
              SUBSTRING_INDEX(GROUP_CONCAT(r.DESKRIPSI ORDER BY mp.STATUS DESC SEPARATOR '|'), '|', 1) AS profesi
         FROM \`kemkes-ihs\`.practitioner pr
         LEFT JOIN pegawai.kartu_identitas ki ON ki.NOMOR = pr.refId AND ki.JENIS = 1
         LEFT JOIN \`master\`.pegawai mp ON mp.NIP = ki.NIP
         LEFT JOIN \`master\`.referensi r ON r.JENIS = 36 AND r.ID = mp.PROFESI
        WHERE pr.id IS NULL OR pr.id = ''
        GROUP BY pr.refId
        ORDER BY MAX(pr.getDate) DESC`,
    ),
    simgosQuery<DoctorRow>(
      `SELECT COUNT(DISTINCT d.NIP) AS n,
              COUNT(DISTINCT IF(pr.id IS NOT NULL AND pr.id <> '', d.NIP, NULL)) AS ok,
              COUNT(DISTINCT IF(ki.ID IS NULL, d.NIP, NULL)) AS noktp
         FROM \`master\`.dokter d
         JOIN \`master\`.pegawai mp ON mp.NIP = d.NIP
         LEFT JOIN ${ktpJoin}
         LEFT JOIN \`kemkes-ihs\`.practitioner pr ON pr.refId = ki.NOMOR
        WHERE d.STATUS = 1`,
    ),
    simgosQuery<StaffRow>(
      `SELECT COUNT(DISTINCT mp.NIP) AS n,
              COUNT(DISTINCT IF(ki.ID IS NULL, mp.NIP, NULL)) AS noktp,
              COUNT(DISTINCT IF(ki.ID IS NOT NULL, mp.NIP, NULL)) AS withktp,
              COUNT(DISTINCT IF(pr.id IS NOT NULL AND pr.id <> '', mp.NIP, NULL)) AS ok,
              COUNT(DISTINCT IF(ki.ID IS NOT NULL AND pr.refId IS NULL, mp.NIP, NULL)) AS norow
         FROM \`master\`.pegawai mp
         LEFT JOIN ${ktpJoin}
         LEFT JOIN \`kemkes-ihs\`.practitioner pr ON pr.refId = ki.NOMOR
        WHERE mp.STATUS = 1`,
    ),
    simgosQuery<ProfRow>(
      `SELECT r.DESKRIPSI AS profesi, COUNT(DISTINCT mp.NIP) AS n,
              COUNT(DISTINCT IF(pr.id IS NOT NULL AND pr.id <> '', mp.NIP, NULL)) AS ok
         FROM \`master\`.pegawai mp
         JOIN ${ktpJoin}
         LEFT JOIN \`master\`.referensi r ON r.JENIS = 36 AND r.ID = mp.PROFESI
         LEFT JOIN \`kemkes-ihs\`.practitioner pr ON pr.refId = ki.NOMOR
        WHERE mp.STATUS = 1
        GROUP BY r.DESKRIPSI
        ORDER BY n DESC`,
    ),
    simgosQuery<SyncRow>(
      `SELECT s.TANGGAL_TERAKHIR AS lastAt, s.STATUS AS st,
              (SELECT COUNT(DISTINCT mp.NIP) FROM \`master\`.pegawai mp JOIN ${ktpJoin}
                WHERE mp.TANGGAL > s.TANGGAL_TERAKHIR) AS pending
         FROM \`kemkes-ihs\`.sinkronisasi s
        WHERE s.ID = 3`,
    ),
    simgosQuery<EventRow>(
      "SELECT STATUS, INTERVAL_VALUE, INTERVAL_FIELD FROM information_schema.EVENTS WHERE EVENT_NAME = 'autoExecuteIhsMaster' LIMIT 1",
    ).catch(() => [] as EventRow[]),
    prisma.$queryRaw<LogRow[]>`
      SELECT endpoint, status, JSON_EXTRACT(response, '$.total') AS total
        FROM delivery_logs
       WHERE resource_type = 'Practitioner' AND method = 'GET'
       ORDER BY sent_at`,
    prisma.ihs_row_notes.findMany({ where: { module: "practitioner" }, select: { ref_key: true } }),
  ]);

  const noted = new Set(notes.map((n) => n.ref_key));
  const groups: Record<PractitionerClass, PractitionerGroup> = {
    invalid: emptyGroup(),
    orphan: emptyGroup(),
    inactive: emptyGroup(),
    notFound: emptyGroup(),
  };
  const byProfesi = new Map<string, number>();
  for (const u of unresolved) {
    const nik = String(u.refId ?? "");
    const cls: PractitionerClass = !NIK_RE.test(nik)
      ? "invalid"
      : num(u.nmatch) === 0
        ? "orphan"
        : num(u.st) !== 1
          ? "inactive"
          : "notFound";
    const g = groups[cls];
    g.count++;
    if (noted.has(nik)) g.noted++;
    g.keys.push(nik);
    if (cls === "notFound") {
      const label = u.profesi || "Tanpa profesi";
      byProfesi.set(label, (byProfesi.get(label) ?? 0) + 1);
    }
  }

  // Hasil cari terakhir per NIK dari aplikasi (log urut waktu → terakhir menang).
  const lastByNik = new Map<string, boolean>();
  let lastSearchAt: string | null = null;
  for (const l of logs) {
    const nik = nikOfEndpoint(l.endpoint);
    if (!nik || l.status !== "success") continue;
    lastByNik.set(nik, num(l.total) > 0);
  }
  if (lastByNik.size > 0) {
    const last = await prisma.delivery_logs.findFirst({
      where: { resource_type: "Practitioner", method: "GET", status: "success" },
      orderBy: { sent_at: "desc" },
      select: { sent_at: true },
    });
    lastSearchAt = last ? last.sent_at.toISOString() : null;
  }
  const found = [...lastByNik.values()].filter(Boolean).length;

  const d = doctors[0];
  const s = staff[0];
  const sy = sync[0];
  const ev = events[0];
  return {
    total: num(main[0]?.total),
    resolved: num(main[0]?.resolved),
    groups,
    notFoundByProfesi: [...byProfesi.entries()]
      .map(([label, count]) => ({ label, count, nakes: !NON_NAKES.has(label) && label !== "Tanpa profesi" }))
      .sort((a, b) => b.count - a.count),
    doctors: { active: num(d?.n), resolved: num(d?.ok), noKtp: num(d?.noktp) },
    staff: {
      active: num(s?.n),
      noKtp: num(s?.noktp),
      withKtp: num(s?.withktp),
      resolved: num(s?.ok),
      noRow: num(s?.norow),
    },
    profesi: prof.map((p) => ({ label: p.profesi || "Tanpa profesi", total: num(p.n), resolved: num(p.ok) })),
    sync: {
      lastAt: isoDate(sy?.lastAt ?? null),
      enabled: num(sy?.st) === 1,
      pending: num(sy?.pending),
      eventEnabled: ev ? ev.STATUS === "ENABLED" : null,
      intervalMin: ev && ev.INTERVAL_FIELD === "MINUTE" ? num(ev.INTERVAL_VALUE) : null,
    },
    logs: { searched: lastByNik.size, found, notFound: lastByNik.size - found, lastSearchAt },
  };
}
