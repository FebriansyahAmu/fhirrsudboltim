"use client";

import { useCallback, useRef, useState } from "react";
import { payloadUrl, type PayloadResponse } from "@/app/lib/ihs/sync-client";

export interface PayloadState {
  key: string | null;
  data: PayloadResponse | null;
  loading: boolean;
  error: string | null;
  open: (key: string) => void;
  close: () => void;
}

/**
 * Pratinjau payload FHIR satu baris (GET, read-only dari SIMGOS). Permintaan
 * lama dibatalkan saat membuka baris lain → isi dialog selalu sesuai kunci.
 * `params` = kueri rakitan payload (mis. performer default), sama dengan kirim.
 */
export function usePayload(module: string, params = ""): PayloadState {
  const [key, setKey] = useState<string | null>(null);
  const [data, setData] = useState<PayloadResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ctrlRef = useRef<AbortController | null>(null);

  const open = useCallback(
    (k: string) => {
      ctrlRef.current?.abort();
      const ctrl = new AbortController();
      ctrlRef.current = ctrl;
      setKey(k);
      setData(null);
      setError(null);
      setLoading(true);
      void (async () => {
        try {
          const res = await fetch(payloadUrl(module, k, params), {
            credentials: "same-origin",
            signal: ctrl.signal,
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json?.error ?? "Gagal memuat payload");
          setData(json as PayloadResponse);
        } catch (e) {
          if ((e as Error).name === "AbortError") return;
          setError(e instanceof Error ? e.message : "Gagal memuat payload");
        } finally {
          if (ctrlRef.current === ctrl) setLoading(false);
        }
      })();
    },
    [module, params],
  );

  const close = useCallback(() => {
    ctrlRef.current?.abort();
    ctrlRef.current = null;
    setKey(null);
    setLoading(false);
  }, []);

  return { key, data, loading, error, open, close };
}
