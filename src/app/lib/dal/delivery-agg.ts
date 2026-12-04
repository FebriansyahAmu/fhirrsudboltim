// lib/dal/delivery-agg.ts
// Potongan kueri agregat delivery_logs yang dipakai Dashboard & Analitik
// (DB kita, read-only). Semua kueri di-scope per user + rentang waktu.

import { Prisma } from "@prisma/client";
import { prisma } from "@/app/lib/db/prisma";
import { parseIssueMessage } from "@/app/components/dashboard/issue";
import type { FailureCause, PeriodTotals } from "@/app/components/dashboard/types";

/** Koersi nilai agregat (bigint/Decimal/string/number/null) → number. */
export function num(v: unknown): number {
  if (v == null) return 0;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number") return v;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function numOrNull(v: unknown): number | null {
  return v == null ? null : num(v);
}

export function iso(v: unknown): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export type TotalsRow = { total: unknown; success: unknown; error: unknown; avgMs: unknown };

export function toTotals(r: TotalsRow | undefined): PeriodTotals {
  return {
    total: num(r?.total),
    success: num(r?.success),
    error: num(r?.error),
    avgMs: numOrNull(r?.avgMs),
  };
}

/** Saringan opsional per resource_type (parameter terikat, aman). */
export function resourceFilter(resource: string | null | undefined): Prisma.Sql {
  return resource ? Prisma.sql`AND resource_type = ${resource}` : Prisma.empty;
}

export async function totalsBetween(
  userId: string,
  from: Date,
  to: Date,
  filter: Prisma.Sql = Prisma.empty,
): Promise<PeriodTotals> {
  const rows = await prisma.$queryRaw<TotalsRow[]>`
    SELECT CAST(COUNT(*) AS SIGNED)                AS total,
           CAST(SUM(status = 'success') AS SIGNED) AS success,
           CAST(SUM(status = 'error') AS SIGNED)   AS error,
           CAST(ROUND(AVG(time_ms)) AS SIGNED)     AS avgMs
      FROM delivery_logs
     WHERE user_id = ${userId} AND sent_at >= ${from} AND sent_at < ${to} ${filter}`;
  return toTotals(rows[0]);
}

/**
 * Penyebab gagal teratas: issue[0] OperationOutcome (details.text, fallback
 * diagnostics) dikelompokkan per resource + kode status + pesan.
 * `limit` adalah konstanta dari kode (bukan input pengguna), ditulis literal
 * karena placeholder LIMIT tidak andal di semua driver MySQL.
 */
export async function topFailures(
  userId: string,
  from: Date,
  to: Date,
  limit: 5 | 10,
  filter: Prisma.Sql = Prisma.empty,
): Promise<FailureCause[]> {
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
       AND sent_at >= ${from} AND sent_at < ${to} ${filter}
     GROUP BY resource_type, status_code, code, msg
     ORDER BY total DESC
     LIMIT ${Prisma.raw(String(limit))}`;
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

/** Waktu kiriman terakhir user (semua waktu, semua resource). */
export async function lastActivityAt(userId: string): Promise<string | null> {
  const row = await prisma.delivery_logs.findFirst({
    where: { user_id: userId },
    orderBy: { sent_at: "desc" },
    select: { sent_at: true },
  });
  return row ? row.sent_at.toISOString() : null;
}
