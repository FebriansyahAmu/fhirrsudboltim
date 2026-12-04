"use client";

import { useState, type PointerEvent } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/app/components/dashboard/format";

const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const HOURS = Array.from({ length: 24 }, (_, h) => h);

/**
 * Skala berurutan satu warna (primary): terang → gelap. Langkah memakai
 * transparansi di atas permukaan kartu, jadi tetap urut di mode gelap.
 * Akar kuadrat agar jam sepi tetap terbedakan dari nol walau ada jam sangat ramai.
 */
const STEPS = ["bg-primary/15", "bg-primary/30", "bg-primary/50", "bg-primary/72", "bg-primary"];

function level(v: number, max: number): number {
  if (v <= 0 || max <= 0) return -1;
  return Math.min(STEPS.length - 1, Math.ceil(Math.sqrt(v / max) * STEPS.length) - 1);
}

function hourRange(h: number): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(h)}.00–${p(h)}.59`;
}

interface ActivityHeatmapProps {
  /** grid[hari][jam], Senin = 0. */
  grid: number[][];
  rangeLabel: string;
}

/**
 * Pola waktu kirim: jumlah kiriman per hari-dalam-minggu × jam (WITA).
 * Tabel asli (header hari & jam, angka di tiap sel untuk pembaca layar);
 * arahkan penunjuk ke sel untuk membaca angkanya di baris keterangan.
 */
export function ActivityHeatmap({ grid, rangeLabel }: ActivityHeatmapProps) {
  const [hover, setHover] = useState<{ d: number; h: number } | null>(null);
  const max = Math.max(0, ...grid.flat());
  const total = grid.flat().reduce((s, v) => s + v, 0);

  type Cell = { d: number; h: number; v: number };
  const top = grid.reduce<Cell | null>(
    (best, row, d) => row.reduce<Cell | null>((b, v, h) => (v > (b?.v ?? 0) ? { d, h, v } : b), best),
    null,
  );

  function onPointerOver(e: PointerEvent<HTMLTableSectionElement>) {
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-cell]");
    if (!cell) return;
    setHover({ d: Number(cell.dataset.d), h: Number(cell.dataset.h) });
  }

  const readout = hover
    ? `${DAYS[hover.d]}, ${hourRange(hover.h)}: ${formatNumber(grid[hover.d][hover.h])} kiriman`
    : top
      ? `Tersibuk ${DAYS[top.d]}, ${hourRange(top.h)} (${formatNumber(top.v)} kiriman)`
      : "Belum ada kiriman";

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>
          <h2 id="pola-waktu">Pola waktu kirim</h2>
        </CardTitle>
        <CardDescription className="text-pretty">
          Jumlah kiriman per jam (WITA), dijumlahkan per hari dalam seminggu · {rangeLabel}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {/* Bukan aria-live: berubah tiap gerakan penunjuk. Angka lengkap ada di tabel. */}
          <p className="min-h-5 text-xs text-muted-foreground tabular-nums">{readout}</p>
          <div aria-hidden className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            Sedikit
            {STEPS.map((s) => (
              <span key={s} className={cn("size-3 rounded-[3px]", s)} />
            ))}
            Banyak
          </div>
        </div>

        <div
          role="region"
          aria-labelledby="pola-waktu"
          tabIndex={0}
          // relative: label sr-only (position absolute) ikut terpotong wadah gulir, tidak melebarkan halaman.
          className="relative -mx-1 overflow-x-auto rounded-md px-1 pb-1 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/80"
        >
          <table className="w-full min-w-[22rem] table-fixed border-separate border-spacing-[3px]">
            <caption className="sr-only">
              Jumlah kiriman per hari dan jam (WITA), {rangeLabel}. Total {formatNumber(total)} kiriman.
            </caption>
            <thead>
              <tr>
                <td className="w-9" />
                {HOURS.map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className="p-0 text-center text-[10px] font-normal text-muted-foreground tabular-nums"
                  >
                    {/* Label tampak tiap 3 jam; semua jam tetap terbaca pembaca layar. */}
                    <span className={h % 3 === 0 ? undefined : "sr-only"}>{String(h).padStart(2, "0")}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody onPointerOver={onPointerOver} onPointerLeave={() => setHover(null)}>
              {grid.map((row, d) => (
                <tr key={DAYS[d]}>
                  <th scope="row" className="pr-1 text-left text-[11px] font-normal text-muted-foreground">
                    <span aria-hidden>{DAYS[d].slice(0, 3)}</span>
                    <span className="sr-only">{DAYS[d]}</span>
                  </th>
                  {row.map((v, h) => {
                    const l = level(v, max);
                    const active = hover?.d === d && hover?.h === h;
                    return (
                      <td key={h} className="p-0">
                        <div
                          data-cell
                          data-d={d}
                          data-h={h}
                          className={cn(
                            "aspect-square w-full rounded-[3px] transition-shadow",
                            l < 0 ? "bg-muted/70" : STEPS[l],
                            active && "ring-2 ring-foreground/60 ring-offset-1 ring-offset-card",
                          )}
                        >
                          <span className="sr-only">{formatNumber(v)}</span>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
