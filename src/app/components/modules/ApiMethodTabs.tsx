"use client";

import {
  FilePenLineIcon,
  PencilLineIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react";
import type { HttpMethod } from "@/app/lib/types/api";
import { METHOD_CONFIG } from "@/app/lib/constants/modules";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

interface ApiMethodTabsProps {
  methods: HttpMethod[];
  activeMethod: HttpMethod;
  onChange: (method: HttpMethod) => void;
  className?: string;
}

const METHOD_ICON: Record<HttpMethod, LucideIcon> = {
  GET: SearchIcon,
  POST: PlusIcon,
  PUT: FilePenLineIcon,
  PATCH: PencilLineIcon,
  DELETE: Trash2Icon,
};

/**
 * Pemilih metode HTTP: grup toggle kecil (ikon + metode + label ringkas di
 * layar lebar). Warna netral — pilihan ditandai latar aksen + teks tebal,
 * bukan warna saja.
 */
export default function ApiMethodTabs({
  methods,
  activeMethod,
  onChange,
  className,
}: ApiMethodTabsProps) {
  return (
    <div className={cn("-mx-1 overflow-x-auto px-1 pb-0.5", className)}>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        spacing={0}
        value={activeMethod}
        onValueChange={(v) => v && onChange(v as HttpMethod)}
        aria-label="Metode HTTP"
        className="w-max"
      >
        {methods.map((method) => {
          const Icon = METHOD_ICON[method];
          return (
            <ToggleGroupItem
              key={method}
              value={method}
              aria-label={`${method} — ${METHOD_CONFIG[method].label}`}
              className="gap-1.5 px-2.5 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground forced-colors:data-[state=on]:underline"
            >
              <Icon aria-hidden data-icon="inline-start" />
              <span className="font-mono text-[11px] font-semibold tracking-wide">{method}</span>
              <span className="hidden text-xs font-normal text-muted-foreground group-data-[state=on]/toggle:text-current md:inline">
                {METHOD_CONFIG[method].label}
              </span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </div>
  );
}
