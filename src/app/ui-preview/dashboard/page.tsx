// Pratinjau dashboard dengan data tiruan — HANYA di development.
// Memakai DashboardView yang sama dengan /dashboard; tidak membaca DB.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DashboardView } from "@/app/components/dashboard/DashboardView";
import { normalizePeriod } from "@/app/components/dashboard/period";
import { MOCK_NOTES, buildMockCoverage, buildMockDashboard } from "./mock";

export const metadata: Metadata = {
  title: "Pratinjau dashboard",
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{ periode?: string | string[] }>;
}

export default async function Page({ searchParams }: PageProps) {
  if (process.env.NODE_ENV === "production") notFound();
  const period = normalizePeriod((await searchParams).periode);

  return (
    <main className="mx-auto max-w-[96rem] px-4 py-6 md:px-6">
      <DashboardView data={buildMockDashboard(period)} notes={MOCK_NOTES} coverage={buildMockCoverage()} />
    </main>
  );
}
