"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BedIcon,
  CircleCheckIcon,
  ClipboardCheckIcon,
  DatabaseIcon,
  HospitalIcon,
  PackageCheckIcon,
  ReceiptTextIcon,
  RefreshCwIcon,
  ScanSearchIcon,
  SendIcon,
  ShieldAlertIcon,
  UserRoundXIcon,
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
interface QrCheck {
  total: number;
  sent: number;
  ready: number;
  refreshable: number;
  waitingEncounter: number;
  noSubject: string[];
  noSubjectCount: number;
  noAuthor: string[];
  noAuthorCount: number;
  allergyMismatch: string[];
  allergyMismatchCount: number;
}

const FLOW: readonly ChainStage[] = [
  { label: "MedicationRequest", hint: "resep", href: "/medication-request", icon: ReceiptTextIcon },
  { label: "Pengkajian resep", hint: "QuestionnaireResponse", href: "/questionnaire-response", icon: ClipboardCheckIcon },
  { label: "MedicationDispense", hint: "penyerahan obat", href: "/medication-dispense", icon: PackageCheckIcon },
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
 * Alat QuestionnaireResponse:
 * - Periksa pengkajian (BACA saja, `action: "check"`, otomatis saat dibuka):
 *   siap kirim, referensi basi, menunggu Encounter, ranap tanpa subject,
 *   tanpa apoteker, jawaban alergi yang tidak cocok dengan catatan resep;
 * - Segarkan referensi: UPDATE `send = 1` terkunci → trigger SIMGOS mengisi
 *   ulang subject / encounter / author / source. Uji 1 → semua sisanya.
 */
export function QuestionnaireResponseTools({ module, loading, sendBusy, setBusy, reload, openPayload }: SyncToolsProps) {
  const { running, outcome, begin, end, report } = useToolRunner<"refresh">(setBusy);
  const [check, setCheck] = useState<QrCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkOutcome, setCheckOutcome] = useState<ToolOutcome | undefined>();
  // `pending` tetap terisi selama animasi tutup agar isi dialog tidak kosong.
  const [pending, setPending] = useState<Step | null>(null);
  const [open, setOpen] = useState(false);
  const [pilotDone, setPilotDone] = useState(false);
  const returnFocus = useReturnFocus();
  const refreshButton = useRef<HTMLButtonElement | null>(null);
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
      const c = r.json as unknown as QrCheck;
      setCheck(c);
      const pending = c.total - c.sent;
      setCheckOutcome(
        c.refreshable > 0
          ? {
              tone: "warn",
              text: `${fmt(c.refreshable)} pengkajian bisa dilengkapi dengan Segarkan referensi · ${fmt(c.sent)} dari ${fmt(c.total)} terkirim.`,
            }
          : pending === 0
            ? { tone: "ok", text: `Semua ${fmt(c.total)} pengkajian sudah terkirim.` }
            : {
                tone: "ok",
                text: `Tidak ada referensi basi · ${fmt(c.ready)} siap dikirim, ${fmt(c.sent)} dari ${fmt(c.total)} terkirim.`,
              },
      );
    } catch {
      setCheckOutcome({ tone: "fail", text: "Gagal menghubungi server." });
    } finally {
      setChecking(false);
    }
  }, [module]);

  // Pemeriksaan baca-saja (satu kueri agregat) → langsung dijalankan sekali.
  useEffect(() => {
    void runCheck();
  }, [runCheck]);

  const run = async (step: Step) => {
    begin("refresh");
    try {
      const r = await postReconcile(module, step === "pilot" ? { limit: 1 } : {});
      if (!r.ok) return report("refresh", { tone: "fail", text: r.error ?? "Permintaan ditolak server." });
      const updated = Number(r.json.updated ?? 0);
      setPilotDone(step === "pilot" && updated > 0);
      report("refresh", {
        tone: "ok",
        text:
          updated > 0
            ? `${fmt(updated)} pengkajian disegarkan${step === "pilot" ? " (uji). Periksa barisnya di tabel, lalu jalankan semua sisanya." : " — siap dikirim lewat Kirim antrian."}`
            : "Tidak ada yang perlu disegarkan — referensi yang bisa dibentuk sudah lengkap.",
      });
    } catch {
      report("refresh", { tone: "fail", text: "Gagal menghubungi server." });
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
          title="Periksa pengkajian"
          description="Cek kesiapan kirim: referensi yang basi, kunjungan yang Encounter-nya belum terkirim, apoteker kosong, dan jawaban alergi yang tidak cocok dengan catatan resep. Tidak menulis apa pun."
          progress={checking ? "Memeriksa…" : null}
          outcome={checking ? undefined : checkOutcome}
          primary={{ label: check ? "Periksa ulang" : "Periksa", onClick: () => void runCheck() }}
          lockReason={running ? "Alat sedang berjalan" : null}
          running={checking}
          buttonRef={() => {}}
        >
          {check && <CheckList check={check} openPayload={openPayload} />}
        </ToolCard>
        <ToolCard
          icon={RefreshCwIcon}
          group="SIMGOS"
          groupIcon={DatabaseIcon}
          title="Segarkan referensi"
          description="SIMGOS mengisi pasien, Encounter, apoteker, dan source hanya saat pengkajian dibuat — yang dibuat sebelum Encounter-nya terkirim tetap kosong dan ditolak. Alat ini menandai ulang barisnya (send = 1) sehingga trigger SIMGOS mengisinya kembali; aman diulang."
          progress={running === "refresh" ? "Menyegarkan…" : null}
          outcome={outcome.refresh}
          primary={{ label: "Uji 1 baris", onClick: () => ask("pilot") }}
          secondary={pilotDone ? { label: "Jalankan semua sisanya", onClick: () => ask("all") } : null}
          lockReason={lockReason}
          running={running === "refresh"}
          buttonRef={(el) => {
            refreshButton.current = el;
          }}
        />
      </div>
      <StageChain
        stages={FLOW}
        current="Pengkajian resep"
        label="Alur farmasi"
        lead="Alur farmasi — resep dikaji apoteker sebelum obat diserahkan:"
        className="space-y-1.5 px-1"
      />

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent
          className="data-[size=default]:sm:max-w-md"
          onCloseAutoFocus={(e) => {
            if (started.current && refreshButton.current) {
              started.current = false;
              e.preventDefault();
              refreshButton.current.focus({ preventScroll: true });
              return;
            }
            returnFocus.onCloseAutoFocus(e);
          }}
        >
          {pending && (
            <>
              <AlertDialogHeader>
                <AlertDialogMedia className="bg-warning-muted text-warning">
                  <RefreshCwIcon aria-hidden />
                </AlertDialogMedia>
                <AlertDialogTitle>
                  {pending === "all" ? "Segarkan semua sisanya?" : "Uji segarkan 1 pengkajian dulu?"}
                </AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2 text-left">
                    <p>
                      {pending === "all"
                        ? `Semua pengkajian belum terkirim yang referensinya sudah bisa dibentuk diproses${check ? ` (±${fmt(check.refreshable)})` : ""}, per 500 baris.`
                        : "Satu pengkajian terbaru yang referensinya basi diproses. Periksa barisnya sebelum menjalankan semua."}
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs">
                      <li>Menulis ke SIMGOS: hanya kolom send = 1 (tulisan yang sudah disetujui); tanpa Satu Sehat.</li>
                      <li>Trigger SIMGOS mengisi ulang pasien, Encounter, apoteker, dan source; jawaban tidak berubah.</li>
                      <li>Hanya baris yang Encounter dan pasiennya sudah terkirim; yang masih kosong otomatis kembali tertahan.</li>
                    </ul>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel size="sm">Batal</AlertDialogCancel>
                <AlertDialogAction size="sm" onClick={confirm}>
                  {pending === "all" ? "Ya, segarkan semua" : "Ya, uji 1 dulu"}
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
function CheckList({ check, openPayload }: { check: QrCheck; openPayload: (key: string) => void }) {
  return (
    <ul aria-label="Hasil periksa pengkajian" className="space-y-1.5 pl-9.5">
      <CheckItem
        icon={check.refreshable ? RefreshCwIcon : CircleCheckIcon}
        tone={check.refreshable ? "warn" : "ok"}
        count={check.refreshable}
        label="referensi basi"
        hint={
          check.refreshable
            ? "Encounter & pasiennya sudah terkirim, tetapi baris ini belum diperbarui — jalankan Segarkan referensi."
            : "Tidak ada pengkajian yang referensinya tertinggal."
        }
      />
      <CheckItem
        icon={check.ready ? SendIcon : CircleCheckIcon}
        tone={check.ready ? "info" : "ok"}
        count={check.ready}
        label="siap dikirim"
        hint={check.ready ? "Referensi lengkap — kirim lewat Kirim antrian atau Auto kirim." : "Tidak ada yang menunggu dikirim."}
      />
      <CheckItem
        icon={check.waitingEncounter ? HospitalIcon : CircleCheckIcon}
        tone={check.waitingEncounter ? "info" : "ok"}
        count={check.waitingEncounter}
        label="menunggu Encounter"
        hint={
          check.waitingEncounter ? (
            <>
              Encounter kunjungannya (atau pasiennya) belum terkirim.{" "}
              <Link href="/encounter" className={CHECK_LINK_CLASS}>
                Buka Encounter
              </Link>
            </>
          ) : (
            "Semua kunjungan asal resep sudah punya Encounter terkirim."
          )
        }
      />
      <CheckItem
        icon={check.noSubjectCount ? BedIcon : CircleCheckIcon}
        tone={check.noSubjectCount ? "fail" : "ok"}
        count={check.noSubjectCount}
        label="kunjungan tanpa pasien"
        hint={
          check.noSubjectCount
            ? "Encounter-nya ada, tetapi SIMGOS tidak menemukan pasien di kunjungan ini (umumnya rawat inap yang digabung ke Encounter IGD) — tidak bisa diperbaiki di sini."
            : "Setiap kunjungan dengan Encounter punya pasien."
        }
        keys={check.noSubject}
        total={check.noSubjectCount}
        keyLabel="No. resep"
        openPayload={openPayload}
      />
      <CheckItem
        icon={check.noAuthorCount ? UserRoundXIcon : CircleCheckIcon}
        tone={check.noAuthorCount ? "warn" : "ok"}
        count={check.noAuthorCount}
        label="tanpa apoteker"
        hint={
          check.noAuthorCount
            ? "Petugas penerima resep belum terpetakan ke Practitioner — kiriman ditolak (author wajib)."
            : "Semua pengkajian siap punya apoteker."
        }
        keys={check.noAuthor}
        total={check.noAuthorCount}
        keyLabel="No. resep"
        openPayload={openPayload}
      />
      <CheckItem
        icon={check.allergyMismatchCount ? ShieldAlertIcon : CircleCheckIcon}
        tone={check.allergyMismatchCount ? "warn" : "ok"}
        count={check.allergyMismatchCount}
        label="jawaban alergi tak cocok"
        hint={
          check.allergyMismatchCount
            ? "Jawaban 3.3 (alergi/ROTD) berbeda dengan catatan alergi resep — mis. “Ada” padahal catatannya “-”, “tidak ada”, atau “disangkal”. SIMGOS menganggap teks apa pun sebagai alergi."
            : "Jawaban alergi sesuai catatan resep."
        }
        keys={check.allergyMismatch}
        total={check.allergyMismatchCount}
        keyLabel="No. resep"
        openPayload={openPayload}
      />
    </ul>
  );
}
