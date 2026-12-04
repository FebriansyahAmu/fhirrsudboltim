import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/app/lib/session";
import { getAnalyticsData, getNotesSummary } from "@/app/lib/dal/analytics.dal";
import { AnalyticsView } from "@/app/components/analytics/AnalyticsView";
import { normalizeAnalyticsPeriod, normalizeResource } from "@/app/components/analytics/filters";

export const metadata: Metadata = { title: "Analitik" };

interface PageProps {
  searchParams: Promise<{ periode?: string | string[]; resource?: string | string[] }>;
}

export default async function AnalyticsPage({ searchParams }: PageProps) {
  // Layout (app) sudah me-redirect bila tanpa sesi; di sini butuh userId.
  const session = await getSession();
  if (!session) redirect("/");

  const sp = await searchParams;
  const period = normalizeAnalyticsPeriod(sp.periode);
  const resource = normalizeResource(sp.resource);

  const [data, notes] = await Promise.all([
    getAnalyticsData(session.userId, period, resource),
    // Ringkasan catatan bersifat pelengkap: gagal dibaca tidak menggagalkan halaman.
    getNotesSummary().catch(() => null),
  ]);

  return <AnalyticsView data={data} notes={notes} />;
}
