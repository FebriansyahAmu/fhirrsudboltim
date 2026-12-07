"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  ClipboardPlusIcon,
  DatabaseIcon,
  FileChartColumnIcon,
  MicroscopeIcon,
  TestTubeIcon,
  type LucideIcon,
} from "lucide-react";
import { useReturnFocus } from "@/app/components/common/use-return-focus";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import { ToolCard } from "@/app/components/sync/ToolCard";
import { useToolRunner } from "@/app/components/sync/use-tool-runner";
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
import { cn } from "@/lib/utils";

const fmt = (n: number) => n.toLocaleString("id-ID");

type Step = "pilot" | "all";

interface BuildResult {
  updated: number;
  sendFlipped: number;
  specimensInserted: number;
}

/**
 * Alat tab Laboratorium: "Bangun Specimen & ImagingStudy". Endpoint sama dengan
 * panel lama (`/api/ihs/servicerequest-lab/reconcile`): flip `send=0` pada SR
 * terkirim yang nyangkut (pemicu SIMGOS membangun Specimen / ImagingStudy) +
 * INSERT Specimen untuk order lab tanpa petugas. Uji 1 baris → semua sisanya.
 */
export function ServiceRequestTools({ module, loading, sendBusy, setBusy, reload }: SyncToolsProps) {
  const { running, outcome, begin, end, report } = useToolRunner<"build">(setBusy);
  const [pending, setPending] = useState<Step | null>(null);
  const [pilotDone, setPilotDone] = useState(false);
  const returnFocus = useReturnFocus();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const startedRef = useRef(false);

  const lockReason = sendBusy
    ? "Kirim antrian / Auto kirim sedang berjalan"
    : running
      ? "Alat sedang berjalan"
      : loading
        ? "Memuat data…"
        : null;

  const run = async (step: Step) => {
    begin("build");
    try {
      const res = await fetch(`/api/ihs/${encodeURIComponent(module)}/reconcile`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(step === "pilot" ? { limit: 1 } : {}),
      });
      const json = (await res.json().catch(() => ({}))) as Partial<BuildResult> & { error?: string };
      if (!res.ok) {
        report("build", { tone: "fail", text: json?.error ?? "Permintaan ditolak server." });
        return;
      }
      const r: BuildResult = {
        updated: Number(json.updated ?? 0),
        sendFlipped: Number(json.sendFlipped ?? 0),
        specimensInserted: Number(json.specimensInserted ?? 0),
      };
      setPilotDone(step === "pilot" && r.updated > 0);
      report("build", {
        tone: "ok",
        text:
          r.updated > 0
            ? `${fmt(r.updated)} dibangun${step === "pilot" ? " (uji)" : ""}: ${fmt(r.sendFlipped)} lewat pemicu · ${fmt(r.specimensInserted)} Specimen langsung.${step === "pilot" ? " Periksa hasilnya di halaman Specimen, lalu jalankan semua sisanya." : ""}`
            : "Tidak ada yang perlu dibangun — semua ServiceRequest terkirim sudah punya Specimen / ImagingStudy.",
      });
    } catch {
      report("build", { tone: "fail", text: "Gagal menghubungi server." });
    } finally {
      end();
      await reload();
    }
  };

  const ask = (step: Step) => {
    if (lockReason) return;
    returnFocus.capture();
    setPending(step);
  };

  const confirm = () => {
    if (!pending) return;
    const step = pending;
    startedRef.current = true;
    setPending(null);
    void run(step);
  };

  return (
    <>
      <ToolCard
        icon={TestTubeIcon}
        group="SIMGOS"
        groupIcon={DatabaseIcon}
        title="Bangun Specimen & ImagingStudy"
        description="Untuk ServiceRequest lab / radiologi yang sudah terkirim tetapi Specimen atau ImagingStudy-nya belum dibuat SIMGOS: setel ulang penanda kirim agar pemicu membangunnya, dan sisipkan Specimen untuk order lab tanpa petugas. Tanpa Satu Sehat; aman diulang. Kiriman ServiceRequest baru sudah memicunya otomatis."
        progress={running ? "Memproses…" : null}
        outcome={outcome.build}
        primary={{ label: "Uji 1 baris", onClick: () => ask("pilot") }}
        secondary={pilotDone ? { label: "Jalankan semua sisanya", onClick: () => ask("all") } : null}
        lockReason={lockReason}
        running={running === "build"}
        buttonRef={(el) => {
          buttonRef.current = el;
        }}
      >
        <LabChain />
      </ToolCard>

      <AlertDialog open={pending !== null} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent
          className="data-[size=default]:sm:max-w-md"
          onCloseAutoFocus={(e) => {
            if (startedRef.current && buttonRef.current) {
              startedRef.current = false;
              e.preventDefault();
              buttonRef.current.focus({ preventScroll: true });
              return;
            }
            returnFocus.onCloseAutoFocus(e);
          }}
        >
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-warning-muted text-warning">
              <TestTubeIcon aria-hidden />
            </AlertDialogMedia>
            <AlertDialogTitle>
              {pending === "all" ? "Bangun semua sisanya?" : "Uji bangun 1 baris dulu?"}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-left">
                <p>
                  {pending === "all"
                    ? "Semua ServiceRequest terkirim yang belum punya Specimen / ImagingStudy diproses sekaligus."
                    : "Satu ServiceRequest terbaru yang belum punya Specimen / ImagingStudy diproses. Periksa hasilnya sebelum menjalankan semua."}
                </p>
                <ul className="list-disc space-y-1 pl-4 text-xs">
                  <li>Menulis ke SIMGOS (tulis-balik yang sudah disetujui); tanpa Satu Sehat.</li>
                  <li>Specimen yang terbentuk muncul di halaman Specimen, siap dikirim.</li>
                  <li>Satu permintaan; hasilnya tampil di kartu alat.</li>
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="sm">Batal</AlertDialogCancel>
            <AlertDialogAction size="sm" onClick={confirm}>
              {pending === "all" ? "Ya, jalankan semua" : "Ya, uji 1 dulu"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

const CHAIN: readonly { label: string; hint: string; href: string | null; icon: LucideIcon }[] = [
  { label: "ServiceRequest", hint: "dikirim di sini", href: null, icon: ClipboardPlusIcon },
  { label: "Specimen", hint: "dibangun pemicu", href: "/specimen", icon: TestTubeIcon },
  { label: "Observation", hint: "hasil lab", href: "/observation", icon: MicroscopeIcon },
  { label: "DiagnosticReport", hint: "laporan lab", href: "/diagnostic-report", icon: FileChartColumnIcon },
];

/** Rantai lab: tiap tahap dibangun SIMGOS setelah tahap sebelumnya terkirim. */
function LabChain() {
  return (
    <div className="space-y-1.5 pl-9.5">
      <p className="text-xs text-muted-foreground">
        Rantai lab — tiap tahap dibangun SIMGOS setelah tahap sebelumnya terkirim:
      </p>
      <ol aria-label="Rantai lab" className="flex flex-wrap items-center gap-1.5">
        {CHAIN.map((s, i) => {
          const Icon = s.icon;
          const body = (
            <>
              <Icon aria-hidden className="size-3.5 shrink-0" />
              <span className="font-medium">{s.label}</span>
              <span className="text-muted-foreground">· {s.hint}</span>
            </>
          );
          return (
            <li key={s.label} className="flex items-center gap-1.5">
              {s.href ? (
                <Link
                  href={s.href}
                  className="inline-flex items-center gap-1.5 rounded-md bg-muted/60 px-2 py-1 text-xs text-foreground underline-offset-2 outline-hidden hover:bg-accent hover:text-accent-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/80 dark:bg-input/30"
                >
                  {body}
                </Link>
              ) : (
                <span
                  aria-current="page"
                  className={cn("inline-flex items-center gap-1.5 rounded-md bg-accent px-2 py-1 text-xs text-accent-foreground")}
                >
                  {body}
                </span>
              )}
              {i < CHAIN.length - 1 && <ArrowRightIcon aria-hidden className="size-3 text-muted-foreground" />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
