// Data tiruan dashboard untuk /ui-preview/dashboard (development saja).
// Deterministik per periode (PRNG berbenih), tetapi relatif terhadap "sekarang"
// sehingga label waktu ("5 menit yang lalu") tetap masuk akal.

import { DAY, periodBuckets } from "@/app/components/dashboard/buckets";
import { PERIOD_META, type Period } from "@/app/components/dashboard/period";
import type {
  ActivityRow,
  CoverageSummary,
  DashboardData,
  FailureCause,
  NotesSummaryLite,
  PeriodTotals,
  ResourceRow,
  SeriesPoint,
} from "@/app/components/dashboard/types";

/** mulberry32: PRNG kecil & deterministik. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEED: Record<Period, number> = { "hari-ini": 11, "7-hari": 7, "30-hari": 30 };

/** Porsi kiriman per resource (jumlah = 1). */
export const MIX: [string, number, number][] = [
  // resource, porsi, rasio gagal
  ["Observation", 0.34, 0.11],
  ["Encounter", 0.18, 0.02],
  ["Condition", 0.14, 0.05],
  ["Procedure", 0.09, 0.01],
  ["MedicationRequest", 0.08, 0.03],
  ["MedicationDispense", 0.06, 0.02],
  ["Composition", 0.05, 0.09],
  ["ServiceRequest", 0.04, 0],
  ["AllergyIntolerance", 0.02, 0.04],
];

export const FAILURES: Omit<FailureCause, "total" | "lastAt">[] = [
  {
    resourceType: "Observation",
    statusCode: 400,
    code: "value",
    message: "Reference is mandatory: Observation.encounter",
    rule: "10130",
  },
  {
    resourceType: "Composition",
    statusCode: 400,
    code: "invariant",
    message: "cmp-1: A section must contain at least one of text, entries, or sub-sections",
    rule: null,
  },
  {
    resourceType: "Condition",
    statusCode: 400,
    code: "code-invalid",
    message: "The code provided is not in the value set for Condition.category",
    rule: "10212",
  },
  {
    resourceType: "Encounter",
    statusCode: 409,
    code: "duplicate",
    message: "Duplicate resource: Encounter with the same identifier already exists",
    rule: "10052",
  },
  {
    resourceType: "MedicationRequest",
    statusCode: 422,
    code: "required",
    message: "MedicationRequest.dispenseRequest.quantity is required",
    rule: "10377",
  },
];

function totalsFrom(points: Pick<SeriesPoint, "success" | "error" | "total" | "avgMs">[]): PeriodTotals {
  const total = points.reduce((s, p) => s + p.total, 0);
  const success = points.reduce((s, p) => s + p.success, 0);
  const weighted = points.reduce((s, p) => s + (p.avgMs ?? 0) * p.total, 0);
  return { total, success, error: total - success, avgMs: total > 0 ? Math.round(weighted / total) : null };
}

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

