"use client";

import { createContext, useContext, useTransition, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface TransitionCtx {
  pending: boolean;
  navigate: (action: () => void) => void;
}

const Ctx = createContext<TransitionCtx | null>(null);

/**
 * Satu transisi untuk seluruh dashboard: ganti periode & muat ulang berjalan di
 * dalamnya, sehingga konten lama tetap tampil (diredupkan) sampai data baru siap.
 * Tidak ada skeleton atau lompatan layout saat berpindah periode.
 */
export function DashboardTransition({ children }: { children: ReactNode }) {
  const [pending, startTransition] = useTransition();
  return (
    <Ctx.Provider value={{ pending, navigate: startTransition }}>{children}</Ctx.Provider>
  );
}

export function useDashboardTransition(): TransitionCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useDashboardTransition harus di dalam <DashboardTransition>");
  return ctx;
}

/** Area yang diredupkan selama transisi berjalan. */
export function PendingRegion({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { pending } = useDashboardTransition();
  return (
    <div
      aria-busy={pending || undefined}
      data-pending={pending || undefined}
      className={cn(
        "transition-opacity duration-200 data-pending:pointer-events-none data-pending:opacity-60 motion-reduce:transition-none",
        className,
      )}
    >
      {children}
    </div>
  );
}
