// lib/dal/location-check.ts
// ─────────────────────────────────────────────────────────────
// Location: PERIKSA lokasi — murni BACA, tiga jenjang berantai:
//
//   ruangan (`location`)  →  kamar (`location_ruang_kamar`)  →  tempat tidur
//   (`location_tempat_tidur`)
//
// Baris ruangan dibuat trigger `organization_after_update` setelah Organization
// ruangannya terkirim; kamar & tempat tidur dibuat event SIMGOS
// `autoExecuteIhsMaster` (ruangKamarToLocation #19, ruangKamarTidurToLocation
// #23). partOf kamar/tempat tidur baru terisi setelah induknya terkirim.
// Yang diperiksa per jenjang: terkirim, siap, menunggu induk, nonaktif, tertahan,
// bercatatan; plus cakupan master ruangan, hunian tempat tidur, sinkron SIMGOS,
// dan galat kirim (delivery_logs).
//
// SIMGOS: hanya SELECT. DB kita: SELECT `delivery_logs` + `ihs_row_notes`.
// ─────────────────────────────────────────────────────────────

import { prisma } from "@/app/lib/db/prisma";
import { simgosQuery } from "@/app/lib/db/simgos";
import { num } from "./delivery-agg";
import { resourceFailures, type DeliveryFailure } from "./delivery-failures";

export interface LocationLevelCheck {
  total: number;
  sent: number;
  /** Belum terkirim, aktif, induk terkirim, flag kirim 1, tanpa catatan. */
  ready: number;
  /** Induk (ruangan / kamar) belum terkirim → partOf kosong. */
  waitingParent: number;
  /** Nonaktif di master SIMGOS — tidak perlu dikirim. */
  inactive: number;
  /** Aktif & induk ada, tetapi flag kirim 0 (mis. kelas layanan kosong). */
  held: number;
  /** Bercatatan → dilewati Kirim antrian & Auto kirim. */
  noted: number;
  /** Kunci baris belum terkirim per golongan (terbaru dulu, maks. 12). */
  keys: Partial<Record<"ready" | "waitingParent" | "inactive" | "held" | "noted", string[]>>;
}

export interface LocationCheck {
  room: LocationLevelCheck & {
    /** Ruangan aktif di master SIMGOS. */
    masterActive: number;
    /** Ruangan aktif tanpa baris Location: menunggu Organization-nya terkirim. */
    noRowWaitingOrg: number;
    /** …lainnya (Organization sudah terkirim tapi baris tak terbentuk). */
    noRowOther: string[];
  };
  kamar: LocationLevelCheck & { noClass: number };
  bed: LocationLevelCheck & {
    /** Tempat tidur aktif (semua baris) per hunian. */
    occupancy: { kosong: number; reservasi: number; terisi: number };
    /** Sudah terkirim tetapi ditandai berubah lagi di SIMGOS (flag kirim 1). */
    changedSinceSent: number;
  };
  sync: {
    eventEnabled: boolean | null;
    intervalMin: number | null;
    integrationOn: boolean | null;
    kamar: { lastAt: string | null; enabled: boolean; pending: number };
    bed: { lastAt: string | null; enabled: boolean; pending: number };
  };
  failures: DeliveryFailure[];
  lastSuccessAt: string | null;
}

type CountRow = { total: unknown; sent: unknown };
type RoomRow = { refId: string; send: unknown; rs: unknown };
type KamarRow = { refId: unknown; send: unknown; status: unknown; ref: string | null; noClass: unknown };
type BedRow = { refId: unknown; send: unknown; status: unknown; ref: string | null };
type MasterRow = { ID: string; orgSent: unknown };
type OccRow = { status: unknown; n: unknown; changed: unknown };
type SyncRow = { ID: unknown; lastAt: Date | string | null; st: unknown; pending: unknown };
type EventRow = { STATUS: string | null; INTERVAL_VALUE: unknown; INTERVAL_FIELD: string | null };
type IntegRow = { STATUS: unknown };

const KEY_LIMIT = 12;

