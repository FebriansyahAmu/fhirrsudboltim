"use client";

import { useId, useState, type KeyboardEvent, type Ref } from "react";
import { CalendarClockIcon, ChevronDownIcon, ClockIcon } from "lucide-react";
import { id as localeId } from "react-day-picker/locale";
import {
  APP_TIME_ZONE_LABEL,
  formatWallClock,
  nowWallClock,
  parseWallClock,
  toWallClock,
  type WallClockParts,
} from "@/app/lib/datetime-wita";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { labelIdOf, type FieldControlProps } from "./FormField";

interface DateTimeFieldProps extends Partial<FieldControlProps> {
  /** Jam dinding WITA "YYYY-MM-DDTHH:mm", atau "" bila kosong. */
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Pemilih tanggal + jam bergaya aplikasi (bukan picker bawaan peramban):
 * tombol filled → popover kalender, isian jam HH : mm, tombol "Sekarang".
 * Nilai selalu jam dinding WITA; konversi ke dateTime FHIR di `wallClockToIso`.
 */
export function DateTimeField({
  value,
  onChange,
  onBlur,
  disabled,
  placeholder = "Pilih tanggal & jam",
  className,
  ref,
  id,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: DateTimeFieldProps) {
  const [open, setOpen] = useState(false);
  const valueId = useId();
  const parts = parseWallClock(value);
  const label = formatWallClock(value);
  const selected = parts ? new Date(parts.year, parts.month - 1, parts.day) : undefined;

  const commit = (patch: Partial<WallClockParts>) => {
    const base = parts ?? parseWallClock(nowWallClock())!;
    onChange(toWallClock({ ...base, ...patch }));
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) onBlur?.();
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={ref}
          id={id}
          type="button"
          disabled={disabled}
          // Nama = label field + nilai tampak (bukan label saja).
          aria-labelledby={id ? `${labelIdOf(id)} ${valueId}` : undefined}
          // aria-invalid tidak berlaku untuk role button → galat cukup lewat
          // aria-describedby (pesan galat); tampilan memakai data-invalid.
          data-invalid={ariaInvalid ? "" : undefined}
          aria-describedby={ariaDescribedBy}
          className={cn(
            "flex h-8 w-full min-w-0 items-center gap-2 rounded-lg border border-transparent bg-muted px-2.5 text-left text-sm transition-colors outline-hidden",
            "hover:bg-[color-mix(in_oklch,var(--muted),var(--foreground)_5%)] focus-visible:border-ring focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-ring/20",
            "data-[state=open]:border-ring data-[state=open]:bg-card data-[state=open]:ring-2 data-[state=open]:ring-ring/20",
            "disabled:cursor-not-allowed disabled:opacity-60 data-invalid:border-destructive data-invalid:ring-2 data-invalid:ring-destructive/20",
            "dark:bg-input/30 dark:focus-visible:bg-input/30 dark:data-[state=open]:bg-input/30 dark:data-invalid:border-destructive/50 dark:data-invalid:ring-destructive/40 motion-reduce:transition-none",
            className,
          )}
        >
          <CalendarClockIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span id={valueId} className={cn("min-w-0 flex-1 truncate tabular-nums", !label && "text-muted-foreground")}>
            {label ?? placeholder}
            {label && <span className="sr-only"> {APP_TIME_ZONE_LABEL}</span>}
          </span>
          <span aria-hidden className="shrink-0 rounded bg-background/70 px-1 text-[10px] font-medium text-muted-foreground">
            {APP_TIME_ZONE_LABEL}
          </span>
          <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          locale={localeId}
          selected={selected}
          defaultMonth={selected}
          onSelect={(d) => d && commit({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() })}
          autoFocus
        />
        <div className="flex flex-wrap items-center gap-2 border-t px-3 py-2.5">
          <ClockIcon aria-hidden className="size-3.5 text-muted-foreground" />
          <div role="group" aria-label={`Jam (${APP_TIME_ZONE_LABEL})`} className="flex items-center gap-1">
            <TimeUnit label="Jam" value={parts?.hour} max={23} onCommit={(hour) => commit({ hour })} onDone={() => setOpen(false)} />
            <span aria-hidden className="text-sm font-medium text-muted-foreground">
              :
            </span>
            <TimeUnit
              label="Menit"
              value={parts?.minute}
              max={59}
              onCommit={(minute) => commit({ minute })}
              onDone={() => setOpen(false)}
            />
          </div>
          <span className="text-xs text-muted-foreground">{APP_TIME_ZONE_LABEL}</span>
          <div className="ml-auto flex items-center gap-1">
            <Button type="button" variant="ghost" size="xs" onClick={() => onChange(nowWallClock())}>
              Sekarang
            </Button>
            <Button type="button" variant="secondary" size="xs" onClick={() => setOpen(false)}>
              Selesai
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Satu satuan jam/menit: ketik 2 digit, atau panah atas/bawah (berputar). */
function TimeUnit({
  label,
  value,
  max,
  onCommit,
  onDone,
}: {
  label: string;
  value: number | undefined;
  max: number;
  onCommit: (n: number) => void;
  onDone: () => void;
}) {
  const shown = value == null ? "" : pad(value);
  const [draft, setDraft] = useState(shown);
  const [prevShown, setPrevShown] = useState(shown);
  // Sinkronkan draf saat nilai berubah dari luar (kalender, "Sekarang").
  if (prevShown !== shown) {
    setPrevShown(shown);
    setDraft(shown);
  }

  const parse = (s: string) => (/^\d{1,2}$/.test(s) && Number(s) <= max ? Number(s) : null);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const cur = parse(draft) ?? value ?? 0;
      const next = (cur + (e.key === "ArrowUp" ? 1 : -1) + max + 1) % (max + 1);
      setDraft(pad(next));
      onCommit(next);
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      const n = parse(draft);
      if (n != null) onCommit(n);
      onDone();
    }
  };

  return (
    <Input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={2}
      aria-label={label}
      placeholder="--"
      value={draft}
      onChange={(e) => {
        const next = e.target.value.replace(/\D/g, "").slice(0, 2);
        setDraft(next);
        const n = next.length === 2 ? parse(next) : null;
        if (n != null) onCommit(n);
      }}
      onBlur={() => {
        const n = parse(draft);
        if (n != null) {
          setDraft(pad(n));
          if (n !== value) onCommit(n);
        } else {
          setDraft(shown);
        }
      }}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={onKeyDown}
      className="h-7 w-10 px-0 text-center tabular-nums"
    />
  );
}
