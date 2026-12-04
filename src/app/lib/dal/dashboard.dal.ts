// lib/dal/dashboard.dal.ts
// Agregasi dashboard dari delivery_logs (DB kita, read-only; tidak menyentuh SIMGOS).
//
// Zona waktu: sent_at disimpan UTC. Ember jam/hari dihitung dalam WITA
// (UTC+8, Asia/Makassar, tanpa DST) dengan menggeser sent_at di SQL, sehingga
// "hari ini" tetap benar walaupun proses Node berjalan di UTC (Docker).

import { prisma } from "@/app/lib/db/prisma";
import type { Period } from "@/app/components/dashboard/period";
import {
  TZ_OFFSET_MIN,
  bucketFormat,
  periodBuckets,
  periodWindow,
  type PeriodWindow as Window,
} from "@/app/components/dashboard/buckets";
import { parseIssueMessage } from "@/app/components/dashboard/issue";
import type {
  ActivityRow,
  DashboardData,
  FailureCause,
  PeriodTotals,
  ResourceRow,
  SeriesPoint,
} from "@/app/components/dashboard/types";

// LIMIT ditulis literal di SQL (5 penyebab gagal, 20 aktivitas): placeholder untuk
// LIMIT tidak andal di semua driver MySQL.

function num(v: unknown): number {
  if (v == null) return 0;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number") return v;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function numOrNull(v: unknown): number | null {
  return v == null ? null : num(v);
}

function iso(v: unknown): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

type TotalsRow = { total: unknown; success: unknown; error: unknown; avgMs: unknown };

function toTotals(r: TotalsRow | undefined): PeriodTotals {
  return {
    total: num(r?.total),
    success: num(r?.success),
    error: num(r?.error),
    avgMs: numOrNull(r?.avgMs),
  };
}

async function totals(userId: string, from: Date, to: Date): Promise<PeriodTotals> {
  const rows = await prisma.$queryRaw<TotalsRow[]>`
    SELECT CAST(COUNT(*) AS SIGNED)                AS total,
           CAST(SUM(status = 'success') AS SIGNED) AS success,
           CAST(SUM(status = 'error') AS SIGNED)   AS error,
           CAST(ROUND(AVG(time_ms)) AS SIGNED)     AS avgMs
      FROM delivery_logs
     WHERE user_id = ${userId} AND sent_at >= ${from} AND sent_at < ${to}`;
  return toTotals(rows[0]);
}

async function series(userId: string, period: Period, w: Window, now: number): Promise<SeriesPoint[]> {
  type Row = TotalsRow & { k: string };
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT DATE_FORMAT(DATE_ADD(sent_at, INTERVAL ${TZ_OFFSET_MIN} MINUTE), ${bucketFormat(period)}) AS k,
           CAST(COUNT(*) AS SIGNED)                AS total,
           CAST(SUM(status = 'success') AS SIGNED) AS success,
           CAST(SUM(status = 'error') AS SIGNED)   AS error,
           CAST(ROUND(AVG(time_ms)) AS SIGNED)     AS avgMs
      FROM delivery_logs
     WHERE user_id = ${userId} AND sent_at >= ${w.start} AND sent_at < ${w.end}
     GROUP BY k
     ORDER BY k`;
  const byKey = new Map(rows.map((r) => [String(r.k), r]));
  // Ember kosong tetap muncul (nol) agar sumbu waktu tidak melompat.
  return periodBuckets(period, now).map((b) => ({ ...b, ...toTotals(byKey.get(b.key)) }));
}

async function resources(userId: string, w: Window): Promise<ResourceRow[]> {
  type Row = TotalsRow & { resource_type: string };
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT resource_type,
           CAST(COUNT(*) AS SIGNED)                AS total,
           CAST(SUM(status = 'success') AS SIGNED) AS success,
           CAST(SUM(status = 'error') AS SIGNED)   AS error,
           CAST(ROUND(AVG(time_ms)) AS SIGNED)     AS avgMs
      FROM delivery_logs
     WHERE user_id = ${userId} AND sent_at >= ${w.start} AND sent_at < ${w.end}
     GROUP BY resource_type
     ORDER BY total DESC`;
  return rows.map((r) => ({ resourceType: String(r.resource_type), ...toTotals(r) }));
}

