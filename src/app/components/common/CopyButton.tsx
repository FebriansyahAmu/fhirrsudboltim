"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type CopyState = "idle" | "copied" | "error";

const TEXT: Record<CopyState, string> = {
  idle: "Salin",
  copied: "Tersalin",
  error: "Gagal menyalin",
};

interface CopyButtonProps {
  value: string;
  /** Nama aksesibel & isi tooltip saat diam, mis. "Salin payload". */
  label?: string;
  size?: "icon-xs" | "icon-sm" | "icon";
  /**
   * Teks tampak di samping ikon (tombol outline kecil), mis. "Salin JSON".
   * Tanpa ini tombol hanya ikon dengan tooltip.
   */
  text?: string;
  className?: string;
}

/**
 * Tombol ikon salin ke clipboard. Umpan balik di tempat (ikon + tooltip +
 * live region), bukan toast — aman dipakai di dalam dialog.
 */
export function CopyButton({
  value,
  label = TEXT.idle,
  size = "icon-sm",
  text: visibleText,
  className,
}: CopyButtonProps) {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("error");
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 2000);
  }

  const text = state === "idle" ? label : TEXT[state];
  const Icon =
    state === "copied" ? CheckIcon : state === "error" ? TriangleAlertIcon : CopyIcon;

  const live = (
    <span className="sr-only" aria-live="polite">
      {state === "copied" ? "Tersalin ke clipboard" : state === "error" ? TEXT.error : ""}
    </span>
  );

  if (visibleText) {
    return (
      <>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={copy}
          className={cn(
            state === "copied" && "text-success",
            state === "error" && "text-destructive",
            className,
          )}
        >
          <Icon aria-hidden data-icon="inline-start" />
          {state === "idle" ? visibleText : TEXT[state]}
        </Button>
        {live}
      </>
    );
  }

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size={size}
            onClick={copy}
            aria-label={text}
            className={cn(
              state === "copied" && "text-success",
              state === "error" && "text-destructive",
              className,
            )}
          >
            <Icon aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{text}</TooltipContent>
      </Tooltip>
      {live}
    </>
  );
}
