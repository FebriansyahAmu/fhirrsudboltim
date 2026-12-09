"use client";

import { useId, type ReactNode } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** Id label sebuah field — untuk kontrol non-input (grup radio, pemicu popover) via aria-labelledby. */
export const labelIdOf = (controlId: string) => `${controlId}-label`;

export interface FieldControlProps {
  id: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
  "aria-required"?: true;
}

interface FormFieldProps {
  label: string;
  required?: boolean;
  hint?: ReactNode;
  error?: string;
  className?: string;
  /** Label hanya untuk pembaca layar — untuk baris daftar yang sudah bernomor tampak. */
  srOnlyLabel?: boolean;
  /** Render kontrol dengan id + atribut ARIA yang sudah ditautkan ke label/hint/error. */
  children: (control: FieldControlProps) => ReactNode;
}

/**
 * Satu field: label tampak, penanda wajib (visual + terprogram), petunjuk,
 * dan pesan galat yang ditautkan lewat aria-describedby.
 */
export function FormField({ label, required, hint, error, className, srOnlyLabel, children }: FormFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");

  return (
    <Field data-invalid={error ? true : undefined} className={cn("gap-1.5", className)}>
      <FieldLabel id={labelIdOf(id)} htmlFor={id} className={cn("gap-1 text-xs", srOnlyLabel && "sr-only")}>
        {label}
        {required && (
          <>
            <span aria-hidden className="text-destructive">
              *
            </span>
            <span className="sr-only">(wajib)</span>
          </>
        )}
      </FieldLabel>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy || undefined,
        "aria-required": required ? true : undefined,
      })}
      {hint && !error && (
        <FieldDescription id={hintId} className="text-xs">
          {hint}
        </FieldDescription>
      )}
      {hint && error && (
        <span id={hintId} className="sr-only">
          {hint}
        </span>
      )}
      {error && (
        <FieldError id={errorId} className="text-xs">
          {error}
        </FieldError>
      )}
    </Field>
  );
}
