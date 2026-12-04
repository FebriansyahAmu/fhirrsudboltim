"use client";

import { Area, AreaChart, YAxis } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";

interface SparklineProps {
  values: (number | null)[];
  /** Warna garis (token CSS), mis. "var(--primary)". */
  color: string;
}

/**
 * Tren mini dekoratif (nilai lengkap ada di grafik tren & tabelnya): garis 2px,
 * isian 10%, titik akhir menandai periode terkini. Tidak fokus & tanpa tooltip.
 */
export function Sparkline({ values, color }: SparklineProps) {
  if (values.filter((v) => v !== null).length < 2) return <div aria-hidden className="h-8" />;
  const data = values.map((v, i) => ({ i, v }));
  const config = { v: { label: "Nilai", color } } satisfies ChartConfig;
  const last = data.length - 1;

  return (
    <div aria-hidden className="h-8">
      <ChartContainer config={config} className="aspect-auto size-full">
        <AreaChart data={data} margin={{ top: 5, right: 5, bottom: 1, left: 0 }} accessibilityLayer={false}>
          <YAxis hide domain={[0, "dataMax"]} />
          <Area
            dataKey="v"
            type="monotone"
            stroke="var(--color-v)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="var(--color-v)"
            fillOpacity={0.1}
            connectNulls
            isAnimationActive={false}
            activeDot={false}
            dot={(props: { cx?: number; cy?: number; index?: number }) =>
              props.index === last && props.cx != null && props.cy != null ? (
                <circle
                  key="akhir"
                  cx={props.cx}
                  cy={props.cy}
                  r={3.5}
                  fill="var(--color-v)"
                  stroke="var(--card)"
                  strokeWidth={2}
                />
              ) : (
                <g key={props.index} />
              )
            }
          />
        </AreaChart>
      </ChartContainer>
    </div>
  );
}
