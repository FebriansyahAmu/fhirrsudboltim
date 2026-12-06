"use client";

import { ChevronLeftIcon, ChevronRightIcon, ChevronsLeftIcon, ChevronsRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface PagerBarProps {
  page: number;
  totalPages: number;
  totalRows: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  /** Kunci navigasi (mis. saat proses kirim berjalan). */
  disabled?: boolean;
  /** Satuan baris, mis. "baris", "log". */
  unit?: string;
  className?: string;
}

const fmt = (n: number) => n.toLocaleString("id-ID");

/** Navigasi halaman ringkas: rentang baris di kiri, tombol ikon kecil di kanan. */
export function PagerBar({
  page,
  totalPages,
  totalRows,
  pageSize,
  onPageChange,
  disabled = false,
  unit = "baris",
  className,
}: PagerBarProps) {
  if (totalRows === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalRows);
  const pages = Math.max(1, totalPages);
  const go = (p: number) => onPageChange(Math.min(Math.max(1, p), pages));

  return (
    <nav
      aria-label="Navigasi halaman"
      className={cn("flex flex-wrap items-center justify-between gap-2", className)}
    >
      <p className="text-xs text-muted-foreground tabular-nums">
        {fmt(from)}–{fmt(to)} dari {fmt(totalRows)} {unit}
      </p>
      {pages > 1 && (
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden sm:inline-flex"
            onClick={() => go(1)}
            disabled={disabled || page <= 1}
            aria-label="Halaman pertama"
          >
            <ChevronsLeftIcon aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => go(page - 1)}
            disabled={disabled || page <= 1}
            aria-label="Halaman sebelumnya"
          >
            <ChevronLeftIcon aria-hidden />
          </Button>
          <span className="min-w-20 px-1 text-center text-xs tabular-nums">
            Hal. {fmt(page)} / {fmt(pages)}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => go(page + 1)}
            disabled={disabled || page >= pages}
            aria-label="Halaman berikutnya"
          >
            <ChevronRightIcon aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden sm:inline-flex"
            onClick={() => go(pages)}
            disabled={disabled || page >= pages}
            aria-label="Halaman terakhir"
          >
            <ChevronsRightIcon aria-hidden />
          </Button>
        </div>
      )}
    </nav>
  );
}
