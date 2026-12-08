"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CircleCheckIcon,
  DatabaseIcon,
  FolderHeartIcon,
  FolderPlusIcon,
  HospitalIcon,
  ScanSearchIcon,
  StethoscopeIcon,
  TriangleAlertIcon,
  UserRoundXIcon,
  CopyXIcon,
} from "lucide-react";
import { StageChain, type ChainStage } from "@/app/components/modules/StageChain";
import { useReturnFocus } from "@/app/components/common/use-return-focus";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import { CHECK_LINK_CLASS, CheckItem } from "@/app/components/sync/CheckItem";
import { ToolCard, type ToolOutcome } from "@/app/components/sync/ToolCard";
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

/** Respons `action: "check"` (baca saja). */
interface EpisodeCheck {
  backlog: number;
  noPatient: number[];
  duplicates: number[];
  encounterPending: number;
  total: number;
  sent: number;
}

const FLOW: readonly ChainStage[] = [
  { label: "Condition", hint: "diagnosis utama kanker", href: "/condition", icon: StethoscopeIcon },
  { label: "EpisodeOfCare", hint: "episode", href: "/episode-of-care", icon: FolderHeartIcon },
  { label: "Encounter", hint: "merujuk episode", href: "/encounter", icon: HospitalIcon },
];

type Step = "pilot" | "all";

async function postReconcile(module: string, body: Record<string, unknown>) {
  const res = await fetch(`/api/ihs/${encodeURIComponent(module)}/reconcile`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, json, error: typeof json.error === "string" ? json.error : undefined };
}

/**
 * Alat EpisodeOfCare:
 * - Periksa episode (BACA saja, `action: "check"`, otomatis saat dibuka):
 *   tunggakan Condition tanpa episode, baris tanpa pasien, duplikat aktif, dan
 *   Encounter yang belum merujuk episode terkirim;
 * - Bangun EpisodeOfCare: CALL proc `episodeOfCare` untuk Condition dx-utama
 *   kanker terkirim yang belum punya episode. Uji 1 → semua sisanya.
 */
