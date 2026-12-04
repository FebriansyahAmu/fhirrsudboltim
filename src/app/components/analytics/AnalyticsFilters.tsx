"use client";

import { createContext, useContext, useOptimistic, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useDashboardTransition } from "@/app/components/dashboard/DashboardTransition";
import { analyticsQuery, type AnalyticsPeriod } from "./filters";

interface Filters {
  period: AnalyticsPeriod;
  resource: string | null;
}

interface FiltersCtx extends Filters {
  pending: boolean;
  /** Ubah sebagian filter; URL diganti (tanpa entri riwayat baru, tanpa gulir). */
  apply: (next: Partial<Filters>) => void;
  refresh: () => void;
}

const Ctx = createContext<FiltersCtx | null>(null);

/**
 * Status filter Analitik yang dibagi toolbar dan tabel per resource.
 * Nilai optimistis: pilihan langsung tampil aktif walau data baru masih dimuat
 * (konten lama tetap terlihat, diredupkan oleh PendingRegion).
 * Harus berada di dalam <DashboardTransition>.
 */
export function AnalyticsFilters({
  period,
  resource,
  children,
}: Filters & { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { pending, navigate } = useDashboardTransition();
  const [current, setCurrent] = useOptimistic<Filters>({ period, resource });

  function apply(next: Partial<Filters>) {
    const target = { ...current, ...next };
    if (target.period === current.period && target.resource === current.resource) return;
    navigate(() => {
      setCurrent(target);
      router.replace(`${pathname}${analyticsQuery(target.period, target.resource)}`, { scroll: false });
    });
  }

  function refresh() {
    if (pending) return;
    navigate(() => router.refresh());
  }

  return <Ctx.Provider value={{ ...current, pending, apply, refresh }}>{children}</Ctx.Provider>;
}

export function useAnalyticsFilters(): FiltersCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAnalyticsFilters harus di dalam <AnalyticsFilters>");
  return ctx;
}
