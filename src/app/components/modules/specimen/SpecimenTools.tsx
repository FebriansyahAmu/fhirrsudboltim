"use client";

import { useRef, useState } from "react";
import { DatabaseIcon, LinkIcon, MicroscopeIcon, type LucideIcon } from "lucide-react";
import { LabChain } from "@/app/components/modules/lab/LabChain";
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

const fmt = (n: number) => n.toLocaleString("id-ID");

type Tool = "link" | "observe";
type Step = "once" | "pilot" | "all";

interface Pending {
  tool: Tool;
  step: Step;
}

interface DialogCopy {
  icon: LucideIcon;
  title: string;
  lead: string;
  points: string[];
  action: string;
}

function dialogCopy({ tool, step }: Pending): DialogCopy {
  if (tool === "link") {
    return {
      icon: LinkIcon,
      title: "Tautkan Specimen ke ServiceRequest?",
      lead: "Untuk Specimen yang ServiceRequest-nya sudah terkirim tetapi belum merujuknya, id ServiceRequest disalin ke Specimen. Semua baris diproses sekaligus.",
      points: [
        "Menulis kolom request di SIMGOS (tulis-balik yang sudah disetujui); tanpa Satu Sehat.",
        "Hanya id berformat UUID; baris yang sudah tertaut tidak disentuh.",
        "Baris \"Menunggu ServiceRequest\" yang tertaut menjadi siap dikirim.",
      ],
      action: "Ya, tautkan",
    };
  }
  return {
    icon: MicroscopeIcon,
    title: step === "all" ? "Bangun semua sisanya?" : "Uji bangun 1 Observation dulu?",
    lead:
      step === "all"
        ? "Semua Specimen terkirim yang Observation hasil lab-nya belum dibangun diproses sekaligus."
        : "Satu Specimen terbaru yang Observation hasil lab-nya belum dibangun diproses. Periksa hasilnya sebelum menjalankan semua.",
    points: [
      "Menyetel ulang penanda kirim di SIMGOS agar pemicu membangun Observation; tanpa Satu Sehat.",
      "Observation yang terbentuk muncul di halaman Observation (jenis Lab), siap dikirim.",
      "Satu permintaan; hasilnya tampil di kartu alat.",
    ],
    action: step === "all" ? "Ya, jalankan semua" : "Ya, uji 1 dulu",
  };
}

/**
 * Alat Specimen (endpoint sama dengan panel lama `/api/ihs/specimen/reconcile`):
 * - Tautkan ServiceRequest: salin id SR terkirim → `specimen.request` (sekali jalan);
 * - Bangun Observation: `action: "trigger"` — flip `send=0` pada Specimen
 *   terkirim yang nyangkut → pemicu SIMGOS membangun Observation lab. Uji 1 → sisanya.
 */