export function EpisodeOfCareTools({ module, loading, sendBusy, setBusy, reload, openPayload }: SyncToolsProps) {
  const { running, outcome, begin, end, report } = useToolRunner<"build">(setBusy);
  const [check, setCheck] = useState<EpisodeCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkOutcome, setCheckOutcome] = useState<ToolOutcome | undefined>();
  // `pending` tetap terisi selama animasi tutup agar isi dialog tidak kosong.
  const [pending, setPending] = useState<Step | null>(null);
  const [open, setOpen] = useState(false);
  const [pilotDone, setPilotDone] = useState(false);
  const returnFocus = useReturnFocus();
  const buildButton = useRef<HTMLButtonElement | null>(null);
  const checkButton = useRef<HTMLButtonElement | null>(null);
  const started = useRef(false);

  const lockReason = sendBusy
    ? "Kirim antrian / Auto kirim sedang berjalan"
    : running
      ? "Alat sedang berjalan"
      : loading
        ? "Memuat data…"
        : null;

  const runCheck = useCallback(async () => {
    setChecking(true);
    setCheckOutcome(undefined);
    try {
      const r = await postReconcile(module, { action: "check" });
      if (!r.ok) {
        setCheckOutcome({ tone: "fail", text: r.error ?? "Permintaan ditolak server." });
        return;
      }
      const c = r.json as unknown as EpisodeCheck;
      setCheck(c);
      const issues = c.backlog + c.noPatient.length + c.duplicates.length + c.encounterPending;
      setCheckOutcome(
        issues === 0
          ? { tone: "ok", text: `Semua beres — ${fmt(c.sent)} dari ${fmt(c.total)} episode terkirim, tanpa tunggakan.` }
          : { tone: "warn", text: `${fmt(issues)} hal perlu perhatian · ${fmt(c.sent)} dari ${fmt(c.total)} episode terkirim.` },
      );
    } catch {
      setCheckOutcome({ tone: "fail", text: "Gagal menghubungi server." });
    } finally {
      setChecking(false);
    }
  }, [module]);

  // Pemeriksaan baca-saja yang ringan → langsung dijalankan sekali.
  useEffect(() => {
    void runCheck();
  }, [runCheck]);

  const run = async (step: Step) => {
    begin("build");
    try {
      const r = await postReconcile(module, step === "pilot" ? { limit: 1 } : {});
      if (!r.ok) return report("build", { tone: "fail", text: r.error ?? "Permintaan ditolak server." });
      const updated = Number(r.json.updated ?? 0);
      setPilotDone(step === "pilot" && updated > 0);
      report("build", {
        tone: "ok",
        text:
          updated > 0
            ? `${fmt(updated)} EpisodeOfCare dibangun${step === "pilot" ? " (uji). Periksa barisnya di tabel, lalu jalankan semua sisanya." : " — siap dikirim."}`
            : "Tidak ada yang perlu dibangun — semua diagnosis utama kanker terkirim sudah punya episode.",
      });
    } catch {
      report("build", { tone: "fail", text: "Gagal menghubungi server." });
    } finally {
      end();
      await reload();
      void runCheck();
    }
  };

  const ask = (step: Step) => {
    if (lockReason) return;
    returnFocus.capture();
    setPending(step);
    setOpen(true);
  };

  const confirm = () => {
    if (!pending || !open) return;
    const step = pending;
    started.current = true;
    setOpen(false);
    void run(step);
  };

  return (
    <>
      <div className="grid gap-2 @3xl/sync:grid-cols-2">
        <ToolCard
          icon={ScanSearchIcon}
          group="Baca saja"
          groupIcon={DatabaseIcon}
          title="Periksa episode"
          description="Cek tunggakan dan hal yang membuat kiriman ditolak: diagnosis tanpa episode, episode tanpa pasien, duplikat aktif, dan Encounter yang belum merujuk episodenya. Tidak menulis apa pun."
          progress={checking ? "Memeriksa…" : null}
          outcome={checking ? undefined : checkOutcome}
          primary={{ label: check ? "Periksa ulang" : "Periksa", onClick: () => void runCheck() }}
          lockReason={running ? "Alat sedang berjalan" : null}
          running={checking}
          buttonRef={(el) => {
            checkButton.current = el;
          }}
        >
          {check && <CheckList check={check} openPayload={openPayload} />}
        </ToolCard>
        <ToolCard
          icon={FolderPlusIcon}
          group="SIMGOS"
          groupIcon={DatabaseIcon}
          title="Bangun EpisodeOfCare"
          description="Episode dibangun otomatis saat Condition diagnosis utama kanker terkirim. Alat ini untuk diagnosis terkirim yang episodenya belum terbentuk — memanggil prosedur SIMGOS yang sama; aman diulang."
          progress={running === "build" ? "Membangun…" : null}
          outcome={outcome.build}
          primary={{ label: "Uji 1 baris", onClick: () => ask("pilot") }}
          secondary={pilotDone ? { label: "Jalankan semua sisanya", onClick: () => ask("all") } : null}
          lockReason={lockReason}
          running={running === "build"}
          buttonRef={(el) => {
            buildButton.current = el;
          }}
        />
      </div>
      <StageChain
        stages={FLOW}
        current="EpisodeOfCare"
        label="Alur episode"
        lead="Alur episode — dibangun dari diagnosis utama kanker, lalu dirujuk Encounter kunjungannya:"
        className="space-y-1.5 px-1"
      />

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent
          className="data-[size=default]:sm:max-w-md"
          onCloseAutoFocus={(e) => {
            if (started.current && buildButton.current) {
              started.current = false;
              e.preventDefault();
              buildButton.current.focus({ preventScroll: true });
              return;
            }
            returnFocus.onCloseAutoFocus(e);
          }}
        >
          {pending && (
            <>
              <AlertDialogHeader>
                <AlertDialogMedia className="bg-warning-muted text-warning">
                  <FolderPlusIcon aria-hidden />
                </AlertDialogMedia>
                <AlertDialogTitle>
                  {pending === "all" ? "Bangun semua sisanya?" : "Uji bangun 1 EpisodeOfCare dulu?"}
                </AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2 text-left">
                    <p>
                      {pending === "all"
                        ? "Semua Condition diagnosis utama kanker yang sudah terkirim tetapi belum punya episode diproses sekaligus."
                        : "Satu Condition terbaru yang belum punya episode diproses. Periksa barisnya sebelum menjalankan semua."}
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs">
                      <li>Memanggil prosedur SIMGOS episodeOfCare (tulisan yang sudah disetujui); tanpa Satu Sehat.</li>
                      <li>Hanya diagnosis utama yang kodenya terpetakan ke episode kanker; yang sudah punya episode dilewati.</li>
                      <li>Episode baru muncul di tabel, siap dikirim.</li>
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
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Hasil periksa: satu baris per pemeriksaan — ikon bernada + hitungan + penjelasan. */
function CheckList({ check, openPayload }: { check: EpisodeCheck; openPayload: (key: string) => void }) {
  return (
    <ul aria-label="Hasil periksa episode" className="space-y-1.5 pl-9.5">
      <CheckItem
        icon={check.backlog ? FolderPlusIcon : CircleCheckIcon}
        tone={check.backlog ? "warn" : "ok"}
        count={check.backlog}
        label="diagnosis tanpa episode"
        hint={check.backlog ? "Jalankan Bangun EpisodeOfCare." : "Semua diagnosis utama kanker terkirim sudah punya episode."}
      />
      <CheckItem
        icon={check.duplicates.length ? CopyXIcon : CircleCheckIcon}
        tone={check.duplicates.length ? "fail" : "ok"}
        count={check.duplicates.length}
        label="duplikat aktif"
        hint={
          check.duplicates.length
            ? "Pasien sudah punya episode aktif sejenis yang terkirim — kiriman pasti ditolak. Jangan dikirim; tutup episode lama dulu bila memang episode baru."
            : "Tidak ada episode ganda untuk pasien yang sama."
        }
        keys={check.duplicates}
        keyLabel="Ref EOC"
        maxKeys={8}
        openPayload={openPayload}
      />
      <CheckItem
        icon={check.noPatient.length ? UserRoundXIcon : CircleCheckIcon}
        tone={check.noPatient.length ? "warn" : "ok"}
        count={check.noPatient.length}
        label="tanpa pasien"
        hint={
          check.noPatient.length
            ? "Encounter kunjungannya belum punya pasien (subject) — baris bertanda Menunggu Patient."
            : "Semua episode belum terkirim sudah punya pasien."
        }
        keys={check.noPatient}
        keyLabel="Ref EOC"
        maxKeys={8}
        openPayload={openPayload}
      />
      <CheckItem
        icon={check.encounterPending ? TriangleAlertIcon : CircleCheckIcon}
        tone={check.encounterPending ? "info" : "ok"}
        count={check.encounterPending}
        label="Encounter belum merujuk"
        hint={
          check.encounterPending ? (
            <>
              Episode sudah terkirim, tetapi Encounter-nya belum dikirim ulang dengan rujukan episode.{" "}
              <Link href="/encounter" className={CHECK_LINK_CLASS}>
                Buka Encounter
              </Link>
            </>
          ) : (
            "Semua Encounter sudah merujuk episodenya."
          )
        }
      />
    </ul>
  );
}
