// lib/dal/analytics.dal.ts
// Agregasi halaman Analitik dari DB kita (delivery_logs, ihs_row_notes).
// Read-only, TIDAK menyentuh SIMGOS (cakupan SIMGOS ada di coverage.dal, cache 5 menit).
//
// Zona waktu: sent_at disimpan UTC; ember hari/jam dihitung dalam WITA (UTC+8)
// dengan menggeser sent_at di SQL — sama seperti Dashboard.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/app/lib/db/prisma";
import { DAILY_FORMAT, TZ_OFFSET_MIN, dailyBuckets, dayWindow, type PeriodWindow } from "@/app/components/dashboard/buckets";
import { ANALYTICS_PERIOD_META, type AnalyticsPeriod } from "@/app/components/analytics/filters";
import type {
  AnalyticsData,
  AnalyticsNotes,
  CodeCount,
  DailyPoint,
  LatencyBucket,
  ResourcePerf,
} from "@/app/components/analytics/types";
import type { PeriodTotals } from "@/app/components/dashboard/types";
import {
  iso,
  lastActivityAt,
  num,
  numOrNull,
  resourceFilter,
  topFailures,
  totalsBetween,
} from "./delivery-agg";

// ── Catatan operator (global, kondisi saat ini) ─────────────────────────────

