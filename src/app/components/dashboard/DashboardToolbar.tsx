"use client";

import { useOptimistic } from "react";
import { usePathname, useRouter } from "next/navigation";
import { RefreshCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useDashboardTransition } from "./DashboardTransition";
import { formatClock } from "./format";
import { PERIODS, PERIOD_META, isPeriod, type Period } from "./period";

interface DashboardToolbarProps {
  period: Period;
  generatedAt: string;
}

/**
 * Baris filter di atas semua konten yang dicakupnya: pemilih periode (kiri),
 * waktu pembaruan + muat ulang (kanan). Periode disimpan di URL (?periode=).
 */
export function DashboardToolbar({ period, generatedAt }: DashboardToolbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { pending, navigate } = useDashboardTransition();
  // Tombol yang dipilih langsung aktif walau data periode baru masih dimuat.
  const [selected, setSelected] = useOptimistic(period);

  function choose(value: string) {
    if (!isPeriod(value) || value === selected) return;
    navigate(() => {
      setSelected(value);
      router.replace(`${pathname}?periode=${value}`, { scroll: false });
    });
  }

  function refresh() {
    if (pending) return;
    navigate(() => router.refresh());
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={selected}
          onValueChange={choose}
          aria-label="Periode data"
        >
          {PERIODS.map((p) => (
            <ToggleGroupItem
              key={p}
              value={p}
              className="px-3 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground forced-colors:data-[state=on]:underline"
            >
              {PERIOD_META[p].label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <span className="text-xs text-muted-foreground">
          Dibanding {PERIOD_META[selected].compare}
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
