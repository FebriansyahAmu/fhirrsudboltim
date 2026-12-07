"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  CircleCheckIcon,
  DatabaseIcon,
  EyeIcon,
  FileHeartIcon,
  LayersIcon,
  RefreshCcwIcon,
  SendIcon,
  TimerOffIcon,
  Undo2Icon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { StatusBadge } from "@/app/components/common/StatusBadge";
import { useReturnFocus } from "@/app/components/common/use-return-focus";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import { ScopeToggle, ToolCard, rangeLabelOf, type ToolScope } from "@/app/components/sync/ToolCard";
import { useToolRunner } from "@/app/components/sync/use-tool-runner";
import { APP_TIME_ZONE } from "@/app/lib/datetime-wita";
import {
  SYNC_BATCH,
  listUrl,
  payloadUrl,
  retryAfterSecs,
  type SyncListResponse,
  type SyncRow,
} from "@/app/lib/ihs/sync-client";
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
import { EncounterClassBadge } from "./EncounterChips";

const fmt = (n: number) => n.toLocaleString("id-ID");

type ToolId = "finish" | "reput" | "diagnosis" | "revert";
type Step = "pilot" | "all";

interface Pending {
  tool: ToolId;
  step: Step;
}

/** Satu kunjungan yang seharusnya selesai tetapi durasinya tidak wajar. */
interface Anomaly {
  refId: string;
  kelas: string | null;
  sent: boolean;
  masuk: string | null;
  keluar: string | null;
  hari: number | null;
}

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
  return Number.isNaN(t) ? iso : timeFmt.format(t);
};

/** Baris terkirim yang status SIMGOS-nya kini Selesai (kolom `status`). */
const isFinishedSent = (r: SyncRow) =>
  r.sent && Boolean(r.satuSehatId) && r.cells.find((c) => c.type === "status")?.value === "finished";

/**
 * Alat status & perbaikan Encounter. Logika dan endpoint sama dengan panel
 * lama (`/api/ihs/encounter/reconcile`, PUT `/api/fhir/Encounter/{id}`) —
 * hanya alurnya yang baru: lingkup Semua / Rentang tanggal, konfirmasi lewat
 * dialog, panel terkunci selama berjalan, dan bisa dihentikan.
 */
