// Data tiruan Analitik untuk /ui-preview/analitik (development saja).
// Deterministik per periode + resource (PRNG berbenih), relatif terhadap "sekarang".

import { dailyBuckets } from "@/app/components/dashboard/buckets";
import { ANALYTICS_PERIOD_META, type AnalyticsPeriod } from "@/app/components/analytics/filters";
import type {
  AnalyticsData,
  AnalyticsNotes,
  CodeCount,
  DailyPoint,
  LatencyBucket,
  ResourcePerf,
} from "@/app/components/analytics/types";
import type { FailureCause, PeriodTotals } from "@/app/components/dashboard/types";
import { FAILURES, MIX, rng } from "../dashboard/mock";

const SEED: Record<AnalyticsPeriod, number> = { "7-hari": 7, "30-hari": 30, "90-hari": 90 };

/** Profil jam kerja (WITA): ramai pagi–siang, sepi malam. */
const HOUR_PROFILE = [0, 0, 0, 0, 0, 1, 4, 12, 24, 30, 32, 27, 18, 22, 20, 15, 10, 6, 4, 3, 2, 1, 1, 0];
/** Senin … Minggu. */
const DAY_PROFILE = [1, 1, 1, 1, 0.9, 0.55, 0.3];

export function buildMockAnalytics(period: AnalyticsPeriod, resource: string | null): AnalyticsData {
  const now = Date.now();
  const { days } = ANALYTICS_PERIOD_META[period];
  const rand = rng(SEED[period] + (resource ? resource.length * 101 : 0));
  const mix = resource ? MIX.find(([r]) => r === resource) : null;
  const share = resource ? (mix?.[1] ?? 0.03) : 1;
  const failBase = resource ? (mix?.[2] ?? 0.05) : 0.07;

  const series: DailyPoint[] = dailyBuckets(days, now).map((b, i) => {
    const weekday = b.fullLabel.startsWith("Minggu") ? 0.35 : b.fullLabel.startsWith("Sabtu") ? 0.6 : 1;
    const trend = 0.8 + (i / days) * 0.35;
    const total = Math.round(820 * share * weekday * trend * (0.8 + rand() * 0.4));
    const spike = i === Math.floor(days * 0.6) ? 0.15 : 0;
    const error = Math.min(total, Math.round(total * (failBase + spike + rand() * 0.03)));
    return {
      ...b,
      total,
      success: total - error,
      error,
      avgMs: total > 0 ? Math.round(300 + rand() * 180 + (i === Math.floor(days * 0.3) ? 420 : 0)) : null,
      rate: total > 0 ? (total - error) / total : null,
    };
  });

  const sumMs = series.reduce((s, p) => s + (p.avgMs ?? 0) * p.total, 0);
  const current: PeriodTotals = {
    total: series.reduce((s, p) => s + p.total, 0),
    success: series.reduce((s, p) => s + p.success, 0),
    error: series.reduce((s, p) => s + p.error, 0),
    avgMs: null,
  };
  current.avgMs = current.total > 0 ? Math.round(sumMs / current.total) : null;
  const prevTotal = Math.round(current.total * 0.86);
  const previous: PeriodTotals = {
    total: prevTotal,
    success: Math.round(prevTotal * 0.91),
    error: prevTotal - Math.round(prevTotal * 0.91),
    avgMs: current.avgMs === null ? null : current.avgMs + 38,
  };

  // Tabel per resource tidak disaring: selalu dari campuran penuh.
  const allTotal = Math.round(current.total / share);
  const resources: ResourcePerf[] = MIX.map(([resourceType, s, f], i) => {
    const total = Math.round(allTotal * s);
    const error = Math.round(total * f);
    return {
      resourceType,
      total,
      success: total - error,
      error,
      avgMs: Math.round(240 + ((i * 97) % 420)),
      lastAt: new Date(now - (i * i * 7 + 3) * 60_000).toISOString(),
    };
  }).filter((r) => r.total > 0);

  const pool = resource ? FAILURES.filter((f) => f.resourceType === resource) : FAILURES;
  const weights = [0.42, 0.2, 0.12, 0.08, 0.06, 0.04, 0.03, 0.02, 0.02, 0.01];
  const failures: FailureCause[] =
    current.error === 0
      ? []
      : [...pool, ...pool.map((f) => ({ ...f, statusCode: 422, message: `${f.message} (varian)` }))]
          .slice(0, 10)
          .map((f, i) => ({
            ...f,
            total: Math.max(1, Math.round(current.error * (weights[i] ?? 0.01))),
            lastAt: new Date(now - (i * 53 + 4) * 60_000).toISOString(),
          }));

  const statuses: CodeCount[] = [
    { code: "201", total: Math.round(current.success * 0.93) },
    { code: "200", total: current.success - Math.round(current.success * 0.93) },
    { code: "400", total: Math.round(current.error * 0.86) },
    { code: "409", total: Math.round(current.error * 0.09) },
    { code: "500", total: current.error - Math.round(current.error * 0.86) - Math.round(current.error * 0.09) },
  ]
    .filter((s) => s.total > 0)
    .sort((a, b) => b.total - a.total);

  const methods: CodeCount[] = [
    { code: "POST", total: Math.round(current.total * 0.88) },
    { code: "PUT", total: Math.round(current.total * 0.08) },
    { code: "GET", total: current.total - Math.round(current.total * 0.88) - Math.round(current.total * 0.08) },
  ].filter((m) => m.total > 0);

  const profileSum = HOUR_PROFILE.reduce((a, b) => a + b, 0) * DAY_PROFILE.reduce((a, b) => a + b, 0);
  const heatmap = DAY_PROFILE.map((d) =>
    HOUR_PROFILE.map((h) => Math.round(((current.total * d * h) / profileSum) * (0.85 + rand() * 0.3))),
  );

  const split = [0.24, 0.6, 0.12, 0.03, 0.008, 0.002];
  const labels: Omit<LatencyBucket, "total">[] = [
    { key: "lt250", label: "< 250 ms", slow: false },
    { key: "lt500", label: "250–500 ms", slow: false },
    { key: "lt1000", label: "0,5–1 dtk", slow: false },
    { key: "lt2000", label: "1–2 dtk", slow: false },
    { key: "lt5000", label: "2–5 dtk", slow: true },
    { key: "gte5000", label: "> 5 dtk", slow: true },
  ];
  const latency = labels.map((l, i) => ({ ...l, total: Math.round(current.total * split[i]) }));

  return {
    period,
    resource,
    generatedAt: new Date(now).toISOString(),
    current,
    previous,
    series,
    resources,
    failures,
    failureTotal: current.error,
    statuses,
    methods,
    heatmap,
    latency,
    lastActivityAt: new Date(now - 2 * 60_000).toISOString(),
  };
}

export const MOCK_ANALYTICS_NOTES: AnalyticsNotes = {
  total: 9827,
  byMark: { merah: 191, kuning: 8238, hijau: 1393, biru: 4, tanpa: 1 },
  byModule: [
    { module: "observation", total: 5666, merah: 120 },
    { module: "questionnaire-response", total: 1097, merah: 0 },
    { module: "servicerequest-lab", total: 910, merah: 41 },
    { module: "medication", total: 527, merah: 0 },
    { module: "medication-dispense", total: 481, merah: 12 },
    { module: "condition", total: 464, merah: 18 },
  ],
};
