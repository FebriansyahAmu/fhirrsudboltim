// Pratinjau Analitik dengan data tiruan — HANYA di development.
// Memakai AnalyticsView yang sama dengan /analytics; tidak membaca DB.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AnalyticsView } from "@/app/components/analytics/AnalyticsView";
import { normalizeAnalyticsPeriod, normalizeResource } from "@/app/components/analytics/filters";
import { buildMockCoverage } from "../dashboard/mock";
import { MOCK_ANALYTICS_NOTES, buildMockAnalytics } from "./mock";

export const metadata: Metadata = {
  title: "Pratinjau analitik",
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{ periode?: string | string[]; resource?: string | string[] }>;
}

export default async function Page({ searchParams }: PageProps) {
  if (process.env.NODE_ENV === "production") notFound();
  const sp = await searchParams;
  const period = normalizeAnalyticsPeriod(sp.periode);
  const resource = normalizeResource(sp.resource);

  return (
    <main className="mx-auto max-w-[96rem] px-4 py-6 md:px-6">
      <AnalyticsView
        data={buildMockAnalytics(period, resource)}
        notes={MOCK_ANALYTICS_NOTES}
        coverage={buildMockCoverage()}
      />
    </main>
  );
}