function isoDate(v: Date | string | null): string | null {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const emptyLevel = (c: CountRow | undefined): LocationLevelCheck => ({
  total: num(c?.total),
  sent: num(c?.sent),
  ready: 0,
  waitingParent: 0,
  inactive: 0,
  held: 0,
  noted: 0,
  keys: {},
});

function add(level: LocationLevelCheck, cls: keyof LocationLevelCheck["keys"], key: string) {
  level[cls]++;
  const list = (level.keys[cls] ??= []);
  if (list.length < KEY_LIMIT) list.push(key);
}

/** partOf.reference ada & bukan JSON null. */
const hasRef = (ref: string | null) => ref != null && ref !== "" && ref !== "null";

/** Periksa lokasi (SELECT SIMGOS + log kirim + catatan). */
export async function checkLocation(): Promise<LocationCheck> {
  const count = (table: string) =>
    simgosQuery<CountRow>(
      `SELECT COUNT(*) AS total, SUM(id IS NOT NULL) AS sent FROM \`kemkes-ihs\`.\`${table}\``,
    );
  const [
    roomCount,
    kamarCount,
    bedCount,
    roomUnsent,
    kamarUnsent,
    bedUnsent,
    masterActive,
    masterNoRow,
    occupancy,
    sync,
    events,
    integ,
    notes,
    logs,
  ] = await Promise.all([
    count("location"),
    count("location_ruang_kamar"),
    count("location_tempat_tidur"),
    simgosQuery<RoomRow>(
      `SELECT l.refId, l.send, r.STATUS AS rs
         FROM \`kemkes-ihs\`.location l
         LEFT JOIN \`master\`.ruangan r ON r.ID = l.refId
        WHERE l.id IS NULL
        ORDER BY l.sendDate DESC`,
    ),
    simgosQuery<KamarRow>(
      `SELECT refId, send, status, JSON_UNQUOTE(JSON_EXTRACT(partOf, '$.reference')) AS ref,
              (extension IS NULL) AS noClass
         FROM \`kemkes-ihs\`.location_ruang_kamar
        WHERE id IS NULL
        ORDER BY sendDate DESC`,
    ),
    simgosQuery<BedRow>(
      `SELECT refId, send, status, JSON_UNQUOTE(JSON_EXTRACT(partOf, '$.reference')) AS ref
         FROM \`kemkes-ihs\`.location_tempat_tidur
        WHERE id IS NULL
        ORDER BY sendDate DESC`,
    ),
    simgosQuery<{ n: unknown }>("SELECT COUNT(*) AS n FROM `master`.ruangan WHERE STATUS = 1"),
    simgosQuery<MasterRow>(
      `SELECT r.ID, (o.id IS NOT NULL) AS orgSent
         FROM \`master\`.ruangan r
         LEFT JOIN \`kemkes-ihs\`.location l ON l.refId = r.ID
         LEFT JOIN \`kemkes-ihs\`.organization o ON o.refId = r.ID
        WHERE r.STATUS = 1 AND l.refId IS NULL
        ORDER BY r.ID`,
    ),
    simgosQuery<OccRow>(
      `SELECT status, COUNT(*) AS n, SUM(id IS NOT NULL AND send = 1) AS changed
         FROM \`kemkes-ihs\`.location_tempat_tidur
        GROUP BY status`,
    ),
    simgosQuery<SyncRow>(
      `SELECT s.ID, s.TANGGAL_TERAKHIR AS lastAt, s.STATUS AS st,
              CASE s.ID
                WHEN 19 THEN (SELECT COUNT(*) FROM \`master\`.ruang_kamar rk WHERE rk.TANGGAL > s.TANGGAL_TERAKHIR)
                ELSE (SELECT COUNT(*) FROM \`master\`.ruang_kamar_tidur rt WHERE rt.TANGGAL > s.TANGGAL_TERAKHIR)
              END AS pending
         FROM \`kemkes-ihs\`.sinkronisasi s
        WHERE s.ID IN (19, 23)`,
    ),
    simgosQuery<EventRow>(
      "SELECT STATUS, INTERVAL_VALUE, INTERVAL_FIELD FROM information_schema.EVENTS WHERE EVENT_NAME = 'autoExecuteIhsMaster' LIMIT 1",
    ).catch(() => [] as EventRow[]),
    // Event master hanya berjalan bila integrasi Satu Sehat (aplikasi.integrasi#7) aktif.
    simgosQuery<IntegRow>("SELECT STATUS FROM aplikasi.integrasi WHERE ID = 7 LIMIT 1").catch(() => [] as IntegRow[]),
    prisma.ihs_row_notes.findMany({
      where: { module: { in: ["location", "location-room", "location-bed"] } },
      select: { module: true, ref_key: true },
    }),
    resourceFailures("Location"),
  ]);

  const noted = new Set(notes.map((n) => `${n.module}:${n.ref_key}`));

  // ── Ruangan ──
  const room = {
    ...emptyLevel(roomCount[0]),
    masterActive: num(masterActive[0]?.n),
    noRowWaitingOrg: 0,
    noRowOther: [] as string[],
  };
  for (const r of roomUnsent) {
    const key = String(r.refId);
    // Ruangan nonaktif (atau terhapus) di master → tidak perlu dikirim.
    if (r.rs == null || num(r.rs) !== 1) add(room, "inactive", key);
    else if (noted.has(`location:${key}`)) add(room, "noted", key);
    else if (num(r.send) === 1) add(room, "ready", key);
    else add(room, "held", key);
  }
  for (const m of masterNoRow) {
    if (num(m.orgSent) === 1) room.noRowOther.push(String(m.ID));
    else room.noRowWaitingOrg++;
  }

  // ── Kamar ──
  const kamar = { ...emptyLevel(kamarCount[0]), noClass: 0 };
  for (const r of kamarUnsent) {
    const key = String(r.refId);
    if (num(r.noClass) === 1) kamar.noClass++;
    if (r.status != null && num(r.status) === 0) add(kamar, "inactive", key);
    else if (!hasRef(r.ref)) add(kamar, "waitingParent", key);
    else if (noted.has(`location-room:${key}`)) add(kamar, "noted", key);
    else if (num(r.send) === 1) add(kamar, "ready", key);
    else add(kamar, "held", key);
  }

  // ── Tempat tidur ──
  const occ = { kosong: 0, reservasi: 0, terisi: 0 };
  let changedSinceSent = 0;
  for (const o of occupancy) {
    const n = num(o.n);
    changedSinceSent += num(o.changed);
    const st = num(o.status);
    if (st === 1) occ.kosong += n;
    else if (st === 2) occ.reservasi += n;
    else if (st === 3) occ.terisi += n;
  }
  const bed = { ...emptyLevel(bedCount[0]), occupancy: occ, changedSinceSent };
  for (const r of bedUnsent) {
    const key = String(r.refId);
    if (num(r.status) === 0) add(bed, "inactive", key);
    else if (!hasRef(r.ref)) add(bed, "waitingParent", key);
    else if (noted.has(`location-bed:${key}`)) add(bed, "noted", key);
    else if (num(r.send) === 1) add(bed, "ready", key);
    else add(bed, "held", key);
  }

  const syncOf = (id: number) => {
    const s = sync.find((x) => num(x.ID) === id);
    return { lastAt: isoDate(s?.lastAt ?? null), enabled: num(s?.st) === 1, pending: num(s?.pending) };
  };
  const ev = events[0];
  const intervalMin =
    ev && ev.INTERVAL_FIELD === "MINUTE" ? num(ev.INTERVAL_VALUE) : ev && ev.INTERVAL_FIELD === "HOUR" ? num(ev.INTERVAL_VALUE) * 60 : null;

  return {
    room,
    kamar,
    bed,
    sync: {
      eventEnabled: ev ? ev.STATUS === "ENABLED" : null,
      intervalMin,
      integrationOn: integ[0] ? num(integ[0].STATUS) === 1 : null,
      kamar: syncOf(19),
      bed: syncOf(23),
    },
    failures: logs.failures,
    lastSuccessAt: logs.lastSuccessAt,
  };
}
