"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartLineIcon } from "lucide-react";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { formatDuration, formatPercent } from "@/app/components/dashboard/format";
import type { DailyPoint } from "./types";

type Kind = "rate" | "latency";

const META: Record<
  Kind,
  {
    title: string;
    id: string;
    key: "rate" | "avgMs";
    config: ChartConfig;
    format: (v: number) => string;
    tick: (v: number) => string;
    /** Rendah = buruk untuk tingkat berhasil; tinggi = buruk untuk waktu respons. */
    worst: "min" | "max";
  }
> = {
  rate: {
    title: "Tingkat berhasil",
    id: "tren-tingkat",
    key: "rate",
    config: { rate: { label: "Berhasil", color: "var(--primary)" } },
    format: (v) => formatPercent(v),
    tick: (v) => `${Math.round(v * 100)}%`,
    worst: "min",
  },
  latency: {
    title: "Rata-rata waktu respons",
    id: "tren-respons",
    key: "avgMs",
    config: { avgMs: { label: "Rata-rata", color: "var(--info)" } },
    format: (v) => formatDuration(v),
    tick: (v) => (v >= 1000 ? `${(v / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} dtk` : `${v}`),
    worst: "max",
  },
};

interface DailyLineChartProps {
  kind: Kind;
  series: DailyPoint[];
  /** Nilai periode keseluruhan (untuk deskripsi), mis. tingkat berhasil total. */
  overall: number | null;
}

/**
 * Grafik garis satu seri per hari, satu sumbu: tingkat berhasil ATAU waktu
 * respons (tidak digabung ke satu grafik dua sumbu). Hari tanpa kiriman = celah.
 */
export function DailyLineChart({ kind, series, overall }: DailyLineChartProps) {
  const m = META[kind];
  const points = series.filter((p) => p[m.key] !== null);
  const worst = points.reduce<DailyPoint | null>((w, p) => {
    if (!w) return p;
    const a = p[m.key] as number;
    const b = w[m.key] as number;
    return (m.worst === "min" ? a < b : a > b) ? p : w;
  }, null);

  // Sumbu tingkat berhasil: mulai dari kelipatan 10% di bawah nilai terendah,
  // langkah bulat (5% bila rentangnya sempit) agar label sumbu rapi.
  const minRate = Math.min(1, ...points.map((p) => p.rate ?? 1));
  const lo = Math.max(0, Math.floor(minRate * 10) / 10 - (minRate >= 0.99 ? 0.1 : 0));
  const step = 1 - lo <= 0.2 ? 0.05 : 0.1;
  const rateTicks = Array.from({ length: Math.round((1 - lo) / step) + 1 }, (_, i) =>
    Math.round((lo + i * step) * 100) / 100,
  );

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>
          <h2 id={m.id}>{m.title}</h2>
        </CardTitle>
        <CardDescription className="text-pretty">
          {overall === null ? (
            "Per hari"
          ) : (
            <>
              Periode ini <span className="font-medium text-foreground tabular-nums">{m.format(overall)}</span>
              {worst && points.length > 1 && (
                <>
                  {" "}· {m.worst === "min" ? "terendah" : "terlama"}{" "}
                  <span className="font-medium text-foreground tabular-nums">{m.format(worst[m.key] as number)}</span>{" "}
                  ({worst.fullLabel})
                </>
              )}
            </>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {points.length > 0 ? (
          <>
            <ChartContainer config={m.config} className="aspect-auto h-44 w-full">
              <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={28}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={44}
                  domain={kind === "rate" ? [lo, 1] : [0, "auto"]}
                  ticks={kind === "rate" ? rateTicks : undefined}
                  tickFormatter={(v: number) => m.tick(v)}
                />
                <ChartTooltip
                  cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
                  content={
                    <ChartTooltipContent
                      indicator="line"
                      labelFormatter={(_, items) => items?.[0]?.payload?.fullLabel ?? ""}
                      formatter={(value, _name, item) => (
                        <div className="flex w-full items-center justify-between gap-3">
                          <span className="flex items-center gap-1.5 text-muted-foreground">
                            <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: item.color }} />
                            {m.config[m.key]?.label}
                          </span>
                          <span className="font-mono font-medium text-foreground tabular-nums">
                            {m.format(Number(value))}
                          </span>
                        </div>
                      )}
                    />
                  }
                />
                <Line
                  dataKey={m.key}
                  type="monotone"
                  stroke={`var(--color-${m.key})`}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ChartContainer>

            <table className="sr-only">
              <caption>{m.title} per hari</caption>
              <thead>
                <tr>
                  <th scope="col">Hari</th>
                  <th scope="col">{m.title}</th>
                </tr>
              </thead>
              <tbody>
                {series.map((p) => (
                  <tr key={p.key}>
                    <th scope="row">{p.fullLabel}</th>
                    <td>{p[m.key] === null ? "Tidak ada kiriman" : m.format(p[m.key] as number)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <Empty className="h-44 border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ChartLineIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>Belum ada data</EmptyTitle>
              <EmptyDescription>Tidak ada kiriman pada periode ini.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
    </Card>
  );
}
