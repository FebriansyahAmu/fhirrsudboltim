"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  listUrl,
  type ListQuery,
  type RowNote,
  type SyncListResponse,
} from "@/app/lib/ihs/sync-client";

const INITIAL_QUERY: ListQuery = {
  filter: "semua",
  page: 1,
  note: "",
  from: null,
  to: null,
  hideNoted: false,
  key: "",
  jenis: "",
};

export interface SyncList {
  query: ListQuery;
  data: SyncListResponse | null;
  notes: Record<string, RowNote>;
  loading: boolean;
  error: string | null;
  /** Ubah kueri lalu muat ulang; resolve setelah data baru tiba. */
  update: (patch: Partial<ListQuery>) => Promise<void>;
  /** Muat ulang kueri saat ini. */
  reload: () => Promise<void>;
  /** Pakai respons yang diambil di luar hook (loop Auto Kirim). */
  apply: (resp: SyncListResponse) => void;
  setNotes: Dispatch<SetStateAction<Record<string, RowNote>>>;
}

/**
 * Daftar baris SIMGOS satu modul (read-only): filter, halaman, catatan,
 * rentang tanggal. Setiap perubahan kueri langsung memuat ulang dan
 * membatalkan permintaan sebelumnya (tidak ada balapan hasil lama).
 */
export function useSyncList(module: string): SyncList {
  const [query, setQuery] = useState<ListQuery>(INITIAL_QUERY);
  const [data, setData] = useState<SyncListResponse | null>(null);
  const [notes, setNotes] = useState<Record<string, RowNote>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const queryRef = useRef(query);
  const ctrlRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (q: ListQuery) => {
      ctrlRef.current?.abort();
      const ctrl = new AbortController();
      ctrlRef.current = ctrl;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(listUrl(module, q), {
          credentials: "same-origin",
          signal: ctrl.signal,
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error ?? "Gagal memuat data");
        setData(json as SyncListResponse);
        setNotes((json as SyncListResponse).notes ?? {});
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Gagal memuat data");
      } finally {
        if (ctrlRef.current === ctrl) setLoading(false);
      }
    },
    [module],
  );

  useEffect(() => {
    void load(queryRef.current);
    return () => ctrlRef.current?.abort();
  }, [load]);

  const update = useCallback(
    (patch: Partial<ListQuery>) => {
      const next = { ...queryRef.current, ...patch };
      queryRef.current = next;
      setQuery(next);
      return load(next);
    },
    [load],
  );

  const reload = useCallback(() => load(queryRef.current), [load]);

  const apply = useCallback((resp: SyncListResponse) => {
    setData(resp);
    setNotes(resp.notes ?? {});
  }, []);

  return { query, data, notes, loading, error, update, reload, apply, setNotes };
}
