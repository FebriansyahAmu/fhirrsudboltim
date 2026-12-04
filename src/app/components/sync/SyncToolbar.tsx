"use client";

import { useId } from "react";
import { EyeOffIcon, RefreshCwIcon, StickyNoteIcon } from "lucide-react";
import { DateRangeFilter } from "@/app/components/common/DateRangeFilter";
import { MARKS, MARK_META } from "@/app/components/common/MarkBadge";
import {
  countForFilter,
  type ListQuery,
  type SyncFilter,
  type SyncListResponse,
} from "@/app/lib/ihs/sync-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const STATUS: { value: SyncFilter; label: string; hint: string }[] = [
  { value: "semua", label: "Semua", hint: "Semua baris" },
  { value: "belum", label: "Belum", hint: "Belum terkirim ke Satu Sehat" },
  { value: "siap", label: "Siap", hint: "Belum terkirim dan ditandai siap kirim di SIMGOS" },
  { value: "terkirim", label: "Terkirim", hint: "Sudah punya ID Satu Sehat" },
];

const ALL_NOTES = "semua";

const fmt = (n: number) => n.toLocaleString("id-ID");

interface SyncToolbarProps {
  query: ListQuery;
  data: SyncListResponse | null;
  loading: boolean;
  /** Proses kirim berjalan → saringan dikunci. */
  busy: boolean;
  onChange: (patch: Partial<ListQuery>) => void;
  onRefresh: () => void;
}

/**
 * Saringan daftar: status kirim (dengan jumlah), tanggal, catatan, dan
 * sembunyikan bercatatan. Semua perubahan kembali ke halaman 1.
 */
export function SyncToolbar({ query, data, loading, busy, onChange, onRefresh }: SyncToolbarProps) {
  const hideId = useId();
  const summary = data?.summary;
  const noteCounts = data?.noteCounts;
  const hiddenCount = data?.hideNoted ? countForFilter(data.notedHidden, query.filter) : 0;
  const supportsDate = data?.supportsDate ?? true;

  const set = (patch: Partial<ListQuery>) => {
    if (busy) return;
    onChange({ ...patch, page: 1 });
  };

  return (
    <div className="space-y-2">
      <div className="-mx-1 overflow-x-auto px-1 pb-0.5">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={query.filter}
          onValueChange={(v) => v && set({ filter: v as SyncFilter })}
          aria-label="Saring status kirim"
          className="w-max"
        >
          {STATUS.map((s) => (
            <ToggleGroupItem
              key={s.value}
              value={s.value}
              aria-disabled={busy || undefined}
              title={s.hint}
              className="gap-1.5 px-2.5 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground aria-disabled:opacity-60 forced-colors:data-[state=on]:underline"
            >
              {s.label}
              <span className="text-[11px] text-muted-foreground tabular-nums group-data-[state=on]/toggle:text-current">
                {summary ? fmt(countForFilter(summary, s.value)) : "–"}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {supportsDate && (
          <DateRangeFilter
            from={query.from}
            to={query.to}
            disabled={busy}
            onChange={(from, to) => set({ from, to })}
          />
        )}

        <Select
          value={query.note || ALL_NOTES}
          disabled={busy}
          onValueChange={(v) => set({ note: v === ALL_NOTES ? "" : v, hideNoted: false })}
        >
          <SelectTrigger
            size="sm"
            aria-label="Saring catatan"
            className={cn("min-w-36", query.note && "border-primary/40 bg-accent/60 text-accent-foreground")}
          >
            <StickyNoteIcon aria-hidden className="size-3.5 text-muted-foreground" />
            <SelectValue>
              {query.note === ""
                ? "Semua catatan"
                : query.note === "ada"
                  ? "Ada catatan"
                  : (MARK_META[query.note as keyof typeof MARK_META]?.label ?? query.note)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent position="popper" align="start">
            <SelectItem value={ALL_NOTES}>Semua catatan</SelectItem>
            <SelectSeparator />
            <SelectGroup>
              <SelectLabel>Hanya bercatatan</SelectLabel>
              <SelectItem value="ada">
                Ada catatan
                <span className="text-xs text-muted-foreground tabular-nums">{fmt(noteCounts?.total ?? 0)}</span>
              </SelectItem>
              {MARKS.map((m) => {
                const meta = MARK_META[m];
                const Icon = meta.icon;
                return (
                  <SelectItem key={m} value={m}>
                    <Icon aria-hidden className={cn("size-3.5", meta.className.split(" ").find((c) => c.startsWith("text-")))} />
                    {meta.label}
                    <span className="text-xs text-muted-foreground tabular-nums">{fmt(noteCounts?.[m] ?? 0)}</span>
                  </SelectItem>
                );
              })}
            </SelectGroup>
          </SelectContent>
        </Select>

        <div
          className={cn(
            "flex h-7 items-center gap-2 rounded-md border px-2.5",
            query.hideNoted && "border-primary/40 bg-accent/60 text-accent-foreground",
          )}
        >
          <Switch
            id={hideId}
            size="sm"
            checked={query.hideNoted}
            disabled={busy}
            onCheckedChange={(v) => set({ hideNoted: v, note: v ? "" : query.note })}
          />
          <Label htmlFor={hideId} className="text-xs font-normal">
            <EyeOffIcon aria-hidden className="size-3.5 text-muted-foreground" />
            Sembunyikan bercatatan
          </Label>
          {query.hideNoted && hiddenCount > 0 && (
            <Badge variant="secondary" className="h-4 px-1.5 text-[10px] tabular-nums">
              {fmt(hiddenCount)} tersembunyi
            </Badge>
          )}
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="ml-auto"
              onClick={() => !busy && onRefresh()}
              aria-label="Muat ulang daftar"
              aria-disabled={busy || undefined}
            >
              <RefreshCwIcon
                aria-hidden
                className={cn(loading && "animate-spin motion-reduce:[animation-duration:3s]")}
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{busy ? "Dikunci selama pengiriman" : "Muat ulang daftar"}</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}
