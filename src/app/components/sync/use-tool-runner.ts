"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ToolOutcome } from "./ToolCard";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface ToolWait {
  secs: number;
  reason: "batch" | "limit";
}

/**
 * Keadaan bersama alat perbaikan data: satu alat berjalan pada satu waktu,
 * bisa dihentikan, hitung mundur (jeda batch / batas laju), dan hasil terakhir
 * per alat. Panel dikunci (`setBusy`) selama alat berjalan.
 */
export function useToolRunner<T extends string>(setBusy: (busy: boolean) => void) {
  const [running, setRunning] = useState<T | null>(null);
  const [stopping, setStopping] = useState(false);
  const [wait, setWait] = useState<ToolWait | null>(null);
  const [outcome, setOutcome] = useState<Partial<Record<T, ToolOutcome>>>({});
  const stopRef = useRef(false);

  useEffect(() => setBusy(running !== null), [running, setBusy]);
  // Hentikan loop bila panel dilepas (mis. pindah halaman).
  useEffect(
    () => () => {
      stopRef.current = true;
    },
    [],
  );

  const begin = useCallback((tool: T) => {
    stopRef.current = false;
    setStopping(false);
    setWait(null);
    setOutcome((o) => ({ ...o, [tool]: undefined }));
    setRunning(tool);
  }, []);

  const end = useCallback(() => {
    setRunning(null);
    setWait(null);
    setStopping(false);
  }, []);

  const stop = useCallback(() => {
    stopRef.current = true;
    setStopping(true);
  }, []);

  const report = useCallback((tool: T, o: ToolOutcome) => setOutcome((s) => ({ ...s, [tool]: o })), []);

  /** Hitung mundur (detik) yang bisa dihentikan; false bila dihentikan. */
  const countdown = useCallback(async (secs: number, reason: ToolWait["reason"]) => {
    for (let s = secs; s > 0; s--) {
      if (stopRef.current) {
        setWait(null);
        return false;
      }
      setWait({ secs: s, reason });
      await sleep(1000);
    }
    setWait(null);
    return true;
  }, []);

  const waitText = wait
    ? wait.reason === "batch"
      ? `Jeda batch · lanjut ${wait.secs} dtk`
      : `Menunggu batas laju · ${wait.secs} dtk`
    : null;

  return { running, stopping, outcome, stopRef, begin, end, stop, report, countdown, waitText, sleep };
}
