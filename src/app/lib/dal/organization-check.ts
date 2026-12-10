// lib/dal/organization-check.ts
// ─────────────────────────────────────────────────────────────
// Organization: PERIKSA organisasi — murni BACA.
//
// Unit SIMGOS (master.ruangan) berjenjang lewat kodenya: induk = kode tanpa 2
// digit terakhir (RS 1 → bidang 3 → instalasi 5 → unit 7 → ruangan 9 digit).
// Baris `kemkes-ihs.organization` dibuat event `autoExecuteIhsMaster`
// (ruanganToOrganization, sinkronisasi #1); partOf/type baru terisi trigger
// setelah induknya ber-id. Yang diperiksa: cakupan per jenjang, belum terkirim
// (siap / menunggu induk / tertahan / nonaktif / bercatatan), status basi vs
// master (perlu PUT), unit terkirim tanpa baris Location, sinkron SIMGOS, dan
// galat kirim (delivery_logs).
//
// SIMGOS: hanya SELECT. DB kita: SELECT `delivery_logs` + `ihs_row_notes`.
// ─────────────────────────────────────────────────────────────

import { prisma } from "@/app/lib/db/prisma";
import { simgosQuery } from "@/app/lib/db/simgos";
import { num } from "./delivery-agg";
import { resourceFailures, type DeliveryFailure } from "./delivery-failures";

export type OrgKeyClass = "ready" | "waitingParent" | "held" | "inactive" | "noted";

export interface OrganizationLevelCheck {
  /** Panjang kode unit (1/3/5/7/9). */
  digits: number;
  total: number;
  sent: number;
  /** Unit aktif di master SIMGOS pada jenjang ini. */
  masterActive: number;
  /** Unit aktif di master yang sudah terkirim (pembilang meter cakupan). */
  sentActive: number;
}

export interface OrganizationCheck {
  levels: OrganizationLevelCheck[];
  total: number;
  sent: number;
  /** Belum terkirim per golongan + contoh kunci (terbaru dulu, maks. 12). */
  unsent: Record<OrgKeyClass, number>;
  keys: Partial<Record<OrgKeyClass, string[]>>;
  /** Terkirim, tetapi status aktif staging ≠ master (Satu Sehat kemungkinan basi). */
  drift: { count: number; keys: string[]; toInactive: number };
  /** Terkirim tanpa baris Location (selain induk RS). */
  noLocation: { count: number; keys: string[] };
  /** Ruangan aktif di master tanpa baris organization. */
  masterNoRow: { count: number; keys: string[] };
  sync: {
    eventEnabled: boolean | null;
    intervalMin: number | null;
    integrationOn: boolean | null;
    lastAt: string | null;
    enabled: boolean;
    pending: number;
  };
  failures: DeliveryFailure[];
  lastSuccessAt: string | null;
}

type UnitRow = {
  refId: string;
  sent: unknown;
  send: unknown;
  active: unknown;
  ref: string | null;
  mst: unknown;
  hasLoc: unknown;
};
type MasterRow = { ID: string; STATUS: unknown };
type SyncRow = { lastAt: Date | string | null; st: unknown; pending: unknown };
type EventRow = { STATUS: string | null; INTERVAL_VALUE: unknown; INTERVAL_FIELD: string | null };
type IntegRow = { STATUS: unknown };

const KEY_LIMIT = 12;
const LEVEL_DIGITS = [1, 3, 5, 7, 9];

