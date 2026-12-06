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
      variant="segmented"
      size="sm"
      value={value}
      onValueChange={(v) => v && onChange(v as PayloadMode)}
      aria-label="Cara mengisi payload"
    >
      <ToggleGroupItem
        value="form"
        className="gap-1.5 px-2.5"
      >
        <LayoutListIcon aria-hidden data-icon="inline-start" />
        Form
      </ToggleGroupItem>
      <ToggleGroupItem
        value="raw"
        className="gap-1.5 px-2.5"
      >
        <BracesIcon aria-hidden data-icon="inline-start" />
        JSON mentah
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
