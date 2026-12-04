// Bentuk data dashboard yang dikirim server → komponen (semua serializable).

import type { Period } from "./period";

export interface PeriodTotals {
  total: number;
  success: number;
  error: number;
  avgMs: number | null;
}

export interface SeriesPoint {
  /** Kunci ember: "2026-12-04" (harian) atau "2026-12-04 10" (per jam), WITA. */
  key: string;
  /** Label sumbu: "4 Des" atau "10.00". */
  label: string;
  /** Label lengkap untuk tooltip: "Kamis, 4 Des" atau "10.00–10.59". */
  fullLabel: string;
  success: number;
  error: number;
  total: number;
  avgMs: number | null;
}

export interface ResourceRow {
  resourceType: string;
  total: number;
  success: number;
  error: number;
  avgMs: number | null;
}

export interface FailureCause {
  resourceType: string;
  statusCode: number;
  /** Kode issue OperationOutcome, mis. "value", "duplicate". */
  code: string | null;
  /** Pesan issue[0] (details.text / diagnostics), sudah tanpa "(RuleNumber: …)". */
  message: string;
  /** Nomor aturan Satu Sehat bila ada, mis. "10130". */
  rule: string | null;
  total: number;
  lastAt: string;
}

export interface ActivityRow {
  id: string;
  method: string;
  resourceType: string;
  resourceId: string | null;
  endpoint: string;
  statusCode: number;
  ok: boolean;
  timeMs: number;
  sentAt: string;
  /** Pesan error ringkas (hanya untuk kiriman gagal). */
  message: string | null;
  rule: string | null;
}

export interface DashboardData {
  period: Period;
  generatedAt: string;
  current: PeriodTotals;
  previous: PeriodTotals;
  series: SeriesPoint[];
  resources: ResourceRow[];
  failures: FailureCause[];
  /** Total baris gagal di periode (untuk persentase tiap penyebab). */
  failureTotal: number;
  activity: ActivityRow[];
  lastActivityAt: string | null;
}

export interface NotesSummaryLite {
  total: number;
  byMark: { merah: number; kuning: number; hijau: number; biru: number; tanpa: number };
}

/** Ringkasan cakupan SIMGOS (cermin CoverageData di coverage.dal). */
export interface CoverageSummary {
  items: { resourceType: string; total: number; sent: number; unsent: number; coveragePct: number }[];
  totals: { total: number; sent: number; unsent: number; coveragePct: number };
  cachedAt: string;
}
