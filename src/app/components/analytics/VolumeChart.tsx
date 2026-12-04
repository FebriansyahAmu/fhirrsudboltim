"use client";

import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartAreaIcon } from "lucide-react";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { STATUS_CHART_CONFIG } from "@/app/components/dashboard/chart-config";
import { formatCompact, formatNumber } from "@/app/components/dashboard/format";
import type { DailyPoint } from "./types";

interface VolumeChartProps {
  series: DailyPoint[];
  /** "30 hari terakhir" dsb. */
  rangeLabel: string;
}

/**
 * Tren volume harian: area bertumpuk berhasil (bawah) + gagal (atas).
 * Garis tepi 2px, isian tipis, crosshair menunjuk hari; tooltip memuat dua seri.
 */
export function VolumeChart({ series, rangeLabel }: VolumeChartProps) {
  const hasData = series.some((p) => p.total > 0);
  const peak = series.reduce<DailyPoint | null>((b, p) => (p.total > (b?.total ?? 0) ? p : b), null);
  const active = series.filter((p) => p.total > 0).length;
  const perDay = active > 0 ? Math.round(series.reduce((s, p) => s + p.total, 0) / series.length) : 0;

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>
          <h2 id="tren-volume">Tren kiriman</h2>
        </CardTitle>
        <CardDescription className="text-pretty">
          Per hari, {rangeLabel}
          {peak && (
            <>
              {" "}· rata-rata <span className="font-medium text-foreground tabular-nums">{formatNumber(perDay)}</span>/hari
              {" "}· puncak <span className="font-medium text-foreground tabular-nums">{formatNumber(peak.total)}</span> ({peak.fullLabel})
            </>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {hasData ? (
          <>
            <ChartContainer config={STATUS_CHART_CONFIG} className="aspect-auto h-64 w-full @4xl/analitik:h-72">
              <AreaChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={24}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={40}
                  allowDecimals={false}
                  tickFormatter={(v: number) => formatCompact(v)}
                />
                <ChartTooltip
                  cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
                  content={
                    <ChartTooltipContent
                      indicator="line"
                      labelFormatter={(_, items) => items?.[0]?.payload?.fullLabel ?? ""}
                    />
                  }
                />
                <ChartLegend
                  content={<ChartLegendContent />}
                  itemSorter={(item) => (item.dataKey === "success" ? 0 : 1)}
                />
                {["success", "error"].map((key) => (
                  <Area
                    key={key}
                    dataKey={key}
                    stackId="kirim"
                    type="monotone"
                    stroke={`var(--color-${key})`}
                    strokeWidth={2}
                    fill={`var(--color-${key})`}
                    fillOpacity={0.14}
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
                    isAnimationActive={false}
                  />
                ))}
              </AreaChart>
            </ChartContainer>

            <table className="sr-only">
              <caption>Kiriman berhasil dan gagal per hari, {rangeLabel}</caption>
              <thead>
                <tr>
                  <th scope="col">Hari</th>
                  <th scope="col">Berhasil</th>
                  <th scope="col">Gagal</th>
                </tr>
              </thead>
              <tbody>
                {series.map((p) => (
                  <tr key={p.key}>
                    <th scope="row">{p.fullLabel}</th>
                    <td>{formatNumber(p.success)}</td>
                    <td>{formatNumber(p.error)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <Empty className="h-64 border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ChartAreaIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>Belum ada kiriman</EmptyTitle>
              <EmptyDescription>Tidak ada kiriman pada periode dan saringan ini.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
    </Card>
  );
}
