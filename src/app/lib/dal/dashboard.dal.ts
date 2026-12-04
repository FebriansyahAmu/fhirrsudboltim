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
  ResourceRow,
  SeriesPoint,
} from "@/app/components/dashboard/types";
import {
  iso,
  lastActivityAt,
  num,
  toTotals,
  topFailures,
  totalsBetween,
  type TotalsRow,
} from "./delivery-agg";

// LIMIT 20 aktivitas ditulis literal: placeholder LIMIT tidak andal di semua driver MySQL.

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

/** Seluruh data dashboard untuk satu user & periode (kueri paralel, DB kita). */
export async function getDashboardData(userId: string, period: Period): Promise<DashboardData> {
  const now = Date.now();
  const w = periodWindow(period, now);

  const [current, previous, seriesPoints, resourceRows, failureRows, activityRows, lastAt] =
    await Promise.all([
      totalsBetween(userId, w.start, w.end),
      totalsBetween(userId, w.prevStart, w.prevEnd),
      series(userId, period, w, now),
      resources(userId, w),
      topFailures(userId, w.start, w.end, 5),
      activity(userId, w),
      lastActivityAt(userId),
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
