"use client";

import { useState } from "react";
import { CalendarDaysIcon, ChevronDownIcon, XIcon } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { id as localeId } from "react-day-picker/locale";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

// Tanggal LOKAL `YYYY-MM-DD` (selaras encoding refId YYMMDD di server).
function toKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
function fromKey(s: string | null): Date | undefined {
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null;
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

const SHORT = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" });
const LONG = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });

function rangeLabel(from: Date | undefined, to: Date | undefined): string {
  if (!from) return "Semua tanggal";
  if (!to || toKey(from) === toKey(to)) return LONG.format(from);
  const sameYear = from.getFullYear() === to.getFullYear();
  return `${(sameYear ? SHORT : LONG).format(from)} – ${LONG.format(to)}`;
}

const PRESETS: { label: string; range: () => [Date, Date] }[] = [
  { label: "Hari ini", range: () => [new Date(), new Date()] },
  { label: "7 hari", range: () => [addDays(new Date(), -6), new Date()] },
  { label: "30 hari", range: () => [addDays(new Date(), -29), new Date()] },
  {
    label: "Bulan ini",
    range: () => {
      const n = new Date();
      return [new Date(n.getFullYear(), n.getMonth(), 1), n];
    },
  },
];

interface DateRangeFilterProps {
  from: string | null;
  to: string | null;
  onChange: (from: string | null, to: string | null) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Saringan rentang tanggal: pemicu kecil + popover kalender (2 bulan di
 * desktop, 1 di mobile) dengan preset cepat. Perubahan langsung diterapkan.
 */
export function DateRangeFilter({ from, to, onChange, disabled, className }: DateRangeFilterProps) {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();
  const start = fromKey(from);
  const end = fromKey(to);
  const active = Boolean(start);
  const selected: DateRange | undefined = start ? { from: start, to: end } : undefined;

  const apply = (a: Date | undefined, b: Date | undefined) =>
    onChange(a ? toKey(a) : null, b ? toKey(b) : null);

  return (
    <div className={cn("flex items-center", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            aria-label={`Rentang tanggal: ${rangeLabel(start, end)}`}
            className={cn(
              "justify-start font-normal tabular-nums",
              active && "rounded-r-none border-primary/40 bg-accent/60 text-accent-foreground",
            )}
          >
            <CalendarDaysIcon aria-hidden data-icon="inline-start" />
            {rangeLabel(start, end)}
            <ChevronDownIcon aria-hidden data-icon="inline-end" className="opacity-60" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <div className="flex flex-col sm:flex-row">
            <div
              role="group"
              aria-label="Rentang cepat"
              className="flex gap-1 overflow-x-auto border-b p-2 sm:w-32 sm:flex-col sm:border-r sm:border-b-0"
            >
              {PRESETS.map((p) => (
                <Button
                  key={p.label}
                  variant="ghost"
                  size="sm"
                  className="justify-start"
                  onClick={() => {
                    const [a, b] = p.range();
                    apply(a, b);
                    setOpen(false);
                  }}
                >
                  {p.label}
                </Button>
              ))}
              <Separator className="my-1 hidden sm:block" />
              <Button
                variant="ghost"
                size="sm"
                className="justify-start text-muted-foreground"
                disabled={!active}
                onClick={() => {
                  apply(undefined, undefined);
                  setOpen(false);
                }}
              >
                Semua tanggal
              </Button>
            </div>
            <Calendar
              mode="range"
              locale={localeId}
              numberOfMonths={isMobile ? 1 : 2}
              defaultMonth={end ?? start ?? addDays(new Date(), isMobile ? 0 : -30)}
              selected={selected}
              onSelect={(r) => apply(r?.from, r?.to)}
              disabled={{ after: new Date() }}
            />
          </div>
        </PopoverContent>
      </Popover>
      {active && (
        <Button
          variant="outline"
          size="icon-sm"
          disabled={disabled}
          onClick={() => apply(undefined, undefined)}
          aria-label="Hapus saringan tanggal"
          className="-ml-px rounded-l-none border-primary/40 bg-accent/60 text-accent-foreground"
        >
          <XIcon aria-hidden />
        </Button>
      )}
    </div>
  );
}
