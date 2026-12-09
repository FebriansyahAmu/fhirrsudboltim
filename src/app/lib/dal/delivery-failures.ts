// lib/dal/delivery-failures.ts
// ─────────────────────────────────────────────────────────────
// Galat kirim terbanyak + kirim sukses terakhir per resource — murni BACA
// `delivery_logs` (DB kita). Dipakai alat "Periksa …" halaman resource.
// ─────────────────────────────────────────────────────────────

import { prisma } from "@/app/lib/db/prisma";
import { parseIssueMessage } from "@/app/components/dashboard/issue";
import { iso, num } from "./delivery-agg";

export interface DeliveryFailure {
  message: string;
  rule: string | null;
  total: number;
  lastAt: string | null;
}

/** Galat kirim terbanyak (semua waktu, dikelompokkan per pesan OperationOutcome) + sukses terakhir. */
export async function resourceFailures(
  resourceType: string,
  limit = 4,
): Promise<{ failures: DeliveryFailure[]; lastSuccessAt: string | null }> {
  type Row = { msg: string | null; total: unknown; lastAt: unknown };
  const [rows, last] = await Promise.all([
    prisma.$queryRaw<Row[]>`
      SELECT COALESCE(JSON_UNQUOTE(JSON_EXTRACT(response, '$.issue[0].details.text')),
                      JSON_UNQUOTE(JSON_EXTRACT(response, '$.issue[0].diagnostics'))) AS msg,
             CAST(COUNT(*) AS SIGNED) AS total,
             MAX(sent_at)             AS lastAt
        FROM delivery_logs
       WHERE resource_type = ${resourceType} AND status = 'error'
       GROUP BY msg
       ORDER BY total DESC
       LIMIT ${limit}`,
    prisma.delivery_logs.findFirst({
      where: { resource_type: resourceType, status: "success" },
      orderBy: { sent_at: "desc" },
      select: { sent_at: true },
    }),
  ]);
  return {
    failures: rows.map((r) => {
      const { message, rule } = parseIssueMessage(r.msg);
      return { message: message ?? "Galat tanpa pesan OperationOutcome", rule, total: num(r.total), lastAt: iso(r.lastAt) };
    }),
    lastSuccessAt: last ? last.sent_at.toISOString() : null,
  };
}
