import { LayoutDashboardIcon } from "lucide-react";
import { PageHeader } from "@/app/components/common/PageHeader";
import { AttentionCard } from "./AttentionCard";
import { CoverageCard } from "./CoverageCard";
import { DashboardToolbar } from "./DashboardToolbar";
import { DashboardTransition, PendingRegion } from "./DashboardTransition";
import { DeliveryKpis } from "./DeliveryKpis";
import { formatLongDate, formatRelative } from "./format";
import type { ModuleStats } from "./ModuleCard";
import { ModuleTabs } from "./ModuleTabs";
import { NotesCard } from "./NotesCard";
import { PERIOD_META } from "./period";
import { RecentActivity } from "./RecentActivity";
import { ResourceBreakdownCard } from "./ResourceBreakdownCard";
import { TrendChart } from "./TrendChart";
import type { CoverageSummary, DashboardData, NotesSummaryLite } from "./types";

interface DashboardViewProps {
  data: DashboardData;
  notes: NotesSummaryLite | null;
  /** Hanya untuk pratinjau: lewati fetch cakupan SIMGOS. */
  coverage?: CoverageSummary;
}

/**
 * Seluruh tampilan dashboard (server component). Data diterima lewat props,
 * sehingga halaman asli dan pratinjau (/ui-preview/dashboard) memakai komponen
 * yang sama.
 */
export function DashboardView({ data, notes, coverage }: DashboardViewProps) {
  const { current, previous, series } = data;
  const meta = PERIOD_META[data.period];

  const moduleStats: Record<string, ModuleStats> = Object.fromEntries(
    data.resources.map((r) => [r.resourceType, { total: r.total, error: r.error }]),
  );

  return (
    <DashboardTransition>
      {/* Kontainer "dash": grid mengikuti lebar konten (berubah saat sidebar diciutkan). */}
      <div className="@container/dash flex flex-col gap-5">
        <PageHeader
          icon={LayoutDashboardIcon}
          title="Ringkasan integrasi"
          description={
            <>
              {formatLongDate(data.generatedAt)} · kiriman akun Anda
              {data.lastActivityAt && <> · terakhir {formatRelative(data.lastActivityAt)}</>}
            </>
          }
        />

        <DashboardToolbar period={data.period} generatedAt={data.generatedAt} />

        <PendingRegion className="flex flex-col gap-6">
          <DeliveryKpis
            current={current}
            previous={previous}
            compare={meta.compare}
            series={series}
            topFailure={data.failures[0]}
            heading={`Ringkasan kiriman, ${meta.label.toLowerCase()}`}
          />

          <div className="grid gap-6 @5xl/dash:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <TrendChart series={series} granularity={meta.granularity} />
            <AttentionCard failures={data.failures} failureTotal={data.failureTotal} />
          </div>

          <div className="grid gap-6 @3xl/dash:grid-cols-2 @6xl/dash:grid-cols-3">
            <div className="@3xl/dash:col-span-2 @6xl/dash:col-span-1 [&>*]:h-full">
              <ResourceBreakdownCard resources={data.resources} />
            </div>
            <CoverageCard initialData={coverage} />
            <NotesCard notes={notes} />
          </div>

          <RecentActivity activity={data.activity} avgMs={current.avgMs} />

          <ModuleTabs stats={moduleStats} />
        </PendingRegion>
      </div>
    </DashboardTransition>
  );
}

