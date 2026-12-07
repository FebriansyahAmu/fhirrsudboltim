"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BedDoubleIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  CircleXIcon,
  ListPlusIcon,
  PlusIcon,
  RotateCcwIcon,
  SquareIcon,
} from "lucide-react";
import { toast } from "sonner";
import { PagerBar } from "@/app/components/common/PagerBar";
import { useReturnFocus } from "@/app/components/common/use-return-focus";
import { KeySearch } from "@/app/components/sync/KeySearch";
import { APP_TIME_ZONE } from "@/app/lib/datetime-wita";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { EncounterClassBadge } from "./EncounterChips";

const PAGE_SIZE = 10;
/** Jeda antar pembuatan saat "Buat semua" — ramah beban SIMGOS (sama dengan panel lama). */
const PACE_MS = 250;
const fmt = (n: number) => n.toLocaleString("id-ID");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface MissingRow {
  refId: string;
  classCode: string;
  patientName: string | null;
  tanggal: string | null;
  originRefId: string | null;
}

interface MissingList {
  rows: MissingRow[];
  total: number;
  page: number;
  totalPages: number;
  pageSize: number;
}

type RowResult = "ok" | "fail";

const timeFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: APP_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const fmtTime = (iso: string | null) => {
  if (!iso) return "—";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "—" : timeFmt.format(t);
};

/**
 * Rawat inap tanpa Encounter: pendaftaran (mis. pindahan IGD → ranap) yang
 * dilewati jembatan SIMGOS. "Buat Encounter" menyisipkan refId ke tabel
 * staging (tulisan tersanksi #2) → trigger SIMGOS merakit isinya. Endpoint
 * sama dengan panel lama; jumlah tetap terlihat walau bagian dilipat.
 */
