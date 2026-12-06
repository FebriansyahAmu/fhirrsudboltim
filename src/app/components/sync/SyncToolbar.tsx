"use client";

import { useId } from "react";
import { EyeOffIcon, RefreshCwIcon, StickyNoteIcon } from "lucide-react";
import { DateRangeFilter } from "@/app/components/common/DateRangeFilter";
import { MARKS, MARK_META } from "@/app/components/common/MarkBadge";
import { SCROLL_ROW } from "@/app/components/common/scroll-row";
import {
  countForFilter,
  type ListQuery,
  type SyncFilter,
  type SyncListResponse,
} from "@/app/lib/ihs/sync-client";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { KeySearch } from "./KeySearch";

const STATUS: { value: SyncFilter; label: string; hint: string }[] = [
  { value: "semua", label: "Semua", hint: "Semua baris" },
  { value: "belum", label: "Belum", hint: "Belum terkirim ke Satu Sehat" },
  { value: "siap", label: "Siap", hint: "Belum terkirim dan ditandai siap kirim di SIMGOS" },
  { value: "terkirim", label: "Terkirim", hint: "Sudah punya ID Satu Sehat" },
];

const ALL_NOTES = "semua";
const NO_NOTES = "tanpa";

/** Warna ikon tanda (selaras MarkBadge) — literal agar kelasnya terbangkitkan. */
const MARK_TEXT: Record<(typeof MARKS)[number], string> = {
  merah: "text-destructive",
  kuning: "text-warning",
  hijau: "text-success",
  biru: "text-info",
};

function NoteCount({ n }: { n: number | undefined }) {
  return (
    <span className="text-[11px] text-muted-foreground tabular-nums group-data-[state=on]/toggle:font-semibold group-data-[state=on]/toggle:text-primary">
      {n == null ? "–" : fmt(n)}
    </span>
  );
}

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
 * Saringan daftar: status kirim (dengan jumlah), tanggal, dan satu baris chip
 * catatan (semua · tanpa catatan · ada catatan · per tanda). Semua perubahan
 * kembali ke halaman 1.
 */
export function SyncToolbar({ query, data, loading, busy, onChange, onRefresh }: SyncToolbarProps) {
  const noteLabelId = useId();
  const summary = data?.summary;
  const noteCounts = data?.noteCounts;
  const hiddenCount = data?.hideNoted ? countForFilter(data.notedHidden, query.filter) : 0;
  const supportsDate = data?.supportsDate ?? true;

  const set = (patch: Partial<ListQuery>) => {
    if (busy) return;
    onChange({ ...patch, page: 1 });
  };

  // Satu saringan catatan: "tanpa" = sembunyikan bercatatan (noted=exclude),
  // selain itu mode bercatatan server — keduanya saling eksklusif.
  // Mode bercatatan (ada/tanda) diabaikan server selama pencarian aktif →
  // memilihnya mengosongkan pencarian, dan sebaliknya.
  const noteValue = query.hideNoted ? NO_NOTES : query.note || ALL_NOTES;
  const setNote = (v: string) =>
    set(
      v === NO_NOTES
        ? { hideNoted: true, note: "" }
        : v === ALL_NOTES
          ? { hideNoted: false, note: "" }
          : { hideNoted: false, note: v, key: "" },
    );
  const searchLabel = data?.searchLabel ?? data?.keyLabel ?? "key";

  return (
    // <search>: landmark untuk kontrol saringan (div bila peramban belum kenal → `block`).
    <search aria-label="Saring daftar" className="block space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className={cn(SCROLL_ROW, "-mx-1 max-w-full min-w-0 px-1 pb-0.5")}>
          <ToggleGroup
            type="single"
            variant="segmented"
            size="sm"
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
                className="gap-1.5 px-2.5 aria-disabled:opacity-60"
              >
                {s.label}
                <span className="text-[11px] text-muted-foreground tabular-nums group-data-[state=on]/toggle:font-semibold group-data-[state=on]/toggle:text-primary">
                  {summary ? fmt(countForFilter(summary, s.value)) : "–"}
                </span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <KeySearch
          label={searchLabel}
          value={query.key}
          disabled={busy}
          onSearch={(key) => set({ key, note: "" })}
        />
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

        <div className="flex max-w-full min-w-0 items-center gap-2">
          <span id={noteLabelId} className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
            <StickyNoteIcon aria-hidden className="size-3.5" />
            <span className="@max-sm/sync:sr-only">Catatan</span>
          </span>
          <div className={cn(SCROLL_ROW, "-my-1 min-w-0 py-1")}>
            <ToggleGroup
              type="single"
              variant="segmented"
              size="sm"
              value={noteValue}
              onValueChange={(v) => v && setNote(v)}
              aria-labelledby={noteLabelId}
              className="w-max"
            >
              <ToggleGroupItem value={ALL_NOTES} aria-disabled={busy || undefined} className="px-2.5 aria-disabled:opacity-60">
                Semua
              </ToggleGroupItem>
              <ToggleGroupItem
                value={NO_NOTES}
                aria-disabled={busy || undefined}
                title="Sembunyikan baris bercatatan (catatan apa pun)"
                className="gap-1.5 px-2.5 aria-disabled:opacity-60"
              >
                <EyeOffIcon aria-hidden data-icon="inline-start" />
                Tanpa catatan
              </ToggleGroupItem>
              <ToggleGroupItem
                value="ada"
                aria-disabled={busy || undefined}
                title="Hanya baris yang punya catatan"
                className="gap-1.5 px-2.5 aria-disabled:opacity-60"
              >
                Ada catatan
                <NoteCount n={noteCounts?.total} />
              </ToggleGroupItem>
              {MARKS.filter((m) => (noteCounts?.[m] ?? 0) > 0 || query.note === m).map((m) => {
                const meta = MARK_META[m];
                const Icon = meta.icon;
                return (
                  <ToggleGroupItem
                    key={m}
                    value={m}
                    aria-disabled={busy || undefined}
                    title={`Hanya tanda “${meta.label}”`}
                    className="gap-1.5 px-2.5 aria-disabled:opacity-60"
                  >
                    <Icon aria-hidden data-icon="inline-start" className={MARK_TEXT[m]} />
                    {meta.label}
                    <NoteCount n={noteCounts?.[m]} />
                  </ToggleGroupItem>
                );
              })}
            </ToggleGroup>
          </div>
          {query.hideNoted && hiddenCount > 0 && (
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {fmt(hiddenCount)} disembunyikan
            </span>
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
    </search>
  );
}