export function EncounterTools({
  module,
  query,
  loading,
  sendBusy,
  setBusy,
  update,
  reload,
  apply,
  setRowStates,
  openPayload,
}: SyncToolsProps) {
  const runner = useToolRunner<ToolId>(setBusy);
  const { running, stopping, outcome, stopRef, begin, end, stop, report, countdown, waitText, sleep } = runner;
  const [pending, setPending] = useState<Pending | null>(null);
  const [scope, setScope] = useState<Record<ToolId, ToolScope>>({
    finish: "semua",
    reput: "semua",
    diagnosis: "semua",
    revert: "semua",
  });
  // Uji 1 berhasil pada lingkup tertentu → tombol "Jalankan semua sisanya".
  const [pilotScope, setPilotScope] = useState<ToolScope | null>(null);
  const [reput, setReput] = useState({ ok: 0, fail: 0, skip: 0 });
  const [anomalies, setAnomalies] = useState<Anomaly[] | null>(null);
  const [anomLoading, setAnomLoading] = useState(false);
  const [anomError, setAnomError] = useState<string | null>(null);
  const returnFocus = useReturnFocus();
  const primaryRefs = useRef<Partial<Record<ToolId, HTMLButtonElement | null>>>({});
  const anomBtnRef = useRef<HTMLButtonElement | null>(null);
  const startedRef = useRef<ToolId | null>(null);

  const rangeLabel = rangeLabelOf(query.from, query.to);
  const hasRange = rangeLabel !== "";
  const inRange = (tool: ToolId) => scope[tool] === "rentang";
  /** Kunci tambahan per alat: lingkup Rentang tanpa saringan tanggal. */
  const scopeLock = (tool: ToolId) => (inRange(tool) && !hasRange ? "Pilih rentang tanggal di saringan dulu" : null);

  const lockReason = sendBusy
    ? "Kirim antrian / Auto kirim sedang berjalan"
    : running
      ? "Alat lain sedang berjalan"
      : loading
        ? "Memuat data…"
        : null;

  const rangeBody = (tool: ToolId) =>
    inRange(tool) ? { ...(query.from ? { from: query.from } : {}), ...(query.to ? { to: query.to } : {}) } : {};

  const postReconcile = (body: Record<string, unknown>) =>
    fetch(`/api/ihs/${encodeURIComponent(module)}/reconcile`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });

  /** Satu panggilan reconcile → jumlah baris yang diubah, atau pesan galat. */
  const reconcileOnce = async (body: Record<string, unknown>): Promise<{ n: number } | { error: string }> => {
    try {
      const res = await postReconcile(body);
      const json = (await res.json().catch(() => ({}))) as { updated?: number; error?: string };
      if (!res.ok) return { error: json?.error ?? "Permintaan ditolak server." };
      return { n: Number(json?.updated ?? 0) };
    } catch {
      return { error: "Gagal menghubungi server." };
    }
  };

  // ── Tandai selesai (uji 1 → semua sisanya) — tulisan tersanksi #5 ──
  const runFinish = async (step: Step) => {
    begin("finish");
    const sc = scope.finish;
    try {
      const r = await reconcileOnce({ ...rangeBody("finish"), ...(step === "pilot" ? { limit: 1 } : {}) });
      if ("error" in r) {
        report("finish", { tone: "fail", text: r.error });
        return;
      }
      if (step === "pilot") setPilotScope(r.n > 0 ? sc : null);
      else setPilotScope(null);
      report("finish", {
        tone: "ok",
        text:
          r.n > 0
            ? `${fmt(r.n)} kunjungan ditandai Selesai${step === "pilot" ? " (uji)" : ""}. Yang sudah terkirim perlu PUT ulang.`
            : "Tidak ada kunjungan yang perlu ditandai Selesai.",
      });
    } finally {
      end();
      await reload();
    }
  };

  // ── Lengkapi diagnosis (Rule 10457) — tulisan tersanksi #6 ──
  const runDiagnosis = async () => {
    begin("diagnosis");
    try {
      const r = await reconcileOnce({ action: "diagnosis", ...rangeBody("diagnosis") });
      report(
        "diagnosis",
        "error" in r
          ? { tone: "fail", text: r.error }
          : {
              tone: "ok",
              text: r.n > 0 ? `${fmt(r.n)} kunjungan dilengkapi diagnosisnya.` : "Tidak ada diagnosis yang perlu dilengkapi.",
            },
      );
    } finally {
      end();
      await reload();
    }
  };

  // ── Kembalikan in-progress — tulisan tersanksi #7 ──
  const runRevert = async () => {
    begin("revert");
    try {
      const r = await reconcileOnce({ action: "revert-inprogress", ...rangeBody("revert") });
      report(
        "revert",
        "error" in r
          ? { tone: "fail", text: r.error }
          : {
              tone: "ok",
              text: r.n > 0 ? `${fmt(r.n)} kunjungan dikembalikan ke Berlangsung.` : "Tidak ada kunjungan yang perlu dikembalikan.",
            },
      );
    } finally {
      end();
      await reload();
    }
  };

  // ── PUT ulang terkirim yang kini Selesai (lintas halaman, sadar batas laju) ──
  const putOne = async (r: SyncRow): Promise<"ok" | "fail" | "skip" | "stopped"> => {
    if (!r.satuSehatId) return "skip";
    for (;;) {
      if (stopRef.current) return "stopped";
      let pres: Response;
      try {
        pres = await fetch(payloadUrl(module, r.key), { credentials: "same-origin" });
      } catch {
        return "fail";
      }
      if (pres.status === 429) {
        if (!(await countdown(retryAfterSecs(pres), "limit"))) return "stopped";
        continue;
      }
      const pjson = (await pres.json().catch(() => null)) as {
        resourceType?: string;
        payload?: Record<string, unknown>;
      } | null;
      if (!pres.ok || !pjson?.resourceType || !pjson.payload) return "fail";
      // Hanya kirim ulang yang benar-benar sudah Selesai di SIMGOS.
      if (pjson.payload.status !== "finished") return "skip";
      let sres: Response;
      try {
        sres = await fetch(
          `/api/fhir/${encodeURIComponent(pjson.resourceType)}/${encodeURIComponent(r.satuSehatId)}?module=${encodeURIComponent(module)}&key=${encodeURIComponent(r.key)}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ ...pjson.payload, id: r.satuSehatId }),
          },
        );
      } catch {
        return "fail";
      }
      if (sres.status === 429) {
        if (!(await countdown(retryAfterSecs(sres), "limit"))) return "stopped";
        continue;
      }
      await sres.text().catch(() => null);
      return sres.ok ? "ok" : "fail";
    }
  };

  const runReput = async () => {
    begin("reput");
    const useRange = inRange("reput");
    const from = useRange ? query.from : null;
    const to = useRange ? query.to : null;
    let ok = 0;
    let fail = 0;
    let skip = 0;
    let processed = 0;
    setReput({ ok, fail, skip });
    // Selaraskan tampilan: Encounter terkirim (pada rentang bila dipilih).
    await update({ filter: "terkirim", note: "", hideNoted: false, key: "", jenis: "", from, to, page: 1 });
    // Baris terkirim tidak rontok dari saringan → maju halaman; `seen` mencegah
    // proses ganda bila paging bergeser.
    const seen = new Set<string>();
    try {
      for (let p = 1, totalPages = 1, guard = 0; !stopRef.current && p <= totalPages && guard < 20000; guard++) {
        let resp: SyncListResponse;
        try {
          const res = await fetch(
            listUrl(module, { filter: "terkirim", page: p, note: "", from, to, hideNoted: false, key: "", jenis: "" }),
            { credentials: "same-origin" },
          );
          if (res.status === 429) {
            if (!(await countdown(retryAfterSecs(res), "limit"))) break;
            continue;
          }
          const json = await res.json();
          if (!res.ok) break;
          resp = json as SyncListResponse;
        } catch {
          break;
        }
        totalPages = resp.totalPages;
        apply(resp);
        const rows = resp.rows.filter((r) => isFinishedSent(r) && !seen.has(r.key));
        setRowStates(Object.fromEntries(rows.map((r) => [r.key, "pending" as const])));
        for (const r of rows) {
          if (stopRef.current) break;
          seen.add(r.key);
          setRowStates((s) => ({ ...s, [r.key]: "sending" }));
          const result = await putOne(r);
          if (result === "stopped") break;
          if (result === "skip") {
            skip++;
            setRowStates((s) => {
              const n = { ...s };
              delete n[r.key];
              return n;
            });
          } else {
            if (result === "ok") ok++;
            else fail++;
            setRowStates((s) => ({ ...s, [r.key]: result }));
          }
          setReput({ ok, fail, skip });
          processed++;
          if (processed % SYNC_BATCH.size === 0) {
            if (!(await countdown(SYNC_BATCH.pauseSecs, "batch"))) break;
          } else {
            await sleep(120);
          }
        }
        p++;
      }
    } finally {
      const stopped = stopRef.current;
      report("reput", {
        tone: fail > 0 ? "fail" : stopped ? "warn" : "ok",
        text:
          ok + fail + skip === 0 && !stopped
            ? "Tidak ada Encounter terkirim berstatus Selesai yang perlu di-PUT ulang."
            : `${stopped ? "Dihentikan" : "Selesai"}: ${fmt(ok)} diperbaiki${skip ? `, ${fmt(skip)} dilewati` : ""}${fail ? `, ${fmt(fail)} gagal` : ""}.`,
      });
      end();
      setRowStates({});
      await update({ page: 1 });
    }
  };

  // ── Tinjau durasi tidak wajar (baca saja, tanpa konfirmasi) ──
  const loadAnomalies = async () => {
    if (anomLoading) return;
    setAnomLoading(true);
    setAnomError(null);
    try {
      const res = await postReconcile({ action: "anomalies" });
      const json = (await res.json().catch(() => ({}))) as { anomalies?: Anomaly[]; error?: string };
      if (!res.ok) throw new Error(json?.error ?? "Gagal memuat daftar");
      setAnomalies(json.anomalies ?? []);
    } catch (e) {
      setAnomError(e instanceof Error ? e.message : "Gagal memuat daftar");
    } finally {
      setAnomLoading(false);
    }
  };

  const ask = (tool: ToolId, step: Step) => {
    if (lockReason || scopeLock(tool)) return;
    returnFocus.capture();
    setPending({ tool, step });
  };

  const confirm = () => {
    if (!pending) return;
    const { tool, step } = pending;
    startedRef.current = tool;
    setPending(null);
    if (tool === "finish") void runFinish(step);
    else if (tool === "reput") void runReput();
    else if (tool === "diagnosis") void runDiagnosis();
    else void runRevert();
  };

  const scopeToggle = (tool: ToolId, label: string) => (
    <ScopeToggle
      value={scope[tool]}
      onChange={(v) => setScope((s) => ({ ...s, [tool]: v }))}
      rangeLabel={rangeLabel}
      locked={running !== null}
      label={label}
    />
  );
  const cardProps = (tool: ToolId) => ({
    running: running === tool,
    lockReason: lockReason ?? scopeLock(tool),
    outcome: outcome[tool],
    buttonRef: (el: HTMLButtonElement | null) => {
      primaryRefs.current[tool] = el;
    },
  });
  const finishPilotReady = pilotScope !== null && pilotScope === scope.finish && (pilotScope === "semua" || hasRange);

  return (
    <>
      <div className="grid gap-2 @3xl/sync:grid-cols-2">
        <ToolCard
          icon={CircleCheckIcon}
          group="SIMGOS"
          groupIcon={DatabaseIcon}
          title="Tandai selesai"
          description="Kunjungan yang benar-benar selesai di SIMGOS (sudah keluar, ada diagnosa, durasi wajar) tetapi masih Berlangsung: status jadi Selesai + waktu selesai. Tanpa Satu Sehat."
          progress={running === "finish" ? "Memproses…" : null}
          extra={scopeToggle("finish", "Lingkup tandai selesai")}
          primary={{ label: "Uji 1 kunjungan", onClick: () => ask("finish", "pilot") }}
          secondary={finishPilotReady ? { label: "Jalankan semua sisanya", onClick: () => ask("finish", "all") } : null}
          {...cardProps("finish")}
        />
        <ToolCard
          icon={RefreshCcwIcon}
          group="Satu Sehat"
          groupIcon={SendIcon}
          title="PUT ulang yang selesai"
          description="Kirim ulang (PUT) Encounter terkirim yang kini Selesai di SIMGOS agar status di Satu Sehat ikut benar — lintas halaman, mengikuti batas laju."
          progress={
            running === "reput"
              ? (waitText ?? `${fmt(reput.ok)} diperbaiki · ${fmt(reput.fail)} gagal · ${fmt(reput.skip)} dilewati`)
              : null
          }
          extra={scopeToggle("reput", "Lingkup PUT ulang")}
          primary={{ label: "PUT ulang semua", onClick: () => ask("reput", "all") }}
          stopping={running === "reput" && stopping}
          onStop={stop}
          {...cardProps("reput")}
        />
        <ToolCard
          icon={FileHeartIcon}
          group="SIMGOS"
          groupIcon={DatabaseIcon}
          title="Lengkapi diagnosis"
          description="Isi diagnosis Encounter yang masih kosong dari Condition yang sudah terkirim — wajib untuk status Selesai (Rule 10457). Status dan status kirim tidak diubah."
          progress={running === "diagnosis" ? "Memproses…" : null}
          extra={scopeToggle("diagnosis", "Lingkup lengkapi diagnosis")}
          primary={{ label: "Lengkapi", onClick: () => ask("diagnosis", "all") }}
          {...cardProps("diagnosis")}
        />
        <ToolCard
          icon={Undo2Icon}
          group="SIMGOS"
          groupIcon={DatabaseIcon}
          title="Kembalikan ke Berlangsung"
          description="Untuk kunjungan bertanda Selesai tanpa Condition terkirim (tanda lama yang keliru): kembalikan statusnya, karena tidak bisa dikirim sebagai Selesai."
          progress={running === "revert" ? "Memproses…" : null}
          extra={scopeToggle("revert", "Lingkup kembalikan status")}
          primary={{ label: "Kembalikan", onClick: () => ask("revert", "all") }}
          {...cardProps("revert")}
        />
        <ToolCard
          icon={TimerOffIcon}
          group="Tinjau"
          groupIcon={EyeIcon}
          title="Durasi tidak wajar"
          description="Kunjungan yang seharusnya selesai tetapi durasinya janggal (rawat inap > 8 hari, lainnya > 2 hari, atau keluar sebelum masuk) — sengaja tidak ditandai Selesai. Periksa tanggal masuk/keluar di SIMGOS."
          progress={anomLoading ? "Memuat daftar…" : null}
          outcome={anomError ? { tone: "fail", text: anomError } : undefined}
          primary={{ label: anomalies ? "Muat ulang daftar" : "Tampilkan daftar", onClick: () => void loadAnomalies() }}
          lockReason={null}
          running={anomLoading}
          buttonRef={(el) => {
            anomBtnRef.current = el;
          }}
          className="@3xl/sync:col-span-2"
        >
          {anomalies && (
            <AnomalyList
              rows={anomalies}
              onOpenPayload={openPayload}
              onClose={() => {
                setAnomalies(null);
                anomBtnRef.current?.focus();
              }}
            />
          )}
        </ToolCard>
      </div>

      <AlertDialog open={pending !== null} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent
          className="data-[size=default]:sm:max-w-md"
          onCloseAutoFocus={(e) => {
            const started = startedRef.current;
            startedRef.current = null;
            const target = started ? primaryRefs.current[started] : null;
            if (target) {
              e.preventDefault();
              target.focus({ preventScroll: true });
              return;
            }
            returnFocus.onCloseAutoFocus(e);
          }}
        >
          {pending && (
            <ConfirmBody
              pending={pending}
              scopeLabel={inRange(pending.tool) ? rangeLabel : null}
              onConfirm={confirm}
            />
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

const CONFIRM: Record<
  ToolId,
  { icon: LucideIcon; title: (step: Step) => string; body: (step: Step) => string; action: (step: Step) => string; put?: boolean }
> = {
  finish: {
    icon: CircleCheckIcon,
    title: (s) => (s === "pilot" ? "Uji tandai Selesai 1 kunjungan?" : "Tandai Selesai semua sisanya?"),
    body: (s) =>
      s === "pilot"
        ? "Satu kunjungan terbaru yang sudah keluar dan berdiagnosa ditandai Selesai di SIMGOS (status + waktu selesai). Periksa hasilnya sebelum menjalankan semua."
        : "Semua kunjungan yang sudah keluar, berdiagnosa, dan berdurasi wajar ditandai Selesai di SIMGOS. Kiriman berikutnya otomatis berstatus Selesai.",
    action: (s) => (s === "pilot" ? "Ya, uji 1 dulu" : "Ya, jalankan semua"),
  },
  reput: {
    icon: RefreshCcwIcon,
    put: true,
    title: () => "PUT ulang Encounter yang selesai?",
    body: () =>
      `Encounter terkirim yang kini Selesai di SIMGOS dikirim ulang (PUT) ke Satu Sehat, lintas halaman. Jeda ${SYNC_BATCH.pauseSecs} detik setiap ${SYNC_BATCH.size} entri; tampilan beralih ke saringan Terkirim.`,
    action: () => "Ya, PUT ulang",
  },
  diagnosis: {
    icon: FileHeartIcon,
    title: () => "Lengkapi diagnosis Encounter?",
    body: () =>
      "Diagnosis Encounter yang masih kosong diisi dari Condition yang sudah terkirim. Status dan status kirim tidak berubah; aman diulang.",
    action: () => "Ya, lengkapi",
  },
  revert: {
    icon: Undo2Icon,
    title: () => "Kembalikan ke Berlangsung?",
    body: () =>
      "Kunjungan bertanda Selesai yang tidak punya Condition terkirim dikembalikan ke status aslinya (Berlangsung). Aman diulang.",
    action: () => "Ya, kembalikan",
  },
};

function ConfirmBody({
  pending,
  scopeLabel,
  onConfirm,
}: {
  pending: Pending;
  scopeLabel: string | null;
  onConfirm: () => void;
}) {
  const c = CONFIRM[pending.tool];
  const Icon = c.icon;
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogMedia className={c.put ? "bg-accent text-accent-foreground" : "bg-warning-muted text-warning"}>
          <Icon aria-hidden />
        </AlertDialogMedia>
        <AlertDialogTitle>{c.title(pending.step)}</AlertDialogTitle>
        <AlertDialogDescription asChild>
          <div className="space-y-2 text-left">
            <p>{c.body(pending.step)}</p>
            <ul className="list-disc space-y-1 pl-4 text-xs">
              <li>Lingkup: {scopeLabel ? `No. Pendaftaran pada ${scopeLabel}` : "semua data"}.</li>
              <li>
                {c.put
                  ? "Menulis ke Satu Sehat; status kirim ditulis balik ke SIMGOS."
                  : "Menulis ke SIMGOS (tulis-balik yang sudah disetujui); tanpa Satu Sehat."}
              </li>
              <li>
                {c.put
                  ? "Bisa dihentikan kapan saja; yang sudah diproses tetap tersimpan."
                  : "Satu permintaan; hasilnya tampil di kartu alat."}
              </li>
            </ul>
          </div>
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel size="sm">Batal</AlertDialogCancel>
        <AlertDialogAction size="sm" onClick={onConfirm}>
          {c.action(pending.step)}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

/** Daftar tinjauan durasi: No. Pendaftaran membuka Payload; Rincian membuka halaman kunjungan. */
function AnomalyList({
  rows,
  onOpenPayload,
  onClose,
}: {
  rows: Anomaly[];
  onOpenPayload: (key: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="space-y-1.5 pl-9.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium">
          {rows.length === 0 ? (
            <span className="text-success">Tidak ada durasi janggal — semua kunjungan selesai berdurasi wajar.</span>
          ) : (
            <>
              {fmt(rows.length)} kunjungan perlu ditinjau
              <span className="font-normal text-muted-foreground"> · terlama di atas</span>
            </>
          )}
        </p>
        <Button variant="ghost" size="icon-xs" onClick={onClose} aria-label="Sembunyikan daftar durasi">
          <XIcon aria-hidden />
        </Button>
      </div>
      {rows.length > 0 && (
        <ul
          aria-label="Kunjungan berdurasi tidak wajar"
          tabIndex={0}
          className="max-h-72 divide-y divide-foreground/5 overflow-y-auto rounded-md bg-muted/40 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/80 dark:bg-input/20"
        >
          {rows.map((a) => (
            <li
              key={a.refId}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-2 text-xs @2xl/sync:grid @2xl/sync:grid-cols-[7rem_7.5rem_4.5rem_minmax(0,1fr)_6.5rem_auto]"
            >
              <button
                type="button"
                onClick={() => onOpenPayload(a.refId)}
                aria-label={`Lihat payload ${a.refId}`}
                className="justify-self-start rounded-sm font-mono font-medium text-primary underline-offset-2 outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring/80"
              >
                {a.refId}
              </button>
              <EncounterClassBadge value={a.kelas} className="justify-self-start" />
              <Badge variant="secondary" className="justify-self-start bg-warning-muted text-warning tabular-nums">
                {a.hari == null ? "—" : `${a.hari.toLocaleString("id-ID")} hari`}
              </Badge>
              <span className="basis-full text-muted-foreground tabular-nums @2xl/sync:basis-auto">
                {fmtTime(a.masuk)} → {fmtTime(a.keluar)}
              </span>
              <StatusBadge status={a.sent ? "sent" : "pending"} className="justify-self-start" />
              <Button asChild variant="ghost" size="xs" className="ml-auto justify-self-end text-primary">
                <Link href={`/encounter/${encodeURIComponent(a.refId)}`} aria-label={`Rincian ${a.refId}`}>
                  <LayersIcon aria-hidden data-icon="inline-start" />
                  Rincian
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