export function MissingEncounterSection({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [key, setKey] = useState("");
  const [data, setData] = useState<MissingList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, RowResult>>({});
  const [creating, setCreating] = useState<string | null>(null);
  const [batch, setBatch] = useState<{ done: number; total: number } | null>(null);
  const [stopping, setStopping] = useState(false);
  const [summary, setSummary] = useState<{ ok: number; fail: number; stopped: boolean } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const stopRef = useRef(false);
  const ctrlRef = useRef<AbortController | null>(null);
  const batchBtnRef = useRef<HTMLButtonElement>(null);
  const startedRef = useRef(false);
  const returnFocus = useReturnFocus();

  const load = useCallback(async (p: number, k: string) => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams({ page: String(p) });
      if (k) sp.set("key", k);
      const res = await fetch(`/api/ihs/missing-encounter?${sp}`, {
        credentials: "same-origin",
        cache: "no-store",
        signal: ctrl.signal,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "Gagal memuat daftar");
      setData(json as MissingList);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(e instanceof Error ? e.message : "Gagal memuat daftar");
    } finally {
      if (ctrlRef.current === ctrl) setLoading(false);
    }
  }, []);

  // Dimuat sejak awal (walau dilipat) agar jumlahnya terlihat di judul.
  useEffect(() => {
    void load(page, key);
  }, [load, page, key]);
  useEffect(
    () => () => {
      stopRef.current = true;
      ctrlRef.current?.abort();
    },
    [],
  );

  const running = batch !== null;
  const rows = data?.rows ?? [];
  const pendingRows = rows.filter((r) => results[r.refId] !== "ok");
  const total = data?.total ?? null;

  /** Buat satu Encounter (INSERT refId). True bila berhasil; `quiet` = tanpa toast (mode batch). */
  const createOne = async (refId: string, quiet = false): Promise<boolean> => {
    setCreating(refId);
    try {
      const res = await fetch("/api/ihs/missing-encounter", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ refId }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json?.error ?? "Gagal membuat Encounter");
      setResults((s) => ({ ...s, [refId]: "ok" }));
      return true;
    } catch (e) {
      setResults((s) => ({ ...s, [refId]: "fail" }));
      if (!quiet) toast.error(`Encounter ${refId} gagal dibuat`, { description: e instanceof Error ? e.message : undefined });
      return false;
    } finally {
      setCreating(null);
    }
  };

  const createSingle = async (refId: string) => {
    if (running || creating) return;
    setSummary(null);
    if (await createOne(refId)) {
      toast.success(`Encounter ${refId} dibuat`, { description: "SIMGOS merakit isinya; baris muncul di panel di bawah." });
      onCreated();
    }
  };

  const runBatch = async () => {
    const targets = pendingRows.map((r) => r.refId);
    if (targets.length === 0) return;
    stopRef.current = false;
    setStopping(false);
    setSummary(null);
    setBatch({ done: 0, total: targets.length });
    let ok = 0;
    let fail = 0;
    for (let i = 0; i < targets.length; i++) {
      if (stopRef.current) break;
      if (await createOne(targets[i], true)) ok++;
      else fail++;
      setBatch({ done: i + 1, total: targets.length });
      await sleep(PACE_MS);
    }
    const stopped = stopRef.current && ok + fail < targets.length;
    setBatch(null);
    setStopping(false);
    setSummary({ ok, fail, stopped });
    // Yang berhasil kini punya Encounter → hilang dari daftar saat dimuat ulang.
    setResults({});
    await load(page, key);
    if (ok > 0) onCreated();
    batchBtnRef.current?.focus({ preventScroll: true });
  };

  const changePage = (p: number) => {
    setPage(p);
    setResults({});
    setSummary(null);
  };

  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="group/missing @container/sync rounded-xl bg-card ring-1 ring-foreground/10"
      aria-busy={running || undefined}
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-3 outline-hidden select-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/80 dark:hover:bg-input/20 [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open/missing:rotate-90 motion-reduce:transition-none"
        />
        <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
          <BedDoubleIcon className="size-3.5" />
        </span>
        <span className="text-sm font-medium">Rawat inap tanpa Encounter</span>
        {total === null ? (
          loading ? (
            <Skeleton className="h-4 w-8 rounded-full" />
          ) : null
        ) : (
          <Badge
            variant="secondary"
            className={cn("tabular-nums", total > 0 ? "bg-warning-muted text-warning" : "bg-success-muted text-success")}
          >
            {total > 0 ? fmt(total) : "Tidak ada"}
            <span className="sr-only"> pendaftaran tanpa Encounter</span>
          </Badge>
        )}
        {running && (
          <Badge variant="secondary" className="bg-running-muted text-running">
            Berjalan
          </Badge>
        )}
        <span className="basis-full pl-17 text-xs text-pretty text-muted-foreground @2xl/sync:ml-auto @2xl/sync:basis-auto @2xl/sync:pl-0">
          Pendaftaran rawat inap (mis. pindahan IGD) yang dilewati SIMGOS — buat Encounter-nya di sini.
        </span>
      </summary>

      <div className="space-y-3 border-t border-foreground/5 px-4 pt-3 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button
              ref={batchBtnRef}
              size="sm"
              variant={running ? "outline" : "default"}
              aria-disabled={(!running && (pendingRows.length === 0 || loading || creating !== null)) || stopping || undefined}
              onClick={() => {
                if (running) {
                  if (!stopping) {
                    stopRef.current = true;
                    setStopping(true);
                  }
                  return;
                }
                if (pendingRows.length === 0 || loading || creating) return;
                returnFocus.capture();
                setConfirmOpen(true);
              }}
              className={cn(
                running && "text-destructive",
                !running && (pendingRows.length === 0 || loading) && "cursor-not-allowed opacity-50",
              )}
            >
              {running ? (
                <SquareIcon aria-hidden data-icon="inline-start" className="fill-current" />
              ) : (
                <ListPlusIcon aria-hidden data-icon="inline-start" />
              )}
              {running ? (stopping ? "Menghentikan…" : "Hentikan") : "Buat semua di halaman ini"}
              {!running && <span className="tabular-nums opacity-70">{fmt(pendingRows.length)}</span>}
            </Button>
            <p role="status" className="text-xs text-muted-foreground tabular-nums empty:sr-only">
              {batch ? (
                <span className="inline-flex items-center gap-1.5 text-running">
                  <Spinner className="size-3" />
                  Membuat {fmt(batch.done)} dari {fmt(batch.total)}…
                </span>
              ) : summary ? (
                <span className={summary.fail > 0 ? "text-destructive" : summary.stopped ? "text-warning" : "text-success"}>
                  {summary.stopped ? "Dihentikan" : "Selesai"}: {fmt(summary.ok)} Encounter dibuat
                  {summary.fail > 0 ? `, ${fmt(summary.fail)} gagal` : ""}.
                </span>
              ) : (
                ""
              )}
            </p>
          </div>
          <search aria-label="Cari pendaftaran rawat inap" className="w-full @lg/sync:ml-auto @lg/sync:w-auto">
            <KeySearch
              label="No. Pendaftaran"
              value={key}
              disabled={running}
              onSearch={(k) => {
                setKey(k);
                changePage(1);
              }}
            />
          </search>
        </div>

        {error && !data ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
            <AlertAction>
              <Button variant="outline" size="sm" onClick={() => void load(page, key)}>
                <RotateCcwIcon aria-hidden data-icon="inline-start" />
                Coba lagi
              </Button>
            </AlertAction>
          </Alert>
        ) : !data ? (
          <div className="space-y-2" aria-busy="true" aria-label="Memuat daftar">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="flex items-center gap-2 rounded-lg bg-success-muted/60 px-3 py-2.5 text-xs text-success">
            <CircleCheckIcon aria-hidden className="size-3.5 shrink-0" />
            {key
              ? `Tidak ada pendaftaran berawalan “${key}” yang belum punya Encounter.`
              : "Semua pendaftaran rawat inap sudah punya Encounter."}
          </p>
        ) : (
          <ul
            aria-label="Pendaftaran rawat inap tanpa Encounter"
            className={cn(
              "divide-y divide-foreground/5 overflow-hidden rounded-lg bg-muted/40 transition-opacity motion-reduce:transition-none dark:bg-input/20",
              loading && "opacity-60",
            )}
          >
            {rows.map((r) => {
              const result = results[r.refId];
              const busyRow = creating === r.refId;
              return (
                <li
                  key={r.refId}
                  className={cn(
                    "flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 text-xs @3xl/sync:grid @3xl/sync:grid-cols-[7rem_7.5rem_minmax(0,1fr)_9.5rem_7.5rem_8.5rem]",
                    result === "ok" && "bg-success-muted/50",
                    result === "fail" && "bg-danger-muted/50",
                  )}
                >
                  <span className="font-mono font-medium">{r.refId}</span>
                  <EncounterClassBadge value={r.classCode} className="justify-self-start" />
                  <span className="min-w-0 basis-full truncate text-sm @3xl/sync:basis-auto" title={r.patientName ?? undefined}>
                    {r.patientName ?? <span className="text-muted-foreground">Pasien belum tercatat</span>}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    <span className="@3xl/sync:sr-only">Masuk </span>
                    {fmtTime(r.tanggal)}
                  </span>
                  <span className="text-muted-foreground">
                    {r.originRefId ? (
                      <Link
                        href={`/encounter/${encodeURIComponent(r.originRefId)}`}
                        className="rounded-sm font-mono text-primary underline-offset-2 outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring/80"
                        aria-label={`Rincian kunjungan asal ${r.originRefId}`}
                      >
                        <span className="font-sans text-muted-foreground">dari </span>
                        {r.originRefId}
                      </Link>
                    ) : (
                      "Langsung rawat inap"
                    )}
                  </span>
                  <span className="ml-auto justify-self-end">
                    {result === "ok" ? (
                      <Badge variant="secondary" className="bg-success-muted text-success">
                        <CircleCheckIcon aria-hidden data-icon="inline-start" />
                        Dibuat
                      </Badge>
                    ) : (
                      <Button
                        size="xs"
                        variant={result === "fail" ? "outline" : "secondary"}
                        aria-disabled={running || (creating !== null && !busyRow) || undefined}
                        aria-label={`${result === "fail" ? "Coba lagi buat" : "Buat"} Encounter ${r.refId}`}
                        onClick={() => void createSingle(r.refId)}
                        className={cn(
                          result === "fail" && "text-destructive",
                          (running || (creating !== null && !busyRow)) && "cursor-not-allowed opacity-60",
                        )}
                      >
                        {busyRow ? (
                          <Spinner data-icon="inline-start" />
                        ) : result === "fail" ? (
                          <CircleXIcon aria-hidden data-icon="inline-start" />
                        ) : (
                          <PlusIcon aria-hidden data-icon="inline-start" />
                        )}
                        {busyRow ? "Membuat…" : result === "fail" ? "Coba lagi" : "Buat Encounter"}
                      </Button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {data && (
          <PagerBar
            page={data.page}
            totalPages={data.totalPages}
            totalRows={data.total}
            pageSize={data.pageSize || PAGE_SIZE}
            disabled={running || loading}
            unit="pendaftaran"
            onPageChange={changePage}
          />
        )}
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent
          className="data-[size=default]:sm:max-w-md"
          onCloseAutoFocus={(e) => {
            if (startedRef.current && batchBtnRef.current) {
              startedRef.current = false;
              e.preventDefault();
              batchBtnRef.current.focus({ preventScroll: true });
              return;
            }
            returnFocus.onCloseAutoFocus(e);
          }}
        >
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-warning-muted text-warning">
              <BedDoubleIcon aria-hidden />
            </AlertDialogMedia>
            <AlertDialogTitle>Buat {fmt(pendingRows.length)} Encounter rawat inap?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-left">
                <p>
                  Setiap pendaftaran di halaman ini disisipkan ke tabel Encounter SIMGOS, satu per satu; trigger SIMGOS
                  merakit isinya. Belum ada yang dikirim ke Satu Sehat.
                </p>
                <ul className="list-disc space-y-1 pl-4 text-xs">
                  <li>Menulis ke SIMGOS (tulis-balik yang sudah disetujui).</li>
                  <li>Bisa dihentikan kapan saja; yang sudah dibuat tetap tersimpan.</li>
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="sm">Batal</AlertDialogCancel>
            <AlertDialogAction
              size="sm"
              onClick={() => {
                startedRef.current = true;
                void runBatch();
              }}
            >
              Ya, buat semua
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </details>
  );
}