export function buildMockDashboard(period: Period): DashboardData {
  const now = Date.now();
  const rand = rng(SEED[period]);
  const hourly = period === "hari-ini";

  // Pola harian: sepi di malam hari & akhir pekan, ramai pagi–siang.
  const series: SeriesPoint[] = periodBuckets(period, now).map((b, i) => {
    const base = hourly
      ? [0, 0, 0, 0, 0, 2, 8, 24, 46, 58, 61, 52, 40, 44, 38, 30, 22, 14, 8, 6, 4, 2, 1, 0][Number(b.key.slice(-2))]
      : 820 * (b.fullLabel.startsWith("Minggu") ? 0.35 : b.fullLabel.startsWith("Sabtu") ? 0.6 : 1);
    const total = Math.round(base * (0.75 + rand() * 0.5));
    // Satu hari "buruk" agar tren gagal terlihat.
    const failRate = (!hourly && i === Math.floor(PERIOD_META[period].days * 0.6) ? 0.22 : 0.06) + rand() * 0.04;
    const error = Math.round(total * failRate);
    return {
      ...b,
      total,
      success: total - error,
      error,
      avgMs: total > 0 ? Math.round(320 + rand() * 260) : null,
    };
  });

  const current = totalsFrom(series);
  const previous: PeriodTotals = {
    total: Math.round(current.total * 0.88),
    success: Math.round(current.total * 0.88 * 0.9),
    error: 0,
    avgMs: current.avgMs === null ? null : current.avgMs + 46,
  };
  previous.error = previous.total - previous.success;

  // Bagi total ke tiap resource; sisa pembulatan masuk ke resource pertama.
  const resources: ResourceRow[] = MIX.map(([resourceType, share, failRate]) => {
    const total = Math.round(current.total * share);
    const error = Math.min(total, Math.round(total * failRate));
    return { resourceType, total, success: total - error, error, avgMs: Math.round(260 + rand() * 400) };
  }).filter((r) => r.total > 0);

  const failureTotal = current.error;
  const weights = [0.46, 0.21, 0.14, 0.07, 0.04];
  const failures: FailureCause[] =
    failureTotal === 0
      ? []
      : FAILURES.map((f, i) => ({
          ...f,
          total: Math.max(1, Math.round(failureTotal * weights[i])),
          lastAt: new Date(now - (i * 47 + 6) * 60_000).toISOString(),
        }));

  const methods = ["POST", "POST", "POST", "PUT", "POST", "PATCH", "POST", "GET"];
  const activity: ActivityRow[] =
    current.total === 0
      ? []
      : Array.from({ length: 20 }, (_, i) => {
          const failure = i % 4 === 1 ? FAILURES[(i >> 2) % FAILURES.length] : null;
          const [resourceType] = failure ? [failure.resourceType] : MIX[(i * 5) % MIX.length];
          const method = failure ? "POST" : methods[i % methods.length];
          const ok = !failure;
          const statusCode = failure?.statusCode ?? (method === "POST" ? 201 : 200);
          return {
            id: uuid(i + 1),
            method,
            resourceType,
            resourceId: ok ? uuid(9000 + i) : null,
            endpoint: `/fhir-r4/v1/${resourceType}`,
            statusCode,
            ok,
            timeMs: Math.round(180 + rand() * (i % 7 === 3 ? 2400 : 700)),
            sentAt: new Date(now - (i * i * 3 + i * 4 + 2) * 60_000).toISOString(),
            message: failure?.message ?? null,
            rule: failure?.rule ?? null,
          };
        });

  return {
    period,
    generatedAt: new Date(now).toISOString(),
    current,
    previous,
    series,
    resources,
    failures,
    failureTotal,
    activity,
    lastActivityAt: activity[0]?.sentAt ?? new Date(now - 3 * DAY).toISOString(),
  };
}

export const MOCK_NOTES: NotesSummaryLite = {
  total: 214,
  byMark: { merah: 38, kuning: 121, hijau: 41, biru: 14, tanpa: 0 },
};

export function buildMockCoverage(): CoverageSummary {
  const items = [
    ["Encounter", 18452, 18210],
    ["Condition", 10938, 9876],
    ["Observation", 64210, 51022],
    ["Procedure", 7342, 7101],
    ["MedicationRequest", 12880, 9233],
    ["Composition", 9120, 5402],
    ["AllergyIntolerance", 1840, 1802],
  ] as const;
  const mapped = items.map(([resourceType, total, sent]) => ({
    resourceType,
    total,
    sent,
    unsent: total - sent,
    coveragePct: Math.round((sent / total) * 1000) / 10,
  }));
  const total = mapped.reduce((s, i) => s + i.total, 0);
  const sent = mapped.reduce((s, i) => s + i.sent, 0);
  return {
    items: mapped,
    totals: { total, sent, unsent: total - sent, coveragePct: Math.round((sent / total) * 1000) / 10 },
    cachedAt: new Date(Date.now() - 2 * 60_000).toISOString(),
  };
}