/** Ringkasan catatan: per tanda + modul dengan catatan terbanyak (satu kueri). */
export async function getNotesSummary(): Promise<AnalyticsNotes> {
  const groups = await prisma.ihs_row_notes.groupBy({
    by: ["module", "mark"],
    _count: { _all: true },
  });

  const byMark = { merah: 0, kuning: 0, hijau: 0, biru: 0, tanpa: 0 };
  const modules = new Map<string, { total: number; merah: number }>();
  let total = 0;
  for (const g of groups) {
    const n = g._count._all;
    total += n;
    const m = g.mark;
    if (m === "merah" || m === "kuning" || m === "hijau" || m === "biru") byMark[m] += n;
    else byMark.tanpa += n;
    const cur = modules.get(g.module) ?? { total: 0, merah: 0 };
    cur.total += n;
    if (m === "merah") cur.merah += n;
    modules.set(g.module, cur);
  }

  const byModule = [...modules.entries()]
    .map(([module, v]) => ({ module, ...v }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  return { total, byMark, byModule };
}

// ── Kiriman ─────────────────────────────────────────────────────────────────

const SHIFT = TZ_OFFSET_MIN; // menit, untuk DATE_ADD(sent_at, INTERVAL … MINUTE)

/** Seri harian (+ jumlah time_ms agar rata-rata periode bisa dihitung tepat). */
async function daily(userId: string, w: PeriodWindow, days: number, now: number, rf: Prisma.Sql) {
  type Row = { k: string; total: unknown; success: unknown; error: unknown; sumMs: unknown };
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT DATE_FORMAT(DATE_ADD(sent_at, INTERVAL ${SHIFT} MINUTE), ${DAILY_FORMAT}) AS k,
           CAST(COUNT(*) AS SIGNED)                AS total,
           CAST(SUM(status = 'success') AS SIGNED) AS success,
           CAST(SUM(status = 'error') AS SIGNED)   AS error,
           CAST(SUM(time_ms) AS SIGNED)            AS sumMs
      FROM delivery_logs
     WHERE user_id = ${userId} AND sent_at >= ${w.start} AND sent_at < ${w.end} ${rf}
     GROUP BY k`;
  const byKey = new Map(rows.map((r) => [String(r.k), r]));

  let sumMs = 0;
  const totals: PeriodTotals = { total: 0, success: 0, error: 0, avgMs: null };
  const series: DailyPoint[] = dailyBuckets(days, now).map((b) => {
    const r = byKey.get(b.key);
    const total = num(r?.total);
    const success = num(r?.success);
    const ms = num(r?.sumMs);
    totals.total += total;
    totals.success += success;
    totals.error += num(r?.error);
    sumMs += ms;
    return {
      ...b,
      total,
      success,
      error: num(r?.error),
      avgMs: total > 0 ? Math.round(ms / total) : null,
      rate: total > 0 ? success / total : null,
    };
  });
  totals.avgMs = totals.total > 0 ? Math.round(sumMs / totals.total) : null;
  return { series, totals };
}

/** Semua resource pada periode — sengaja TANPA saringan resource. */
async function resources(userId: string, w: PeriodWindow): Promise<ResourcePerf[]> {
  type Row = { resource_type: string; total: unknown; success: unknown; error: unknown; avgMs: unknown; lastAt: unknown };
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT resource_type,
           CAST(COUNT(*) AS SIGNED)                AS total,
           CAST(SUM(status = 'success') AS SIGNED) AS success,
           CAST(SUM(status = 'error') AS SIGNED)   AS error,
           CAST(ROUND(AVG(time_ms)) AS SIGNED)     AS avgMs,
           MAX(sent_at)                            AS lastAt
      FROM delivery_logs
     WHERE user_id = ${userId} AND sent_at >= ${w.start} AND sent_at < ${w.end}
     GROUP BY resource_type
     ORDER BY total DESC`;
  return rows.map((r) => ({
    resourceType: String(r.resource_type),
    total: num(r.total),
    success: num(r.success),
    error: num(r.error),
    avgMs: numOrNull(r.avgMs),
    lastAt: iso(r.lastAt),
  }));
}

/** Kode status & metode dalam satu kueri (≤ belasan baris), dipisah di JS. */
async function codes(userId: string, w: PeriodWindow, rf: Prisma.Sql) {
  type Row = { status_code: unknown; method: string; total: unknown };
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT status_code, method, CAST(COUNT(*) AS SIGNED) AS total
      FROM delivery_logs
     WHERE user_id = ${userId} AND sent_at >= ${w.start} AND sent_at < ${w.end} ${rf}
     GROUP BY status_code, method`;
  const statuses = new Map<string, number>();
  const methods = new Map<string, number>();
  for (const r of rows) {
    const n = num(r.total);
    const code = String(num(r.status_code));
    statuses.set(code, (statuses.get(code) ?? 0) + n);
    methods.set(String(r.method), (methods.get(String(r.method)) ?? 0) + n);
  }
  const sorted = (m: Map<string, number>): CodeCount[] =>
    [...m.entries()].map(([code, total]) => ({ code, total })).sort((a, b) => b.total - a.total);
  return { statuses: sorted(statuses), methods: sorted(methods) };
}

/** Jumlah kiriman per hari-dalam-minggu × jam (WITA). Senin = 0 … Minggu = 6. */
async function heatmap(userId: string, w: PeriodWindow, rf: Prisma.Sql): Promise<number[][]> {
  type Row = { d: unknown; h: unknown; total: unknown };
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT DAYOFWEEK(DATE_ADD(sent_at, INTERVAL ${SHIFT} MINUTE)) AS d,
           HOUR(DATE_ADD(sent_at, INTERVAL ${SHIFT} MINUTE))      AS h,
           CAST(COUNT(*) AS SIGNED)                              AS total
      FROM delivery_logs
     WHERE user_id = ${userId} AND sent_at >= ${w.start} AND sent_at < ${w.end} ${rf}
     GROUP BY d, h`;
  const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const r of rows) {
    // DAYOFWEEK MySQL: 1 = Minggu … 7 = Sabtu → indeks Senin-dulu.
    const day = (num(r.d) + 5) % 7;
    const hour = num(r.h);
    if (hour >= 0 && hour < 24) grid[day][hour] = num(r.total);
  }
  return grid;
}

const LATENCY: Omit<LatencyBucket, "total">[] = [
  { key: "lt250", label: "< 250 ms", slow: false },
  { key: "lt500", label: "250–500 ms", slow: false },
  { key: "lt1000", label: "0,5–1 dtk", slow: false },
  { key: "lt2000", label: "1–2 dtk", slow: false },
  { key: "lt5000", label: "2–5 dtk", slow: true },
  { key: "gte5000", label: "> 5 dtk", slow: true },
];

/** Sebaran waktu respons dalam 6 ember berurutan. */
async function latency(userId: string, w: PeriodWindow, rf: Prisma.Sql): Promise<LatencyBucket[]> {
  type Row = { b: unknown; total: unknown };
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT CASE WHEN time_ms < 250  THEN 0
                WHEN time_ms < 500  THEN 1
                WHEN time_ms < 1000 THEN 2
                WHEN time_ms < 2000 THEN 3
                WHEN time_ms < 5000 THEN 4
                ELSE 5 END             AS b,
           CAST(COUNT(*) AS SIGNED) AS total
      FROM delivery_logs
     WHERE user_id = ${userId} AND sent_at >= ${w.start} AND sent_at < ${w.end} ${rf}
     GROUP BY b`;
  const counts = new Map(rows.map((r) => [num(r.b), num(r.total)]));
  return LATENCY.map((b, i) => ({ ...b, total: counts.get(i) ?? 0 }));
}

/**
 * Seluruh data Analitik untuk satu user, periode, dan (opsional) satu resource.
 * Tabel per resource tidak disaring agar bisa dipakai memilih resource lain.
 */
export async function getAnalyticsData(
  userId: string,
  period: AnalyticsPeriod,
  resource: string | null,
): Promise<AnalyticsData> {
  const now = Date.now();
  const { days } = ANALYTICS_PERIOD_META[period];
  const w = dayWindow(days, now);
  const rf = resourceFilter(resource);

  const [d, previous, resourceRows, failures, codeRows, heat, lat, lastAt] = await Promise.all([
    daily(userId, w, days, now, rf),
    totalsBetween(userId, w.prevStart, w.prevEnd, rf),
    resources(userId, w),
    topFailures(userId, w.start, w.end, 10, rf),
    codes(userId, w, rf),
    heatmap(userId, w, rf),
    latency(userId, w, rf),
    lastActivityAt(userId),
  ]);

  return {
    period,
    resource,
    generatedAt: new Date(now).toISOString(),
    current: d.totals,
    previous,
    series: d.series,
    resources: resourceRows,
    failures,
    failureTotal: d.totals.error,
    statuses: codeRows.statuses,
    methods: codeRows.methods,
    heatmap: heat,
    latency: lat,
    lastActivityAt: lastAt,
  };
}
