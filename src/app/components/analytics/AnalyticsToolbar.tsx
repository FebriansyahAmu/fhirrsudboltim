"use client";

import { RefreshCwIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { formatClock, formatNumber } from "@/app/components/dashboard/format";
import { useAnalyticsFilters } from "./AnalyticsFilters";
import { ANALYTICS_PERIODS, ANALYTICS_PERIOD_META, isAnalyticsPeriod } from "./filters";

const ALL = "semua";

interface AnalyticsToolbarProps {
  generatedAt: string;
  /** Pilihan resource: nama + jumlah kiriman pada periode. */
  options: { resourceType: string; total: number }[];
}

/**
 * Satu baris filter di atas semua konten yang dicakupnya: periode, resource,
 * hapus saringan; di kanan waktu pembaruan + muat ulang. Disimpan di URL.
 */
export function AnalyticsToolbar({ generatedAt, options }: AnalyticsToolbarProps) {
  const { period, resource, pending, apply, refresh } = useAnalyticsFilters();

  // Resource dari URL yang tidak punya kiriman di periode ini tetap bisa dipilih.
  const items =
    resource && !options.some((o) => o.resourceType === resource)
      ? [...options, { resourceType: resource, total: 0 }]
      : options;
  const sorted = [...items].sort((a, b) => a.resourceType.localeCompare(b.resourceType));

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={period}
          onValueChange={(v) => isAnalyticsPeriod(v) && apply({ period: v })}
          aria-label="Periode data"
        >
          {ANALYTICS_PERIODS.map((p) => (
            <ToggleGroupItem
              key={p}
              value={p}
              className="px-3 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground forced-colors:data-[state=on]:underline"
            >
              {ANALYTICS_PERIOD_META[p].label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <Select
          value={resource ?? ALL}
          onValueChange={(v) => apply({ resource: v === ALL ? null : v })}
        >
          <SelectTrigger
            size="sm"
            aria-label="Saring resource"
            className={cn("min-w-40", resource && "border-primary/40 bg-accent/60 text-accent-foreground")}
          >
            {/* Teks pemicu sengaja tanpa angka jumlah yang ada di tiap pilihan. */}
            <SelectValue>{resource ?? "Semua resource"}</SelectValue>
          </SelectTrigger>
          <SelectContent position="popper" align="start" className="max-h-80">
            <SelectItem value={ALL}>Semua resource</SelectItem>
            <SelectSeparator />
            <SelectGroup>
              <SelectLabel>Resource pada periode ini</SelectLabel>
              {sorted.map((o) => (
                <SelectItem key={o.resourceType} value={o.resourceType}>
                  {o.resourceType}
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatNumber(o.total)}
                  </span>
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>

        {resource && (
          <Button variant="ghost" size="sm" onClick={() => apply({ resource: null })}>
            <XIcon data-icon="inline-start" aria-hidden />
            Hapus saringan
          </Button>
        )}

        <span className="text-xs text-muted-foreground">
          Dibanding {ANALYTICS_PERIOD_META[period].compare}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
          {pending ? "Memuat…" : `Diperbarui ${formatClock(generatedAt)} WITA`}
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={refresh}
              aria-label="Muat ulang data"
              aria-disabled={pending || undefined}
            >
              <RefreshCwIcon
                aria-hidden
                className={cn(pending && "animate-spin motion-reduce:[animation-duration:3s]")}
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Muat ulang data</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}
