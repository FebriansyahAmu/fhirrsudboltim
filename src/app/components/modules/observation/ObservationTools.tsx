"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CalendarRangeIcon,
  DatabaseIcon,
  FileStackIcon,
  FlaskConicalIcon,
  PlayIcon,
  SquareIcon,
  ThermometerIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import { useReturnFocus } from "@/app/components/common/use-return-focus";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import {
  SYNC_BATCH,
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
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

const fmt = (n: number) => n.toLocaleString("id-ID");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type ToolId = "lab-recon" | "lab-reput" | "dr-trigger" | "ttv-issued";
type Step = "pilot" | "all";
type Scope = "semua" | "rentang";

interface Wait {
  secs: number;
  reason: "batch" | "limit";
}

/** Konfirmasi yang sedang ditanyakan (satu dialog untuk semua alat). */
interface Pending {
  tool: ToolId;
  step: Step;
}

interface Outcome {
  tone: "ok" | "warn" | "fail";
  text: string;
}

/**
 * Alat perbaikan data Observation (Umum/TTV). Logika dipindahkan apa adanya
 * dari panel lama dan memakai endpoint yang sama — hanya alur & tampilannya
 * yang baru: setiap tulis-balik SIMGOS / PUT massal dikonfirmasi lewat dialog,
 * alat yang berjalan mengunci panel, dan bisa dihentikan kapan saja.
 */
export function ObservationTools({
  module,
  query,
  loading,
  sendBusy,
  setBusy,
  reload,
  update,
  apply,
  setRowStates,
}: SyncToolsProps) {
  const [running, setRunning] = useState<ToolId | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [wait, setWait] = useState<Wait | null>(null);
  const [stopping, setStopping] = useState(false);
  const stopRef = useRef(false);
  const returnFocus = useReturnFocus();
  // Tombol utama tiap kartu — tujuan fokus setelah konfirmasi (tombol
  // "Jalankan semua sisanya" disembunyikan selama alat berjalan).
  const primaryRefs = useRef<Partial<Record<ToolId, HTMLButtonElement | null>>>({});
  const startedRef = useRef<ToolId | null>(null);

  // Hasil & kemajuan per alat.
  const [recon, setRecon] = useState({ scanned: 0, updated: 0 });
  const [reput, setReput] = useState({ ok: 0, fail: 0, skip: 0 });
  const [ttvProgress, setTtvProgress] = useState(0);
  const [ttvScope, setTtvScope] = useState<Scope>("semua");
  const [pilotDone, setPilotDone] = useState<Partial<Record<ToolId, Scope | true>>>({});
  const [outcome, setOutcome] = useState<Partial<Record<ToolId, Outcome>>>({});

  useEffect(() => setBusy(running !== null), [running, setBusy]);
  // Hentikan loop bila panel dilepas (mis. pindah jenis Observation).
  useEffect(
    () => () => {
      stopRef.current = true;
    },
    [],
  );

  const hasRange = Boolean(query.from || query.to);
  const rangeLabel = query.from
    ? query.to && query.to !== query.from
      ? `${query.from} s/d ${query.to}`
      : query.from
    : (query.to ?? "");
  // Pilot TTV berlaku untuk lingkup saat diuji; ganti lingkup → uji lagi.
  const ttvPilotReady = pilotDone["ttv-issued"] === ttvScope && (ttvScope === "semua" || hasRange);

  const lockReason = sendBusy
    ? "Kirim antrian / Auto kirim sedang berjalan"
    : running
      ? "Alat lain sedang berjalan"
      : loading
        ? "Memuat data…"
        : null;

  const begin = (tool: ToolId) => {
    stopRef.current = false;
    setStopping(false);
    setWait(null);
    setOutcome((o) => ({ ...o, [tool]: undefined }));
    setRunning(tool);
  };
  const end = () => {
    setRunning(null);
    setWait(null);
    setStopping(false);
  };
  const stop = () => {
    stopRef.current = true;
    setStopping(true);
  };
  const report = (tool: ToolId, o: Outcome) => setOutcome((s) => ({ ...s, [tool]: o }));

  /** Hitung mundur (detik) yang bisa dihentikan; false bila dihentikan. */
  const countdown = async (secs: number, reason: Wait["reason"]) => {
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
  };

  const postReconcile = (body: Record<string, unknown>) =>
    fetch(`/api/ihs/${encodeURIComponent(module)}/reconcile`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });

  // ── Hasil Lab · Sesuaikan kode di SIMGOS (batch per cursor refId) ──
  const runLabRecon = async () => {
    begin("lab-recon");
    let cursor = 0;
    let scanned = 0;
    let updated = 0;
    let failed = false;
    setRecon({ scanned: 0, updated: 0 });
    try {
      for (let guard = 0; guard < 100000 && !stopRef.current; guard++) {
        let res: Response;
        try {
          res = await postReconcile({ cursor, batchSize: 1000 });
        } catch {
          failed = true;
          break;
        }
        if (res.status === 429) {
          if (!(await countdown(retryAfterSecs(res), "limit"))) break;
          continue; // ulangi cursor yang sama
        }
        const json = (await res.json().catch(() => null)) as {
          scanned?: number;
          updated?: number;
          nextCursor?: number;
          done?: boolean;
        } | null;
        if (!res.ok || !json) {
          failed = true;
          break;
        }
        scanned += Number(json.scanned ?? 0);
        updated += Number(json.updated ?? 0);
        setRecon({ scanned, updated });
        if (json.done || !json.nextCursor || json.nextCursor <= cursor) break;
        cursor = Number(json.nextCursor);
        await sleep(120);
      }
    } finally {
      const stopped = stopRef.current;
      report("lab-recon", {
        tone: failed ? "fail" : stopped ? "warn" : "ok",
        text: `${failed ? "Terhenti karena galat" : stopped ? "Dihentikan" : "Selesai"}: ${fmt(updated)} baris disesuaikan dari ${fmt(scanned)} dipindai.`,
      });
      end();
      await reload();
    }
  };

  // ── Hasil Lab · PUT ulang yang sudah terkirim dengan kode benar ──
  const rePutOne = async (r: SyncRow): Promise<"ok" | "fail" | "skip" | "stopped"> => {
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
        enriched?: string[];
      } | null;
      if (!pres.ok || !pjson?.resourceType || !pjson.payload) return "fail";
      // Hanya PUT bila memang ada koreksi kode (pemetaan aktif + nilai valid).
      if (!pjson.enriched?.includes("code")) return "skip";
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

  const runLabReput = async () => {
    begin("lab-reput");
    let ok = 0;
    let fail = 0;
    let skip = 0;
    let processed = 0;
    setReput({ ok, fail, skip });
    // Selaraskan tampilan: LAB yang sudah terkirim.
    await update({ filter: "terkirim", jenis: "lab", note: "", hideNoted: false, key: "", from: null, to: null, page: 1 });
    // Baris terkirim tidak rontok dari saringan → maju halaman; `seen` mencegah
    // proses ganda bila paging bergeser.
    const seen = new Set<string>();
    try {
      for (let p = 1, totalPages = 1, guard = 0; !stopRef.current && p <= totalPages && guard < 20000; guard++) {
        let resp: SyncListResponse;
        try {
          const res = await fetch(`/api/ihs/${encodeURIComponent(module)}?filter=terkirim&page=${p}&jenis=lab`, {
            credentials: "same-origin",
          });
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
        // Yang sudah diperbaiki (PUT sukses tercatat) dilewati → aman diulang.
        const rows = resp.rows.filter((r) => r.sent && r.satuSehatId && !r.reputDone && !seen.has(r.key));
        setRowStates(Object.fromEntries(rows.map((r) => [r.key, "pending" as const])));
        for (const r of rows) {
          if (stopRef.current) break;
          seen.add(r.key);
          setRowStates((s) => ({ ...s, [r.key]: "sending" }));
          const result = await rePutOne(r);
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
          if (result !== "skip") {
            processed++;
            if (processed % SYNC_BATCH.size === 0) {
              if (!(await countdown(SYNC_BATCH.pauseSecs, "batch"))) break;
            } else {
              await sleep(120);
            }
          }
        }
        p++;
      }
    } finally {
      const stopped = stopRef.current;
      report("lab-reput", {
        tone: fail > 0 ? "fail" : stopped ? "warn" : "ok",
        text: `${stopped ? "Dihentikan" : "Selesai"}: ${fmt(ok)} diperbaiki${skip ? `, ${fmt(skip)} dilewati` : ""}${fail ? `, ${fmt(fail)} gagal` : ""}.`,
      });
      end();
      setRowStates({});
      await update({ page: 1 });
    }
  };

  // ── Hasil Lab · Bangun DiagnosticReport (pemicu hilir: send=0) ──
  const runTrigger = async (step: Step) => {
    begin("dr-trigger");
    try {
      const res = await postReconcile({ action: "trigger", ...(step === "pilot" ? { limit: 1 } : {}) });
      const json = (await res.json().catch(() => ({}))) as { updated?: number; error?: string };
      if (!res.ok) {
        report("dr-trigger", { tone: "fail", text: json?.error ?? "Gagal memicu pembangunan laporan." });
        return;
      }
      const n = Number(json?.updated ?? 0);
      report("dr-trigger", {
        tone: "ok",
        text: n > 0 ? `${fmt(n)} laporan dibangun${step === "pilot" ? " (uji)" : ""}.` : "Tidak ada yang perlu diproses.",
      });
      // Uji berhasil → tampilkan "Jalankan semua sisanya"; batch penuh mengakhiri alur.
      setPilotDone((s) => ({ ...s, "dr-trigger": step === "pilot" ? true : undefined }));
    } catch {
      report("dr-trigger", { tone: "fail", text: "Gagal menghubungi server." });
    } finally {
      end();
      await reload();
    }
  };

  // ── TTV · Sesuaikan issued (uji 1 pemeriksaan = 5 baris → batch 2.000) ──
  const runTtv = async (step: Step) => {
    begin("ttv-issued");
    const useRange = ttvScope === "rentang";
    const limit = step === "pilot" ? 5 : 2000;
    let total = 0;
    let error: string | null = null;
    setTtvProgress(0);
    try {
      for (let i = 0, retries = 0; i < 200 && !stopRef.current; i++) {
        const res = await postReconcile({
          action: "ttv-issued",
          limit,
          ...(useRange && query.from ? { from: query.from } : {}),
          ...(useRange && query.to ? { to: query.to } : {}),
        });
        if (res.status === 429 && retries < 5) {
          retries++;
          if (!(await countdown(3 * retries, "limit"))) break;
          continue;
        }
        const json = (await res.json().catch(() => ({}))) as { updated?: number; error?: string };
        if (!res.ok) {
          error = json?.error ?? "Gagal menyesuaikan issued TTV.";
          break;
        }
        retries = 0;
        const n = Number(json?.updated ?? 0);
        total += n;
        setTtvProgress(total);
        if (step === "pilot" || n < limit) break;
      }
      if (step === "pilot" && total > 0) setPilotDone((s) => ({ ...s, "ttv-issued": ttvScope }));
      if (step === "all") setPilotDone((s) => ({ ...s, "ttv-issued": undefined }));
    } catch {
      error = "Gagal menghubungi server.";
    } finally {
      const stopped = stopRef.current;
      report(
        "ttv-issued",
        error
          ? { tone: "fail", text: error }
          : {
              tone: stopped ? "warn" : "ok",
              text:
                total > 0
                  ? `${stopped ? "Dihentikan: " : ""}${fmt(total)} baris issued disesuaikan${step === "pilot" ? " (uji)" : ""}.`
                  : "Tidak ada issued TTV yang perlu disesuaikan.",
            },
      );
      end();
      await reload();
    }
  };

  const ask = (tool: ToolId, step: Step) => {
    if (lockReason) return;
    returnFocus.capture();
    setPending({ tool, step });
  };

  const confirm = () => {
    if (!pending) return;
    const { tool, step } = pending;
    startedRef.current = tool;
    setPending(null);
    if (tool === "lab-recon") void runLabRecon();
    else if (tool === "lab-reput") void runLabReput();
    else if (tool === "dr-trigger") void runTrigger(step);
    else void runTtv(step);
  };

  const waitText = wait
    ? wait.reason === "batch"
      ? `Jeda batch · lanjut ${wait.secs} dtk`
      : `Menunggu batas laju · ${wait.secs} dtk`
    : null;

  const loopProps = (tool: ToolId) => ({
    running: running === tool,
    stopping: running === tool && stopping,
    onStop: stop,
  });

  return (
    <>
      <div className="grid gap-2 @3xl/sync:grid-cols-2">
        <ToolCard
          icon={DatabaseIcon}
          group="Hasil Lab"
          groupIcon={FlaskConicalIcon}
          title="Sesuaikan kode di SIMGOS"
          description="Tulis kode LOINC, nilai, dan interpretasi yang benar ke SIMGOS untuk semua Observasi LAB yang masih 11477-7. Tanpa Satu Sehat; parameter belum dipetakan dilewati."
          progress={
            running === "lab-recon"
              ? (waitText ?? `${fmt(recon.updated)} disesuaikan · ${fmt(recon.scanned)} dipindai`)
              : null
          }
          outcome={outcome["lab-recon"]}
          primary={{ label: "Sesuaikan semua", onClick: () => ask("lab-recon", "all") }}
          lockReason={lockReason}
          buttonRef={(el) => {
            primaryRefs.current["lab-recon"] = el;
          }}
          {...loopProps("lab-recon")}
        />
        <ToolCard
          icon={WrenchIcon}
          group="Hasil Lab"
          groupIcon={FlaskConicalIcon}
          title="PUT ulang LAB terkirim"
          description="Kirim ulang (PUT) Observasi LAB yang sudah terkirim dengan kode yang benar — lintas halaman, mengikuti batas laju. Yang sudah diperbaiki atau tanpa koreksi kode dilewati."
          progress={
            running === "lab-reput"
              ? (waitText ??
                `${fmt(reput.ok)} diperbaiki · ${fmt(reput.fail)} gagal · ${fmt(reput.skip)} dilewati`)
              : null
          }
          outcome={outcome["lab-reput"]}
          primary={{ label: "PUT ulang semua", onClick: () => ask("lab-reput", "all") }}
          lockReason={lockReason}
          buttonRef={(el) => {
            primaryRefs.current["lab-reput"] = el;
          }}
          {...loopProps("lab-reput")}
        />
        <ToolCard
          icon={FileStackIcon}
          group="Hasil Lab"
          groupIcon={FlaskConicalIcon}
          title="Bangun DiagnosticReport"
          description="Untuk Observasi lab/radiologi terkirim yang laporannya belum dibuat SIMGOS: setel send=0 agar trigger membangunnya. Pengiriman baru sudah memicunya otomatis."
          progress={running === "dr-trigger" ? "Memproses…" : null}
          outcome={outcome["dr-trigger"]}
          primary={{ label: "Uji 1 baris", onClick: () => ask("dr-trigger", "pilot") }}
          secondary={
            pilotDone["dr-trigger"] ? { label: "Jalankan semua sisanya", onClick: () => ask("dr-trigger", "all") } : null
          }
          lockReason={lockReason}
          buttonRef={(el) => {
            primaryRefs.current["dr-trigger"] = el;
          }}
          running={running === "dr-trigger"}
        />
        <ToolCard
          icon={ThermometerIcon}
          group="Tanda vital"
          groupIcon={ThermometerIcon}
          title="Sesuaikan issued TTV"
          description="Isi issued nadi, napas, tekanan darah, dan suhu yang masih kosong dengan waktu aktual dari SIMGOS — wajib menurut Satu Sehat (Rule 10296)."
          progress={
            running === "ttv-issued" ? (waitText ?? `Menyesuaikan… ${fmt(ttvProgress)} baris`) : null
          }
          outcome={outcome["ttv-issued"]}
          extra={
            <ToggleGroup
              type="single"
              variant="segmented"
              size="sm"
              value={ttvScope}
              onValueChange={(v) => {
                if (!v || running || (v === "rentang" && !hasRange)) return;
                setTtvScope(v as Scope);
              }}
              aria-label="Lingkup issued TTV"
            >
              <ToggleGroupItem value="semua" aria-disabled={running !== null || undefined} className="px-2.5">
                Semua
              </ToggleGroupItem>
              <ToggleGroupItem
                value="rentang"
                aria-disabled={running !== null || !hasRange || undefined}
                title={hasRange ? `No. Pendaftaran pada ${rangeLabel}` : "Pilih rentang tanggal di saringan dulu"}
                className="gap-1.5 px-2.5 aria-disabled:opacity-60"
              >
                <CalendarRangeIcon aria-hidden data-icon="inline-start" />
                {hasRange ? rangeLabel : "Rentang tanggal"}
              </ToggleGroupItem>
            </ToggleGroup>
          }
          primary={{ label: "Uji 1 pemeriksaan", onClick: () => ask("ttv-issued", "pilot") }}
          secondary={
            ttvPilotReady ? { label: "Jalankan semua sisanya", onClick: () => ask("ttv-issued", "all") } : null
          }
          lockReason={lockReason ?? (ttvScope === "rentang" && !hasRange ? "Pilih rentang tanggal di saringan dulu" : null)}
          buttonRef={(el) => {
            primaryRefs.current["ttv-issued"] = el;
          }}
          {...loopProps("ttv-issued")}
        />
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
              scopeLabel={ttvScope === "rentang" ? rangeLabel : null}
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
  "lab-recon": {
    icon: DatabaseIcon,
    title: () => "Sesuaikan kode LAB di SIMGOS?",
    body: () =>
      "Kode LOINC, nilai, dan interpretasi yang benar ditulis ke SIMGOS untuk semua Observasi LAB yang masih 11477-7. Tidak mengirim ke Satu Sehat; aman diulang.",
    action: () => "Ya, sesuaikan",
  },
  "lab-reput": {
    icon: WrenchIcon,
    put: true,
    title: () => "PUT ulang semua LAB terkirim?",
    body: () =>
      `Observasi LAB yang sudah terkirim dikirim ulang (PUT) ke Satu Sehat dengan kode yang benar, lintas halaman. Jeda ${SYNC_BATCH.pauseSecs} detik setiap ${SYNC_BATCH.size} entri; tampilan beralih ke Hasil Lab · Terkirim.`,
    action: () => "Ya, PUT ulang",
  },
  "dr-trigger": {
    icon: FileStackIcon,
    title: (s) => (s === "pilot" ? "Uji bangun 1 DiagnosticReport?" : "Bangun semua DiagnosticReport sisanya?"),
    body: (s) =>
      s === "pilot"
        ? "Satu Observasi lab/radiologi terkirim terbaru disetel send=0 di SIMGOS agar trigger membangun laporannya. Periksa hasilnya sebelum menjalankan semua."
        : "Semua Observasi lab/radiologi terkirim yang laporannya belum ada disetel send=0 di SIMGOS. Tanpa Satu Sehat; aman diulang.",
    action: (s) => (s === "pilot" ? "Ya, uji 1 dulu" : "Ya, jalankan semua"),
  },
  "ttv-issued": {
    icon: ThermometerIcon,
    title: (s) => (s === "pilot" ? "Uji issued 1 pemeriksaan TTV?" : "Sesuaikan semua issued TTV sisanya?"),
    body: (s) =>
      s === "pilot"
        ? "Issued 1 pemeriksaan TTV terbaru (5 baris) diisi waktu aktual dari SIMGOS — jam input, tidak lebih awal dari jam periksa."
        : "Semua TTV yang issued-nya masih kosong disesuaikan per batch 2.000 baris sampai habis. Tanpa Satu Sehat; aman diulang.",
    action: (s) => (s === "pilot" ? "Ya, uji dulu" : "Ya, jalankan semua"),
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
              {pending.tool === "ttv-issued" && (
                <li>Lingkup: {scopeLabel ? `No. Pendaftaran pada ${scopeLabel}` : "semua data"}.</li>
              )}
              <li>
                {c.put
                  ? "Menulis ke Satu Sehat; status kirim ditulis balik ke SIMGOS."
                  : "Menulis ke SIMGOS (tulis-balik yang sudah disetujui)."}
              </li>
              <li>Bisa dihentikan kapan saja; yang sudah diproses tetap tersimpan.</li>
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

const OUTCOME_TONE: Record<Outcome["tone"], string> = {
  ok: "text-success",
  warn: "text-warning",
  fail: "text-destructive",
};

/**
 * Satu alat: judul, penjelasan satu paragraf, kemajuan, hasil terakhir, dan
 * tombol kecil. Tombol utama tetap elemen yang sama saat berganti menjadi
 * "Hentikan" → fokus tidak hilang ketika proses dimulai.
 */
function ToolCard({
  icon: Icon,
  group,
  groupIcon: GroupIcon,
  title,
  description,
  progress,
  outcome,
  extra,
  primary,
  secondary,
  lockReason,
  buttonRef,
  running,
  stopping,
  onStop,
}: {
  icon: LucideIcon;
  group: string;
  groupIcon: LucideIcon;
  title: string;
  description: string;
  progress: string | null;
  outcome?: Outcome;
  extra?: ReactNode;
  primary: { label: string; onClick: () => void };
  secondary?: { label: string; onClick: () => void } | null;
  lockReason: string | null;
  buttonRef: (el: HTMLButtonElement | null) => void;
  running: boolean;
  stopping?: boolean;
  /** Ada → alat berupa loop yang bisa dihentikan. */
  onStop?: () => void;
}) {
  const canStop = running && onStop;
  const locked = !running && lockReason !== null;
  return (
    <section
      aria-label={title}
      aria-busy={running || undefined}
      className={cn(
        "flex flex-col gap-2 rounded-lg bg-card p-3 ring-1 ring-foreground/5 transition-shadow motion-reduce:transition-none",
        running && "ring-running/40",
      )}
    >
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground",
            running && "bg-running-muted text-running",
          )}
        >
          <Icon className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium">
            {title}
            <Badge variant="secondary" className="font-normal text-muted-foreground">
              <GroupIcon aria-hidden data-icon="inline-start" />
              {group}
            </Badge>
          </p>
          <p className="text-xs text-pretty text-muted-foreground">{description}</p>
        </div>
      </div>

      {extra && <div className="pl-9.5">{extra}</div>}

      <div className="flex flex-wrap items-center gap-2 pl-9.5">
        <LockTip reason={locked ? lockReason : null}>
        <Button
          ref={buttonRef}
          size="xs"
          variant={canStop ? "outline" : "secondary"}
          aria-disabled={locked || (running && !canStop) || stopping || undefined}
          onClick={() => {
            if (canStop) {
              if (!stopping) onStop();
              return;
            }
            if (!locked && !running) primary.onClick();
          }}
          className={cn(
            (locked || stopping || (running && !canStop)) && "cursor-not-allowed opacity-60",
            canStop && "text-destructive",
          )}
        >
          {running ? (
            canStop ? (
              <SquareIcon aria-hidden data-icon="inline-start" className="fill-current" />
            ) : (
              <Spinner data-icon="inline-start" />
            )
          ) : (
            <PlayIcon aria-hidden data-icon="inline-start" />
          )}
          {running ? (canStop ? (stopping ? "Menghentikan…" : "Hentikan") : "Memproses…") : primary.label}
        </Button>
        </LockTip>
        {secondary && !running && (
          <LockTip reason={locked ? lockReason : null}>
            <Button
              size="xs"
              aria-disabled={locked || undefined}
              onClick={() => !locked && secondary.onClick()}
              className={cn(locked && "cursor-not-allowed opacity-60")}
            >
              <PlayIcon aria-hidden data-icon="inline-start" />
              {secondary.label}
            </Button>
          </LockTip>
        )}
        {progress && (
          <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-running tabular-nums">
            {canStop && <Spinner className="size-3" />}
            {progress}
          </span>
        )}
      </div>

      {/* Selalu terpasang (live region); kosong → sr-only agar tidak memakan jarak. */}
      <p role="status" className={cn("pl-9.5 text-xs text-pretty empty:sr-only", outcome && OUTCOME_TONE[outcome.tone])}>
        {!running && outcome ? outcome.text : ""}
      </p>
    </section>
  );
}

/** Tooltip alasan saat tombol dikunci (tombol tetap bisa difokus lewat aria-disabled). */
// Pohon selalu sama (Tooltip tetap terpasang) → tombol tidak di-remount saat
// status kunci berubah, jadi fokus tidak hilang.
function LockTip({ reason, children }: { reason: string | null; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={reason ? open : false} onOpenChange={setOpen}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent className="max-w-64 text-pretty">{reason}</TooltipContent>
    </Tooltip>
  );
}
