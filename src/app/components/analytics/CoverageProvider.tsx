"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CoverageSummary } from "@/app/components/dashboard/types";

type CoverageState =
  | { status: "loading"; data: CoverageSummary | null }
  | { status: "error"; message: string; data: CoverageSummary | null }
  | { status: "ready"; data: CoverageSummary };

interface CoverageCtx {
  state: CoverageState;
  /** Cakupan per resourceType (kosong selama memuat pertama kali). */
  byResource: Map<string, CoverageSummary["items"][number]>;
  /** `force` melewati cache server 5 menit (tombol "Hitung ulang"). */
  reload: (force?: boolean) => void;
}

const Ctx = createContext<CoverageCtx | null>(null);

/**
 * Cakupan SIMGOS dimuat sekali setelah halaman tampil, lalu dibagi ke tabel
 * per resource dan kartu cakupan. Server memakai COUNT read-only + cache 5 menit,
 * jadi SIMGOS jarang tersentuh. `initialData` hanya untuk pratinjau.
 */
export function CoverageProvider({
  initialData,
  children,
}: {
  initialData?: CoverageSummary;
  children: ReactNode;
}) {
  const [state, setState] = useState<CoverageState>(
    initialData ? { status: "ready", data: initialData } : { status: "loading", data: null },
  );
  const [request, setRequest] = useState<{ force: boolean; n: number } | null>(
    initialData ? null : { force: false, n: 0 },
  );

  useEffect(() => {
    if (!request) return;
    const ctrl = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/analytics/coverage${request.force ? "?force=1" : ""}`, {
          signal: ctrl.signal,
          cache: "no-store",
        });
        const body = (await res.json().catch(() => null)) as (CoverageSummary & { error?: string }) | null;
        if (!res.ok || !body || body.error) throw new Error(body?.error ?? `HTTP ${res.status}`);
        setState({ status: "ready", data: body });
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setState((s) => ({
          status: "error",
          message: e instanceof Error ? e.message : "Gagal memuat",
          data: s.data,
        }));
      }
    })();
    return () => ctrl.abort();
  }, [request]);

  const reload = useCallback((force = false) => {
    // Data lama tetap tampil selama menghitung ulang.
    setState((s) => ({ status: "loading", data: s.data }));
    setRequest((r) => ({ force, n: (r?.n ?? 0) + 1 }));
  }, []);

  const byResource = useMemo(
    () => new Map((state.data?.items ?? []).map((i) => [i.resourceType, i])),
    [state.data],
  );

  return <Ctx.Provider value={{ state, byResource, reload }}>{children}</Ctx.Provider>;
}

export function useCoverage(): CoverageCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCoverage harus di dalam <CoverageProvider>");
  return ctx;
}
