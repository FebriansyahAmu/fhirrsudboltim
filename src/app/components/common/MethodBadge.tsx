import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface MethodBadgeProps
  extends Omit<ComponentProps<typeof Badge>, "variant" | "children" | "asChild"> {
  method: string;
}

/**
 * Metode HTTP (GET, POST, ...) sebagai badge mono netral. Warna sengaja tidak
 * dipakai: hijau/merah disimpan untuk status kirim di kolom sebelahnya.
 */
export function MethodBadge({ method, className, ...props }: MethodBadgeProps) {
  return (
    <Badge
      variant="outline"
      data-method={method}
      className={cn(
        "rounded-md bg-muted/60 px-1.5 font-mono text-[11px] text-foreground/80",
        className,
      )}
      {...props}
    >
      {method}
    </Badge>
  );
}
