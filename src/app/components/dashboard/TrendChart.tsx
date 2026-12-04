"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartColumnIcon } from "lucide-react";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { formatCompact, formatNumber } from "./format";
import type { SeriesPoint } from "./types";

// Warna status (dicek dengan validator palet: ΔE CVD 8,4 terang, lolos gelap).
// Identitas tidak hanya warna: legenda, urutan tumpukan tetap, tooltip, tabel.
const config = {
  success: {
    label: "Berhasil",
    theme: { light: "var(--success)", dark: "oklch(59.6% 0.145 163.225)" },
  },
  error: {
    label: "Gagal",
    theme: { light: "var(--destructive)", dark: "oklch(63.7% 0.237 25.331)" },
  },
} satisfies ChartConfig;

const GAP = 2; // celah permukaan antarsegmen (px)
const RADIUS = 4; // ujung data membulat, dasar persegi

type ShapeProps = {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  payload?: SeriesPoint;
};

/** Persegi dengan sudut atas membulat (dasar tetap persegi). */
function topRounded(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h));
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

function SuccessShape({ x = 0, y = 0, width = 0, height = 0, fill, payload }: ShapeProps) {
  if (height <= 0) return null;
  const isTop = (payload?.error ?? 0) === 0;
  return <path d={topRounded(x, y, width, height, isTop ? RADIUS : 0)} fill={fill} />;
}

function ErrorShape({ x = 0, y = 0, width = 0, height = 0, fill, payload }: ShapeProps) {
  if (height <= 0) return null;
  // Sisakan celah 2px di bawah segmen gagal bila ada segmen berhasil di bawahnya.
  const gap = (payload?.success ?? 0) > 0 ? Math.min(GAP, height - 1) : 0;
  return <path d={topRounded(x, y, width, height - gap, RADIUS)} fill={fill} />;
}

interface TrendChartProps {
  series: SeriesPoint[];
  granularity: string;
}

export function TrendChart({ series, granularity }: TrendChartProps) {
  const hasData = series.some((p) => p.total > 0);
  const peak = series.reduce<SeriesPoint | null>(
    (best, p) => (p.total > (best?.total ?? 0) ? p : best),
    null,
  );

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>
          <h2 id="tren-kiriman">Tren kiriman</h2>
        </CardTitle>
        <CardDescription>
          {granularity}
          {peak && (
            <>
              {" "}· puncak <span className="font-medium text-foreground tabular-nums">{formatNumber(peak.total)}</span> ({peak.fullLabel})
            </>
          )}
        </CardDescription>
      </CardHeader>
      {/* Di layar lebar kartu ini sejajar "Perlu perhatian": grafik mengisi sisa tinggi. */}
      <CardContent className="flex flex-1 flex-col">
        {hasData ? (
          <>
            <ChartContainer
              config={config}
              className="aspect-auto h-64 w-full @5xl/dash:h-auto @5xl/dash:min-h-64 @5xl/dash:flex-1"
            >
              <BarChart data={series} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="22%">
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={12}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={40}
                  allowDecimals={false}
                  tickFormatter={(v: number) => formatCompact(v)}
                />
                <ChartTooltip
                  cursor={{ radius: 4 }}
                  content={
                    <ChartTooltipContent
                      indicator="line"
                      labelFormatter={(_, items) => items?.[0]?.payload?.fullLabel ?? ""}
                    />
                  }
                />
                {/* Urutan legenda mengikuti tumpukan dari bawah: Berhasil, lalu Gagal. */}
                <ChartLegend
                  content={<ChartLegendContent />}
                  itemSorter={(item) => (item.dataKey === "success" ? 0 : 1)}
                />
                <Bar
                  dataKey="success"
                  stackId="kirim"
                  fill="var(--color-success)"
                  maxBarSize={24}
                  shape={SuccessShape}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="error"
                  stackId="kirim"
                  fill="var(--color-error)"
                  maxBarSize={24}
                  shape={ErrorShape}
                  isAnimationActive={false}
                />
              </BarChart>
            </ChartContainer>

            {/* Tabel alternatif: nilai yang sama tanpa harus hover. */}
            <table className="sr-only">
              <caption>Kiriman berhasil dan gagal, {granularity.toLowerCase()}</caption>
              <thead>
                <tr>
                  <th scope="col">Waktu</th>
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
                <ChartColumnIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>Belum ada kiriman</EmptyTitle>
              <EmptyDescription>Tidak ada kiriman pada periode ini.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
    </Card>
  );
}
