import { ChartColumnIncreasingIcon } from "lucide-react";
import { PageHeader } from "@/app/components/common/PageHeader";
import { AttentionCard } from "@/app/components/dashboard/AttentionCard";
import { DashboardTransition, PendingRegion } from "@/app/components/dashboard/DashboardTransition";
import { DeliveryKpis } from "@/app/components/dashboard/DeliveryKpis";
import { formatRelative } from "@/app/components/dashboard/format";
import type { CoverageSummary } from "@/app/components/dashboard/types";
import { ActivityHeatmap } from "./ActivityHeatmap";
import { AnalyticsFilters } from "./AnalyticsFilters";
import { AnalyticsToolbar } from "./AnalyticsToolbar";
import { CoverageProvider } from "./CoverageProvider";
import { CoverageSummaryCard } from "./CoverageSummaryCard";
import { DailyLineChart } from "./DailyLineChart";
import { ANALYTICS_PERIOD_META } from "./filters";
import { LatencyCard } from "./LatencyCard";
import { NotesOverviewCard } from "./NotesOverviewCard";
import { ResourceTable } from "./ResourceTable";
import { StatusCodesCard } from "./StatusCodesCard";
import type { AnalyticsData, AnalyticsNotes } from "./types";
import { VolumeChart } from "./VolumeChart";

interface AnalyticsViewProps {
  data: AnalyticsData;
  notes: AnalyticsNotes | null;
  /** Hanya untuk pratinjau: lewati fetch cakupan SIMGOS. */
  coverage?: CoverageSummary;
}

/**
 * Halaman Analitik (server component). Filter (periode, resource) di satu baris
 * di atas semua yang dicakupnya; kartu "Saat ini" dipisah di bagian bawah karena
 * tidak mengikuti filter. Dipakai /analytics dan pratinjau /ui-preview/analitik.
 */
export function AnalyticsView({ data, notes, coverage }: AnalyticsViewProps) {
  const meta = ANALYTICS_PERIOD_META[data.period];
  const range = `${meta.days} hari terakhir`;
  const scope = data.resource ? `${range}, ${data.resource}` : range;
  const { current } = data;

  return (
    <DashboardTransition>
      <AnalyticsFilters period={data.period} resource={data.resource}>
        <CoverageProvider initialData={coverage}>
          <div className="@container/analitik flex flex-col gap-5">
            <PageHeader
              icon={ChartColumnIncreasingIcon}
              title="Analitik"
              description={
                <>
                  Kinerja pengiriman & cakupan sinkronisasi · kiriman akun Anda
                  {data.lastActivityAt && <> · terakhir {formatRelative(data.lastActivityAt)}</>}
                </>
              }
            />

            <AnalyticsToolbar
              generatedAt={data.generatedAt}
              options={data.resources.map((r) => ({ resourceType: r.resourceType, total: r.total }))}
            />

            <PendingRegion className="flex flex-col gap-6">
              <DeliveryKpis
                current={current}
                previous={data.previous}
                compare={meta.compare}
                series={data.series}
                topFailure={data.failures[0]}
                heading={`Ringkasan kiriman, ${scope}`}
              />

              <VolumeChart series={data.series} rangeLabel={scope} />

              <div className="grid gap-6 @3xl/analitik:grid-cols-2">
                <DailyLineChart
                  kind="rate"
                  series={data.series}
                  overall={current.total > 0 ? current.success / current.total : null}
                />
                <DailyLineChart kind="latency" series={data.series} overall={current.avgMs} />
              </div>

              <ResourceTable resources={data.resources} rangeLabel={range} />

              <div className="grid gap-6 @5xl/analitik:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                <AttentionCard
                  failures={data.failures}
                  failureTotal={data.failureTotal}
                  title="Penyebab gagal"
                  description={`10 pesan Satu Sehat terbanyak, ${scope}`}
                />
                <StatusCodesCard statuses={data.statuses} methods={data.methods} total={current.total} />
              </div>

              <div className="grid gap-6 @5xl/analitik:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                <ActivityHeatmap grid={data.heatmap} rangeLabel={scope} />
                <LatencyCard buckets={data.latency} />
              </div>
            </PendingRegion>

            {/* Tidak mengikuti periode & saringan: dipisah agar cakupan filter jelas. */}
            <section aria-labelledby="kondisi-saat-ini" className="mt-2 space-y-3">
              <div className="space-y-0.5">
                <h2 id="kondisi-saat-ini" className="font-heading text-base font-semibold tracking-tight">
                  Kondisi saat ini
                </h2>
                <p className="text-xs text-muted-foreground">Tidak mengikuti periode dan saringan di atas.</p>
              </div>
              <div className="grid gap-6 @3xl/analitik:grid-cols-2">
                <CoverageSummaryCard />
                <NotesOverviewCard notes={notes} />
              </div>
            </section>
          </div>
        </CoverageProvider>
      </AnalyticsFilters>
    </DashboardTransition>
  );
}
