import { CircleCheckIcon, CircleXIcon, SendIcon, TimerIcon } from "lucide-react";
import { DeltaBadge } from "./DeltaBadge";
import { formatDuration, formatNumber, formatPercent } from "./format";
import { KpiCard } from "./KpiCard";
import { Sparkline } from "./Sparkline";
import { SplitBar } from "./SplitBar";
import type { FailureCause, PeriodTotals } from "./types";

interface DeliveryKpisProps {
  current: PeriodTotals;
  previous: PeriodTotals;
  /** Pembanding untuk badge delta, mis. "30 hari sebelumnya". */
  compare: string;
  /** Seri waktu untuk sparkline (urut kronologis). */
  series: { total: number; error: number; avgMs: number | null }[];
  topFailure?: FailureCause;
  /** Judul tersembunyi bagian ini untuk pembaca layar. */
  heading: string;
}

/**
 * Empat KPI kiriman (Dashboard & Analitik): jumlah, tingkat berhasil, gagal,
 * rata-rata respons — masing-masing dengan badge delta dan visual mini.
 */
export function DeliveryKpis({ current, previous, compare, series, topFailure, heading }: DeliveryKpisProps) {
  const rate = current.total > 0 ? current.success / current.total : null;
  const prevRate = previous.total > 0 ? previous.success / previous.total : null;

  return (
    <section aria-labelledby="ringkasan-kiriman" className="@container/kpi">
      <h2 id="ringkasan-kiriman" className="sr-only">
        {heading}
      </h2>
      <div className="grid gap-3 @xl/kpi:grid-cols-2 @5xl/kpi:grid-cols-4">
        <KpiCard
          label="Kiriman"
          value={formatNumber(current.total)}
          icon={SendIcon}
          tone="primary"
          badge={<DeltaBadge current={current.total} previous={previous.total} compare={compare} />}
          visual={<Sparkline values={series.map((p) => p.total)} color="var(--primary)" />}
          hint={`${formatNumber(current.success)} berhasil · ${formatNumber(current.error)} gagal`}
        />
        <KpiCard
          label="Tingkat berhasil"
          value={rate === null ? "—" : formatPercent(rate)}
          icon={CircleCheckIcon}
          tone="success"
          badge={<DeltaBadge current={rate} previous={prevRate} mode="points" good="up" compare={compare} />}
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
          badge={<DeltaBadge current={current.error} previous={previous.error} good="down" compare={compare} />}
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
          badge={<DeltaBadge current={current.avgMs} previous={previous.avgMs} good="down" compare={compare} />}
          visual={<Sparkline values={series.map((p) => p.avgMs)} color="var(--info)" />}
          hint="Waktu tunggu tiap kiriman ke Satu Sehat"
        />
      </div>
    </section>
  );
}
