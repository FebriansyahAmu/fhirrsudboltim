"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  SYNC_BATCH,
  isQueueEligible,
  listUrl,
  resolveRow,
  retryAfterSecs,
  sendRow,
  unsentForFilter,
  type ResolveTarget,
  type SyncListResponse,
  type SyncRow,
} from "@/app/lib/ihs/sync-client";
import type { SyncList } from "./use-sync-list";

/** Status satu baris selama proses kirim. */
export type RowRunState = "pending" | "sending" | "ok" | "fail";

export type RunMode = "queue" | "auto";

export interface RunWait {
  secs: number;
  total: number;
  reason: "batch" | "limit";
}

export type RunSummary =
  | { kind: "queue"; ok: number; fail: number; total: number }
  | { kind: "auto"; ok: number; fail: number; skipped: number; stopped: boolean };

export interface SyncRunner {
  mode: RunMode | null;
  rowStates: Record<string, RowRunState>;
  /** Terkirim / gagal / total diproses pada run berjalan. */
  stats: { ok: number; fail: number; processed: number };
  /** Kirim Antrian: jumlah baris yang diantrekan. */
  queueTotal: number;
  wait: RunWait | null;
  stopping: boolean;
  summary: RunSummary | null;
  runQueue: () => Promise<void>;
  runAuto: () => Promise<void>;
  stop: () => void;
  dismissSummary: () => void;
  /** Ringkasan antrian hanya berlaku untuk halaman/filter saat itu. */
  clearQueueSummary: () => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Mode cari: sasaran GET + pola kunci yang bisa dicari. */
export interface RunnerResolve extends ResolveTarget {
  keyPattern: RegExp;
}

/**
 * Pengiriman berurutan ke Satu Sehat:
 * - Kirim Antrian: baris eligible di halaman ini, jeda 250 ms antarbaris.
 * - Auto Kirim: lintas halaman (selalu `noted=exclude`), jeda SYNC_BATCH tiap
 *   100 entri, menunggu otomatis saat 429 (Retry-After), bisa dihentikan.
 * Logika identik dengan ModuleSyncPanel; baris gagal mendapat catatan kuning
 * otomatis di server sehingga tidak dikirim ulang di run berikutnya.
 */
export function useSyncRunner(
  module: string,
  list: SyncList,
  payloadParams = "",
  resolve: RunnerResolve | null = null,
): SyncRunner {
  const [mode, setMode] = useState<RunMode | null>(null);
  const [rowStates, setRowStates] = useState<Record<string, RowRunState>>({});
  const [stats, setStats] = useState({ ok: 0, fail: 0, processed: 0 });
  const [queueTotal, setQueueTotal] = useState(0);
  const [wait, setWait] = useState<RunWait | null>(null);
  const [stopping, setStopping] = useState(false);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const stopRef = useRef(false);
  const modeRef = useRef<RunMode | null>(null);
  // Dibaca saat run dimulai (sakelar dikunci selama berjalan).
  const paramsRef = useRef(payloadParams);
  useEffect(() => {
    paramsRef.current = payloadParams;
  }, [payloadParams]);
  // Mode cari tetap per modul; ref agar callback tidak bergantung identitas objek.
  const resolveRef = useRef(resolve);
  useEffect(() => {
    resolveRef.current = resolve;
  }, [resolve]);

  /** Mode cari: hanya kunci yang lolos pola (mis. NIK 16 digit) yang dicari. */
  const searchable = (r: SyncRow) => !resolveRef.current || resolveRef.current.keyPattern.test(r.key);
  /** Satu baris: cari (GET) di mode cari, selain itu rakit payload + POST. */
  const runRow = (key: string, opts: { shouldStop: () => boolean; backoff?: (res: Response) => Promise<boolean>; payloadParams: string }) => {
    const rv = resolveRef.current;
    return rv ? resolveRow(module, key, rv, opts) : sendRow(module, key, opts);
  };

  // Hentikan loop bila komponen dilepas (mis. pindah jenis CarePlan).
  useEffect(
    () => () => {
      stopRef.current = true;
    },
    [],
  );

  const begin = (m: RunMode) => {
    stopRef.current = false;
    modeRef.current = m;
    setMode(m);
    setStopping(false);
    setSummary(null);
    setStats({ ok: 0, fail: 0, processed: 0 });
  };

  const end = () => {
    modeRef.current = null;
    setMode(null);
    setStopping(false);
    setWait(null);
  };

  const stop = useCallback(() => {
    stopRef.current = true;
    setStopping(true);
  }, []);

  const runQueue = useCallback(async () => {
    const { data, notes } = list;
    if (!data || modeRef.current) return;
    const eligible = data.rows.filter((r) => isQueueEligible(r, notes) && searchable(r));
    if (eligible.length === 0) return;

    begin("queue");
    setQueueTotal(eligible.length);
    setRowStates(Object.fromEntries(eligible.map((r) => [r.key, "pending" as RowRunState])));

    const payloadParams = paramsRef.current;
    let ok = 0;
    let fail = 0;
    for (const r of eligible) {
      if (stopRef.current) break;
      setRowStates((s) => ({ ...s, [r.key]: "sending" }));
      const outcome = await runRow(r.key, { shouldStop: () => stopRef.current, payloadParams });
      if (outcome === "stopped") break;
      if (outcome === "ok") ok++;
      else fail++;
      setRowStates((s) => ({ ...s, [r.key]: outcome }));
      setStats({ ok, fail, processed: ok + fail });
      // Jeda kecil — ramah rate-limit & agar progres terlihat.
      await sleep(250);
    }

    setSummary({ kind: "queue", ok, fail, total: eligible.length });
    end();
    // Muat ulang status otoritatif (terkirim → Terkirim, gagal → catatan kuning).
    await list.reload();
    setRowStates({});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `list` berganti tiap render; yang dibaca hanya data terkini.
  }, [module, list.data, list.notes, list.reload]);

  const runAuto = useCallback(async () => {
    if (modeRef.current) return;
    begin("auto");

    // Snapshot filter aktif (kontrol dinonaktifkan selama berjalan).
    const q = list.query;
    const payloadParams = paramsRef.current;

    // Hitung mundur jeda (detik), tampil di UI. false bila dihentikan.
    const countdown = async (secs: number, reason: RunWait["reason"]) => {
      for (let s = secs; s > 0; s--) {
        if (stopRef.current) {
          setWait(null);
          return false;
        }
        setWait({ secs: s, total: secs, reason });
        await sleep(1000);
      }
      setWait(null);
      return true;
    };
    const backoff = (res: Response) => countdown(retryAfterSecs(res), "limit");

    let ok = 0;
    let fail = 0;
    let processed = 0; // total entri terkirim (ok+gagal) untuk jeda per batch
    let p = 1;
    let guard = 0;
    // Baris bercatatan yang dilewati — dari respons pertama (server
    // menyembunyikannya lewat noted=exclude, jadi tak pernah masuk antrian).
    let skipped: number | null = null;
    const MAX_LOOPS = 10000; // pengaman anti-loop tak berujung
    // Gagal SEBELUM POST (mis. payload error) tidak bercatatan → dilewati
    // lewat set ini agar tidak dikirim berulang dalam run yang sama.
    const failedKeys = new Set<string>();

    try {
      while (!stopRef.current && guard++ < MAX_LOOPS) {
        // SELALU noted=exclude: baris bercatatan tak pernah di-POST otomatis.
        // Filter catatan sengaja tidak dipakai (tombol nonaktif saat aktif).
        let resp: SyncListResponse;
        try {
          const res = await fetch(listUrl(module, { ...q, page: p, note: "", hideNoted: true }), {
            credentials: "same-origin",
          });
          if (res.status === 429) {
            if (!(await backoff(res))) break;
            continue;
          }
          const json = await res.json();
          if (!res.ok) break;
          resp = json as SyncListResponse;
        } catch {
          break;
        }

        if (skipped === null) skipped = unsentForFilter(resp.notedHidden, q.filter);
        list.apply(resp);
        const eligible = resp.rows.filter((r) => !r.sent && !r.waitingRef && !failedKeys.has(r.key) && searchable(r));

        if (eligible.length > 0) {
          setRowStates(Object.fromEntries(eligible.map((r) => [r.key, "pending" as RowRunState])));
          for (const r of eligible) {
            if (stopRef.current) break;
            setRowStates((s) => ({ ...s, [r.key]: "sending" }));
            const outcome = await runRow(r.key, {
              shouldStop: () => stopRef.current,
              backoff,
              payloadParams,
            });
            if (outcome === "stopped") break;
            if (outcome === "ok") {
              ok++;
            } else {
              fail++;
              failedKeys.add(r.key); // gagal → lewati di iterasi berikutnya
            }
            setRowStates((s) => ({ ...s, [r.key]: outcome }));
            processed++;
            setStats({ ok, fail, processed });
            // Jeda tiap SYNC_BATCH.size entri terkirim (ramah beban server).
            if (processed % SYNC_BATCH.size === 0) {
              if (!(await countdown(SYNC_BATCH.pauseSecs, "batch"))) break;
            } else {
              await sleep(120); // pacing kecil
            }
          }
          // Muat ulang halaman yang sama: baris terkirim rontok (filter belum)
          // atau jadi ineligible (semua) → iterasi berikut menilai ulang.
          continue;
        }
        // Tak ada yang eligible di halaman ini → maju halaman, atau selesai.
        if (p < resp.totalPages) {
          p++;
          continue;
        }
        break;
      }
    } finally {
      const stopped = stopRef.current;
      end();
      setRowStates({});
      setSummary({ kind: "auto", ok, fail, skipped: skipped ?? 0, stopped });
      // Kembalikan tampilan normal + hitungan otoritatif (halaman 1).
      await list.update({ page: 1 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lihat runQueue.
  }, [module, list.query, list.apply, list.update]);

  const dismissSummary = useCallback(() => setSummary(null), []);
  const clearQueueSummary = useCallback(
    () => setSummary((s) => (s?.kind === "queue" ? null : s)),
    [],
  );

  return {
    mode,
    rowStates,
    stats,
    queueTotal,
    wait,
    stopping,
    summary,
    runQueue,
    runAuto,
    stop,
    dismissSummary,
    clearQueueSummary,
  };
}
