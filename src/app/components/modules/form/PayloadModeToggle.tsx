"use client";

import { BracesIcon, LayoutListIcon } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export type PayloadMode = "form" | "raw";

/** Beralih antara isian form dan JSON mentah. */
export function PayloadModeToggle({
  value,
  onChange,
}: {
  value: PayloadMode;
  onChange: (mode: PayloadMode) => void;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={0}
      value={value}
      onValueChange={(v) => v && onChange(v as PayloadMode)}
      aria-label="Cara mengisi payload"
    >
      <ToggleGroupItem
        value="form"
        className="gap-1.5 px-2.5 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground forced-colors:data-[state=on]:underline"
      >
        <LayoutListIcon aria-hidden data-icon="inline-start" />
        Form
      </ToggleGroupItem>
      <ToggleGroupItem
        value="raw"
        className="gap-1.5 px-2.5 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground forced-colors:data-[state=on]:underline"
      >
        <BracesIcon aria-hidden data-icon="inline-start" />
        JSON mentah
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