export function SpecimenTools({ module, loading, sendBusy, setBusy, reload }: SyncToolsProps) {
  const { running, outcome, begin, end, report } = useToolRunner<Tool>(setBusy);
  // `pending` tetap terisi selama animasi tutup agar isi dialog tidak kosong.
  const [pending, setPending] = useState<Pending | null>(null);
  const [open, setOpen] = useState(false);
  const [pilotDone, setPilotDone] = useState(false);
  const returnFocus = useReturnFocus();
  const buttons = useRef<Partial<Record<Tool, HTMLButtonElement | null>>>({});
  const started = useRef<Tool | null>(null);

  const lockReason = sendBusy
    ? "Kirim antrian / Auto kirim sedang berjalan"
    : running
      ? "Alat sedang berjalan"
      : loading
        ? "Memuat data…"
        : null;

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch(`/api/ihs/${encodeURIComponent(module)}/reconcile`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as { updated?: number; error?: string };
    return { ok: res.ok, updated: Number(json.updated ?? 0), error: json.error };
  };

  const run = async ({ tool, step }: Pending) => {
    begin(tool);
    try {
      if (tool === "link") {
        const r = await post({});
        if (!r.ok) return report("link", { tone: "fail", text: r.error ?? "Permintaan ditolak server." });
        report("link", {
          tone: "ok",
          text:
            r.updated > 0
              ? `${fmt(r.updated)} Specimen ditautkan ke ServiceRequest-nya — siap dikirim.`
              : "Sudah tertaut semua — tidak ada Specimen yang perlu disesuaikan.",
        });
        return;
      }
      const r = await post(step === "pilot" ? { action: "trigger", limit: 1 } : { action: "trigger" });
      if (!r.ok) return report("observe", { tone: "fail", text: r.error ?? "Permintaan ditolak server." });
      setPilotDone(step === "pilot" && r.updated > 0);
      report("observe", {
        tone: "ok",
        text:
          r.updated > 0
            ? `${fmt(r.updated)} Observation dibangun${step === "pilot" ? " (uji). Periksa di halaman Observation, lalu jalankan semua sisanya." : "."}`
            : "Tidak ada yang perlu dibangun — semua Specimen terkirim sudah memicu Observation-nya.",
      });
    } catch {
      report(tool, { tone: "fail", text: "Gagal menghubungi server." });
    } finally {
      end();
      await reload();
    }
  };

  const ask = (p: Pending) => {
    if (lockReason) return;
    returnFocus.capture();
    setPending(p);
    setOpen(true);
  };

  const confirm = () => {
    if (!pending || !open) return;
    const p = pending;
    started.current = p.tool;
    setOpen(false);
    void run(p);
  };

  const copy = pending ? dialogCopy(pending) : null;
  const DialogIcon = copy?.icon;

  return (
    <>
      <div className="grid gap-2 @3xl/sync:grid-cols-2">
        <ToolCard
          icon={LinkIcon}
          group="SIMGOS"
          groupIcon={DatabaseIcon}
          title="Tautkan ServiceRequest"
          description="Specimen wajib merujuk ServiceRequest yang sudah terkirim. Bila ServiceRequest terkirim setelah Specimen dibuat, salin id-nya ke Specimen agar baris tidak lagi menunggu. Sekali jalan untuk semua baris; aman diulang."
          progress={running === "link" ? "Menautkan…" : null}
          outcome={outcome.link}
          primary={{ label: "Tautkan", onClick: () => ask({ tool: "link", step: "once" }) }}
          lockReason={lockReason}
          running={running === "link"}
          buttonRef={(el) => {
            buttons.current.link = el;
          }}
        />
        <ToolCard
          icon={MicroscopeIcon}
          group="SIMGOS"
          groupIcon={DatabaseIcon}
          title="Bangun Observation"
          description="Untuk Specimen terkirim yang Observation hasil lab-nya belum dibuat SIMGOS: setel ulang penanda kirim agar pemicu membangunnya. Kiriman Specimen baru sudah memicunya otomatis; alat ini untuk tunggakan."
          progress={running === "observe" ? "Memproses…" : null}
          outcome={outcome.observe}
          primary={{ label: "Uji 1 baris", onClick: () => ask({ tool: "observe", step: "pilot" }) }}
          secondary={pilotDone ? { label: "Jalankan semua sisanya", onClick: () => ask({ tool: "observe", step: "all" }) } : null}
          lockReason={lockReason}
          running={running === "observe"}
          buttonRef={(el) => {
            buttons.current.observe = el;
          }}
        />
      </div>
      <LabChain current="Specimen" className="space-y-1.5 px-1" />

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent
          className="data-[size=default]:sm:max-w-md"
          onCloseAutoFocus={(e) => {
            const el = started.current ? buttons.current[started.current] : null;
            if (el) {
              started.current = null;
              e.preventDefault();
              el.focus({ preventScroll: true });
              return;
            }
            returnFocus.onCloseAutoFocus(e);
          }}
        >
          {copy && DialogIcon && (
            <>
              <AlertDialogHeader>
                <AlertDialogMedia className="bg-warning-muted text-warning">
                  <DialogIcon aria-hidden />
                </AlertDialogMedia>
                <AlertDialogTitle>{copy.title}</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2 text-left">
                    <p>{copy.lead}</p>
                    <ul className="list-disc space-y-1 pl-4 text-xs">
                      {copy.points.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel size="sm">Batal</AlertDialogCancel>
                <AlertDialogAction size="sm" onClick={confirm}>
                  {copy.action}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
