import {
  CircleCheckIcon,
  CircleXIcon,
  LayoutDashboardIcon,
  SendIcon,
  TimerIcon,
} from "lucide-react";
import { PageHeader } from "@/app/components/common/PageHeader";
import { AttentionCard } from "./AttentionCard";
import { CoverageCard } from "./CoverageCard";
import { DashboardToolbar } from "./DashboardToolbar";
import { DashboardTransition, PendingRegion } from "./DashboardTransition";
import { DeltaBadge } from "./DeltaBadge";
import { formatDuration, formatLongDate, formatNumber, formatPercent, formatRelative } from "./format";
import { KpiCard } from "./KpiCard";
import type { ModuleStats } from "./ModuleCard";
import { ModuleTabs } from "./ModuleTabs";
import { NotesCard } from "./NotesCard";
import { PERIOD_META } from "./period";
import { RecentActivity } from "./RecentActivity";
import { ResourceBreakdownCard } from "./ResourceBreakdownCard";
import { Sparkline } from "./Sparkline";
import { SplitBar } from "./SplitBar";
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
  const rate = current.total > 0 ? current.success / current.total : null;
  const prevRate = previous.total > 0 ? previous.success / previous.total : null;
  const topFailure = data.failures[0];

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
          <section aria-labelledby="ringkasan-kiriman">
            <h2 id="ringkasan-kiriman" className="sr-only">
              Ringkasan kiriman, {meta.label.toLowerCase()}
            </h2>
            <div className="grid gap-3 @xl/dash:grid-cols-2 @5xl/dash:grid-cols-4">
              <KpiCard
                label="Kiriman"
                value={formatNumber(current.total)}
                icon={SendIcon}
                tone="primary"
                badge={
                  <DeltaBadge current={current.total} previous={previous.total} compare={meta.compare} />
                }
                visual={<Sparkline values={series.map((p) => p.total)} color="var(--primary)" />}
                hint={`${formatNumber(current.success)} berhasil · ${formatNumber(current.error)} gagal`}
              />
              <KpiCard
                label="Tingkat berhasil"
                value={rate === null ? "—" : formatPercent(rate)}
                icon={CircleCheckIcon}
                tone="success"
                badge={
                  <DeltaBadge current={rate} previous={prevRate} mode="points" good="up" compare={meta.compare} />
                }
                visual={
                  <div className="flex h-8 items-center">
                    <SplitBar success={current.success} failed={current.error} total={current.total} />
                  </div>
                }
                hint={current.total > 0 ? `dari ${formatNumber(current.total)} kiriman` : "Belum ada kiriman"}
              />
              <KpiCard
                label="Gagal"
                value={formatNumber(current.error)}
                icon={CircleXIcon}
                tone="danger"
                badge={
                  <DeltaBadge current={current.error} previous={previous.error} good="down" compare={meta.compare} />
                }
                visual={<Sparkline values={series.map((p) => p.error)} color="var(--destructive)" />}
                hint={
                  topFailure
                    ? `Terbanyak: ${topFailure.resourceType} (${formatNumber(topFailure.total)}×)`
                    : "Tidak ada kiriman gagal"
                }
              />
              <KpiCard
                label="Rata-rata respons"
                value={formatDuration(current.avgMs)}
                icon={TimerIcon}
                tone="info"
                badge={
                  <DeltaBadge current={current.avgMs} previous={previous.avgMs} good="down" compare={meta.compare} />
                }
                visual={<Sparkline values={series.map((p) => p.avgMs)} color="var(--info)" />}
                hint="Waktu tunggu tiap kiriman ke Satu Sehat"
              />
            </div>
          </section>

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