// Pesan issue[0] OperationOutcome; fallback ke diagnostics.
async function failures(userId: string, w: Window): Promise<FailureCause[]> {
  type Row = {
    resource_type: string;
    status_code: unknown;
    code: string | null;
    msg: string | null;
    total: unknown;
    lastAt: unknown;
  };
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT resource_type, status_code,
           JSON_UNQUOTE(JSON_EXTRACT(response, '$.issue[0].code')) AS code,
           COALESCE(JSON_UNQUOTE(JSON_EXTRACT(response, '$.issue[0].details.text')),
                    JSON_UNQUOTE(JSON_EXTRACT(response, '$.issue[0].diagnostics'))) AS msg,
           CAST(COUNT(*) AS SIGNED) AS total,
           MAX(sent_at)             AS lastAt
      FROM delivery_logs
     WHERE user_id = ${userId} AND status = 'error'
       AND sent_at >= ${w.start} AND sent_at < ${w.end}
     GROUP BY resource_type, status_code, code, msg
     ORDER BY total DESC
     LIMIT 5`;
  return rows.map((r) => {
    const statusCode = num(r.status_code);
    const { message, rule } = parseIssueMessage(r.msg);
    return {
      resourceType: String(r.resource_type),
      statusCode,
      code: r.code && r.code !== "null" ? r.code : null,
      message: message ?? `HTTP ${statusCode} tanpa pesan OperationOutcome`,
      rule,
      total: num(r.total),
      lastAt: iso(r.lastAt) ?? new Date(0).toISOString(),
    };
  });
}

async function activity(userId: string, w: Window): Promise<ActivityRow[]> {
  type Row = {
    id: string;
    method: string;
    resource_type: string;
    resource_id: string | null;
    endpoint: string;
    status_code: unknown;
    status: string;
    time_ms: unknown;
    sent_at: unknown;
    msg: string | null;
  };
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT id, method, resource_type, resource_id, endpoint, status_code, status, time_ms, sent_at,
           CASE WHEN status = 'error' THEN
             COALESCE(JSON_UNQUOTE(JSON_EXTRACT(response, '$.issue[0].details.text')),
                      JSON_UNQUOTE(JSON_EXTRACT(response, '$.issue[0].diagnostics')))
           END AS msg
      FROM delivery_logs
     WHERE user_id = ${userId} AND sent_at >= ${w.start} AND sent_at < ${w.end}
     ORDER BY sent_at DESC
     LIMIT 20`;
  return rows.map((r) => {
    const statusCode = num(r.status_code);
    const { message, rule } = parseIssueMessage(r.msg);
    return {
      id: String(r.id),
      method: String(r.method),
      resourceType: String(r.resource_type),
      resourceId: r.resource_id ? String(r.resource_id) : null,
      endpoint: String(r.endpoint),
      statusCode,
      ok: r.status === "success",
      timeMs: num(r.time_ms),
      sentAt: iso(r.sent_at) ?? new Date(0).toISOString(),
      message,
      rule,
    };
  });
}

async function lastActivity(userId: string): Promise<string | null> {
  const row = await prisma.delivery_logs.findFirst({
    where: { user_id: userId },
    orderBy: { sent_at: "desc" },
    select: { sent_at: true },
  });
  return row ? row.sent_at.toISOString() : null;
}

/** Seluruh data dashboard untuk satu user & periode (kueri paralel, DB kita). */
export async function getDashboardData(userId: string, period: Period): Promise<DashboardData> {
  const now = Date.now();
  const w = periodWindow(period, now);

  const [current, previous, seriesPoints, resourceRows, failureRows, activityRows, lastAt] =
    await Promise.all([
      totals(userId, w.start, w.end),
      totals(userId, w.prevStart, w.prevEnd),
      series(userId, period, w, now),
      resources(userId, w),
      failures(userId, w),
      activity(userId, w),
      lastActivity(userId),
    ]);

  return {
    period,
    generatedAt: new Date(now).toISOString(),
    current,
    previous,
    series: seriesPoints,
    resources: resourceRows,
    failures: failureRows,
    failureTotal: current.error,
    activity: activityRows,
    lastActivityAt: lastAt,
  };
}
