"use client";

import { useId, type ReactNode } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { CakeIcon } from "lucide-react";
import { ageOf, plainDateOf } from "@/app/lib/schemas/patient.schema";
import { formatAge, formatPlainDate } from "@/app/components/modules/patient/patient-options";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Part = "day" | "month" | "year";

interface BirthDateFieldProps {
  legend: string;
  required?: boolean;
  hint?: ReactNode;
  register: Record<Part, UseFormRegisterReturn>;
  /** Nilai terkini (untuk pratinjau tanggal & umur). */
  values: Partial<Record<Part, string>>;
  /** Galat per bagian — yang pertama ditampilkan di bawah grup. */
  errors: Partial<Record<Part, string | undefined>>;
  className?: string;
}

const PARTS: { part: Part; label: string; placeholder: string; maxLength: number; width: string }[] = [
  { part: "day", label: "Tanggal", placeholder: "DD", maxLength: 2, width: "w-13" },
  { part: "month", label: "Bulan", placeholder: "MM", maxLength: 2, width: "w-13" },
  { part: "year", label: "Tahun", placeholder: "YYYY", maxLength: 4, width: "w-18" },
];

/**
 * Tanggal lahir: tiga isian angka (tanggal · bulan · tahun) dalam satu
 * fieldset — tanpa pemilih tanggal bawaan peramban (kalender tidak praktis
 * untuk mundur puluhan tahun). Tidak lompat fokus otomatis; Tab berpindah
 * seperti biasa. Pratinjau "12 Maret 1985 · 41 tahun" dihitung dari angka
 * kalender langsung (tanpa `Date` → tidak bergeser zona waktu).
 */
export function BirthDateField({ legend, required, hint, register, values, errors, className }: BirthDateFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const previewId = `${id}-preview`;
  const error = errors.day ?? errors.month ?? errors.year;
  const date = plainDateOf(values.day, values.month, values.year);
  const describedBy = [previewId, hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");

  return (
    <fieldset data-invalid={error ? true : undefined} className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <legend className="mb-1.5 flex gap-1 text-xs leading-snug font-medium">
        <span className={cn(error && "text-destructive")}>{legend}</span>
        {required && (
          <>
            <span aria-hidden className="text-destructive">
              *
            </span>
            <span className="sr-only">(wajib)</span>
          </>
        )}
      </legend>
      <div className="flex flex-wrap items-end gap-x-2 gap-y-1.5">
        {PARTS.map(({ part, label, placeholder, maxLength, width }) => (
          <div key={part} className="flex flex-col gap-1">
            <label htmlFor={`${id}-${part}`} className="text-[11px] text-muted-foreground">
              {label}
            </label>
            <Input
              id={`${id}-${part}`}
              type="text"
              inputMode="numeric"
              enterKeyHint="next"
              autoComplete="off"
              spellCheck={false}
              maxLength={maxLength}
              placeholder={placeholder}
              aria-invalid={errors[part] ? true : undefined}
              aria-required={required ? true : undefined}
              aria-describedby={describedBy || undefined}
              className={cn(width, "text-center font-mono tabular-nums")}
              {...register[part]}
            />
          </div>
        ))}
        <p
          id={previewId}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 text-xs tabular-nums",
            date ? "text-foreground" : "text-muted-foreground",
          )}
        >
          <CakeIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          {date ? (
            <>
              {formatPlainDate(date)}
              <span className="text-muted-foreground">· {formatAge(ageOf(date))}</span>
            </>
          ) : (
            "Belum lengkap"
          )}
        </p>
      </div>
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {hint && error && (
        <span id={hintId} className="sr-only">
          {hint}
        </span>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
