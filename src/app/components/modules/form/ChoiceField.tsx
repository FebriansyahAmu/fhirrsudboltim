"use client";

import { useImperativeHandle, useRef, type Ref } from "react";
import type { LucideIcon } from "lucide-react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";
import { labelIdOf, type FieldControlProps } from "./FormField";

export interface ChoiceOption<V extends string = string> {
  value: V;
  label: string;
  icon?: LucideIcon;
}

/** Cukup `focus()` — dipakai react-hook-form untuk memfokuskan field pertama yang galat. */
export interface ChoiceFieldHandle {
  focus: () => void;
}

interface ChoiceFieldProps<V extends string> extends Partial<FieldControlProps> {
  options: readonly ChoiceOption<V>[];
  value: V | "" | undefined;
  onChange: (value: V) => void;
  onBlur?: () => void;
  /**
   * segmented — satu jalur selebar kolom (2–4 pilihan pendek).
   * pills — chip terpisah yang membungkus (5+ pilihan atau label panjang).
   */
  variant?: "segmented" | "pills";
  disabled?: boolean;
  className?: string;
  ref?: Ref<ChoiceFieldHandle>;
}

// @container/choice: di jalur sempit ikon disembunyikan agar label tidak terpotong.
const SEGMENTED_ROOT =
  "@container/choice flex h-8 w-full items-stretch gap-0.5 rounded-lg bg-muted p-0.5 dark:bg-input/30 aria-invalid:ring-2 aria-invalid:ring-destructive/20 aria-invalid:inset-ring aria-invalid:inset-ring-destructive dark:aria-invalid:ring-destructive/40";

const SEGMENTED_ITEM =
  "inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-[0.8rem] font-medium whitespace-nowrap text-muted-foreground transition-colors outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/80 disabled:pointer-events-none disabled:opacity-50 data-[state=checked]:bg-card data-[state=checked]:text-foreground data-[state=checked]:shadow-sm data-[state=checked]:[&_svg:not([class*='text-'])]:text-primary dark:data-[state=checked]:bg-input/40 forced-colors:data-[state=checked]:underline motion-reduce:transition-none [&_svg]:size-3.5 [&_svg]:shrink-0 @max-sm/choice:px-1.5 @max-sm/choice:[&_svg]:hidden";

const PILLS_ROOT = "group/choice flex flex-wrap gap-1.5";

const PILLS_ITEM =
  "inline-flex h-7 items-center gap-1.5 rounded-lg bg-muted px-2.5 text-[0.8rem] font-medium whitespace-nowrap text-muted-foreground transition-colors outline-hidden hover:bg-[color-mix(in_oklch,var(--muted),var(--foreground)_5%)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/80 disabled:pointer-events-none disabled:opacity-50 group-aria-invalid/choice:inset-ring group-aria-invalid/choice:inset-ring-destructive/60 data-[state=checked]:bg-accent data-[state=checked]:text-accent-foreground data-[state=checked]:inset-ring data-[state=checked]:inset-ring-primary/35 dark:bg-input/30 dark:data-[state=checked]:bg-accent forced-colors:data-[state=checked]:underline motion-reduce:transition-none [&_svg]:size-3.5 [&_svg]:shrink-0";

/**
 * Pilihan tunggal yang selalu tampak (pengganti dropdown): grup radio dengan
 * navigasi panah. Label diambil dari FormField lewat aria-labelledby.
 */
export function ChoiceField<V extends string>({
  options,
  value,
  onChange,
  onBlur,
  variant = "segmented",
  disabled,
  className,
  ref,
  id,
  ...aria
}: ChoiceFieldProps<V>) {
  const rootRef = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => ({
    focus: () => {
      const root = rootRef.current;
      const target =
        root?.querySelector<HTMLButtonElement>('[role="radio"][data-state="checked"]') ??
        root?.querySelector<HTMLButtonElement>('[role="radio"]:not([disabled])');
      target?.focus();
    },
  }));

  return (
    <RadioGroupPrimitive.Root
      ref={rootRef}
      id={id}
      aria-labelledby={id ? labelIdOf(id) : undefined}
      {...aria}
      value={value ?? ""}
      onValueChange={(v) => onChange(v as V)}
      onBlur={(e) => {
        // Hanya saat fokus benar-benar keluar dari grup.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onBlur?.();
      }}
      orientation="horizontal"
      loop
      disabled={disabled}
      className={cn(variant === "segmented" ? SEGMENTED_ROOT : PILLS_ROOT, className)}
    >
      {options.map((o) => {
        const Icon = o.icon;
        return (
          <RadioGroupPrimitive.Item
            key={o.value}
            value={o.value}
            className={variant === "segmented" ? SEGMENTED_ITEM : PILLS_ITEM}
          >
            {Icon && <Icon aria-hidden />}
            <span className="truncate">{o.label}</span>
          </RadioGroupPrimitive.Item>
        );
      })}
    </RadioGroupPrimitive.Root>
  );
}