function isoDate(v: Date | string | null): string | null {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const push = (list: string[], key: string) => {
  if (list.length < KEY_LIMIT) list.push(key);
};

/** partOf.reference ada & bukan JSON null. */
const hasRef = (ref: string | null) => ref != null && ref !== "" && ref !== "null";

/** Periksa organisasi (SELECT SIMGOS + log kirim + catatan). */
export async function checkOrganization(): Promise<OrganizationCheck> {
  const [units, master, sync, events, integ, notes, logs] = await Promise.all([
    simgosQuery<UnitRow>(
      `SELECT o.refId, (o.id IS NOT NULL) AS sent, o.send, o.active,
              JSON_UNQUOTE(JSON_EXTRACT(o.partOf, '$.reference')) AS ref,
              r.STATUS AS mst,
              EXISTS(SELECT 1 FROM \`kemkes-ihs\`.location l WHERE l.refId = o.refId) AS hasLoc
         FROM \`kemkes-ihs\`.organization o
         LEFT JOIN \`master\`.ruangan r ON r.ID = o.refId
        ORDER BY o.sendDate DESC`,
    ),
    simgosQuery<MasterRow>(
      `SELECT r.ID, r.STATUS
         FROM \`master\`.ruangan r
         LEFT JOIN \`kemkes-ihs\`.organization o ON o.refId = r.ID
        WHERE o.refId IS NULL OR r.STATUS = 1
        ORDER BY r.ID`,
    ),
    simgosQuery<SyncRow>(
      `SELECT s.TANGGAL_TERAKHIR AS lastAt, s.STATUS AS st,
              (SELECT COUNT(*) FROM \`master\`.ruangan r WHERE r.TANGGAL > s.TANGGAL_TERAKHIR) AS pending
         FROM \`kemkes-ihs\`.sinkronisasi s
        WHERE s.ID = 1`,
    ),
    simgosQuery<EventRow>(
      "SELECT STATUS, INTERVAL_VALUE, INTERVAL_FIELD FROM information_schema.EVENTS WHERE EVENT_NAME = 'autoExecuteIhsMaster' LIMIT 1",
    ).catch(() => [] as EventRow[]),
    // Event master hanya berjalan bila integrasi Satu Sehat (aplikasi.integrasi#7) aktif.
    simgosQuery<IntegRow>("SELECT STATUS FROM aplikasi.integrasi WHERE ID = 7 LIMIT 1").catch(() => [] as IntegRow[]),
    prisma.ihs_row_notes.findMany({ where: { module: "organization" }, select: { ref_key: true } }),
    resourceFailures("Organization"),
  ]);

  const noted = new Set(notes.map((n) => n.ref_key));
  const unitKeys = new Set(units.map((u) => String(u.refId)));

  const levels: OrganizationLevelCheck[] = LEVEL_DIGITS.map((digits) => ({ digits, total: 0, sent: 0, masterActive: 0, sentActive: 0 }));
  const levelOf = (key: string) => levels.find((l) => l.digits === key.length);
  for (const m of master) {
    if (num(m.STATUS) === 1) {
      const lv = levelOf(String(m.ID));
      if (lv) lv.masterActive++;
    }
  }

  const unsent: Record<OrgKeyClass, number> = { ready: 0, waitingParent: 0, held: 0, inactive: 0, noted: 0 };
  const keys: Partial<Record<OrgKeyClass, string[]>> = {};
  const drift = { count: 0, keys: [] as string[], toInactive: 0 };
  const noLocation = { count: 0, keys: [] as string[] };
  let sent = 0;

  for (const u of units) {
    const key = String(u.refId);
    const lv = levelOf(key);
    if (lv) lv.total++;
    const masterActive = u.mst != null && num(u.mst) === 1;
    if (num(u.sent) === 1) {
      sent++;
      if (lv) {
        lv.sent++;
        if (masterActive) lv.sentActive++;
      }
      // Status di Satu Sehat = `active` staging saat terkirim; master berubah sesudahnya.
      if (u.mst != null && num(u.active) !== num(u.mst)) {
        drift.count++;
        if (!masterActive) drift.toInactive++;
        push(drift.keys, key);
      }
      if (key !== "1" && num(u.hasLoc) !== 1) {
        noLocation.count++;
        push(noLocation.keys, key);
      }
      continue;
    }
    let cls: OrgKeyClass;
    if (!masterActive) cls = "inactive";
    else if (!hasRef(u.ref)) cls = "waitingParent";
    else if (noted.has(key)) cls = "noted";
    else if (num(u.send) === 1) cls = "ready";
    else cls = "held";
    unsent[cls]++;
    push((keys[cls] ??= []), key);
  }

  const masterNoRow = { count: 0, keys: [] as string[] };
  for (const m of master) {
    const id = String(m.ID);
    if (num(m.STATUS) === 1 && !unitKeys.has(id)) {
      masterNoRow.count++;
      push(masterNoRow.keys, id);
    }
  }

  const s = sync[0];
  const ev = events[0];
  const intervalMin =
    ev && ev.INTERVAL_FIELD === "MINUTE" ? num(ev.INTERVAL_VALUE) : ev && ev.INTERVAL_FIELD === "HOUR" ? num(ev.INTERVAL_VALUE) * 60 : null;

  return {
    levels,
    total: units.length,
    sent,
    unsent,
    keys,
    drift,
    noLocation,
    masterNoRow,
    sync: {
      eventEnabled: ev ? ev.STATUS === "ENABLED" : null,
      intervalMin,
      integrationOn: integ[0] ? num(integ[0].STATUS) === 1 : null,
      lastAt: isoDate(s?.lastAt ?? null),
      enabled: num(s?.st) === 1,
      pending: num(s?.pending),
    },
    failures: logs.failures,
    lastSuccessAt: logs.lastSuccessAt,
  };
}
