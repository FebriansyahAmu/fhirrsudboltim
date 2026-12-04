import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/app/lib/session";
import { getDashboardData } from "@/app/lib/dal/dashboard.dal";
import { getNotesSummary } from "@/app/lib/dal/analytics.dal";
import { DashboardView } from "@/app/components/dashboard/DashboardView";
import { normalizePeriod } from "@/app/components/dashboard/period";
import type { NotesSummaryLite } from "@/app/components/dashboard/types";

export const metadata: Metadata = { title: "Dashboard" };

interface PageProps {
  searchParams: Promise<{ periode?: string | string[] }>;
}

export default async function DashboardPage({ searchParams }: PageProps) {
  // Layout (app) sudah me-redirect bila tanpa sesi; di sini butuh userId.
  const session = await getSession();
  if (!session) redirect("/");

  const period = normalizePeriod((await searchParams).periode);

  const [data, notes] = await Promise.all([
    getDashboardData(session.userId, period),
    // Ringkasan catatan bersifat pelengkap: gagal dibaca tidak menggagalkan halaman.
    getNotesSummary()
      .then((n): NotesSummaryLite => ({ total: n.total, byMark: n.byMark }))
      .catch(() => null),
  ]);

  return <DashboardView data={data} notes={notes} />;
}
