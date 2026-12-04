// Filter halaman Analitik (periode + resource) — dipakai server (DAL) dan klien.

export const ANALYTICS_PERIODS = ["7-hari", "30-hari", "90-hari"] as const;
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];

export const DEFAULT_ANALYTICS_PERIOD: AnalyticsPeriod = "30-hari";

export const ANALYTICS_PERIOD_META: Record<
  AnalyticsPeriod,
  { label: string; days: number; compare: string }
> = {
  "7-hari": { label: "7 hari", days: 7, compare: "7 hari sebelumnya" },
  "30-hari": { label: "30 hari", days: 30, compare: "30 hari sebelumnya" },
  "90-hari": { label: "90 hari", days: 90, compare: "90 hari sebelumnya" },
};

export function isAnalyticsPeriod(v: unknown): v is AnalyticsPeriod {
  return typeof v === "string" && (ANALYTICS_PERIODS as readonly string[]).includes(v);
}

function first(v: unknown): unknown {
  return Array.isArray(v) ? v[0] : v;
}

export function normalizeAnalyticsPeriod(v: unknown): AnalyticsPeriod {
  const p = first(v);
  return isAnalyticsPeriod(p) ? p : DEFAULT_ANALYTICS_PERIOD;
}

/** Nama resource FHIR (PascalCase, huruf saja). Selain itu filter diabaikan. */
const RESOURCE_NAME = /^[A-Z][A-Za-z]{1,63}$/;

export function normalizeResource(v: unknown): string | null {
  const r = first(v);
  return typeof r === "string" && RESOURCE_NAME.test(r) ? r : null;
}

/** Query string untuk kombinasi filter (periode default tetap ditulis agar eksplisit). */
export function analyticsQuery(period: AnalyticsPeriod, resource: string | null): string {
  const q = new URLSearchParams({ periode: period });
  if (resource) q.set("resource", resource);
  return `?${q.toString()}`;
}
