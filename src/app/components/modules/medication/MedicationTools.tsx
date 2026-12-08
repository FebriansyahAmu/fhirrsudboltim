"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BarcodeIcon,
  CalendarRangeIcon,
  CircleCheckIcon,
  DatabaseIcon,
  FlaskConicalIcon,
  HammerIcon,
  HospitalIcon,
  LinkIcon,
  PackageCheckIcon,
  PillIcon,
  ReceiptTextIcon,
  ScanSearchIcon,
  SendIcon,
  type LucideIcon,
} from "lucide-react";
import { StageChain, type ChainStage } from "@/app/components/modules/StageChain";
import { useReturnFocus } from "@/app/components/common/use-return-focus";
import { CHECK_LINK_CLASS, CheckItem } from "@/app/components/sync/CheckItem";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import { ToolCard, rangeLabelOf, type ToolOutcome } from "@/app/components/sync/ToolCard";
import { useToolRunner } from "@/app/components/sync/use-tool-runner";
import { planMedBuildWindows, windowLabel, ymdShort } from "@/app/lib/ihs/medication-build-plan";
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

/** Respons `action: "check"` (baca saja) — lihat lib/dal/medication-check. */
interface MedicationCheck {
  total: number;
  sent: number;
  unsentResep: number;
  unsentPenyerahan: number;
  ready: number;
  noKfa: string[];
  noKfaCount: number;
  noKfaNames: { name: string; count: number }[];
  noIngredientCount: number;
  waitingEncounter: number;
  requestPending: number;
  dispenseAuthFillable: number;
}

const FLOW: readonly ChainStage[] = [
  { label: "Encounter", hint: "kunjungan", href: "/encounter", icon: HospitalIcon },
  { label: "Medication", hint: "obat", href: "/medication", icon: PillIcon },
  { label: "MedicationRequest", hint: "resep", href: "/medication-request", icon: ReceiptTextIcon },
  { label: "MedicationDispense", hint: "penyerahan", href: "/medication-dispense", icon: PackageCheckIcon },
];

type ToolId = "reconcile" | "build";
type Step = "pilot" | "all";

async function postReconcile(module: string, body: Record<string, unknown>) {
  const res = await fetch(`/api/ihs/${encodeURIComponent(module)}/reconcile`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, json, error: typeof json.error === "string" ? json.error : undefined };
}

interface BuildTotals {
  resep: number;
  penyerahan: number;
  waiting: number;
  remaining: number;
  windows: number;
  errors: string[];
  stopped: boolean;
}

/** Satu sisi hasil bangun per jenis (`resep` / `penyerahan`) dari server. */
type BuildKind = { created?: number; waiting?: number; remaining?: number; error?: string };

/**
 * Alat Medication:
 * - Periksa obat (BACA saja, `action: "check"`, otomatis saat dibuka);
 * - Sesuaikan resep: flip send=0 resep terkirim (→ trigger membuat
 *   MedicationRequest), rapikan referensi obat, tautkan authorizingPrescription
 *   penyerahan. Tulisan tersanksi yang sudah ada; uji 1 → semua;
 * - Bangun Medication: CALL proc SIMGOS per jendela 2 hari dari rentang
 *   saringan tanggal panel (tulis ke-8). Uji 1 jendela → semua, bisa dihentikan.
 */
export function MedicationTools({ module, query, loading, sendBusy, setBusy, reload, openPayload }: SyncToolsProps) {
  const { running, stopping, outcome, stopRef, begin, end, stop, report, countdown, waitText } =
    useToolRunner<ToolId>(setBusy);
  const [check, setCheck] = useState<MedicationCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkOutcome, setCheckOutcome] = useState<ToolOutcome | undefined>();
  const [progress, setProgress] = useState<string | null>(null);
  const [pilotDone, setPilotDone] = useState<Record<ToolId, boolean>>({ reconcile: false, build: false });
  // `pending` tetap terisi selama animasi tutup agar isi dialog tidak kosong.
  const [pending, setPending] = useState<{ tool: ToolId; step: Step } | null>(null);
  const [open, setOpen] = useState(false);
  const returnFocus = useReturnFocus();
  const buttons = useRef<Partial<Record<ToolId, HTMLButtonElement | null>>>({});
  const started = useRef<ToolId | null>(null);

  const rangeFrom = query.from ?? query.to;
  const rangeTo = query.to ?? query.from;
  const rangeLabel = rangeLabelOf(query.from, query.to);
  const plan = rangeFrom && rangeTo ? planMedBuildWindows(rangeFrom, rangeTo) : null;
  // Pilot dihitung per rentang — ganti rentang → uji lagi.
  const [pilotRange, setPilotRange] = useState<string | null>(null);
  const buildPilotReady = pilotDone.build && pilotRange === rangeLabel;

  const lockReason = sendBusy
    ? "Kirim antrian / Auto kirim sedang berjalan"
    : running
      ? "Alat sedang berjalan"
      : loading
        ? "Memuat data…"
        : null;
  const buildLock =
    lockReason ??
    (!plan
      ? "Pilih rentang tanggal di saringan panel dulu"
      : plan.windows.length === 0
        ? `Rentang terlalu baru — maks s/d ${ymdShort(plan.cap)}; kemarin & hari ini dibangun SIMGOS sendiri`
        : null);

  const runCheck = useCallback(async () => {
    setChecking(true);
    setCheckOutcome(undefined);
    try {
      const r = await postReconcile(module, { action: "check" });
      if (!r.ok) {
        setCheckOutcome({ tone: "fail", text: r.error ?? "Permintaan ditolak server." });
        return;
      }
      const c = r.json as unknown as MedicationCheck;
      setCheck(c);
      const unsent = c.total - c.sent;
      const fixable = c.requestPending + c.dispenseAuthFillable;
      setCheckOutcome(
        unsent === 0 && fixable === 0
          ? { tone: "ok", text: `Semua ${fmt(c.total)} obat sudah terkirim.` }
          : c.noKfaCount > 0 || fixable > 0
            ? {
                tone: "warn",
                text: `${fmt(c.ready)} siap dikirim · ${fmt(c.noKfaCount)} tanpa KFA${fixable > 0 ? ` · ${fmt(fixable)} bisa disesuaikan` : ""} · ${fmt(c.sent)} dari ${fmt(c.total)} terkirim.`,
              }
            : { tone: "ok", text: `${fmt(c.ready)} siap dikirim · ${fmt(c.sent)} dari ${fmt(c.total)} terkirim.` },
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

  const runReconcile = async (step: Step) => {
    begin("reconcile");
    try {
      const r = await postReconcile(module, step === "pilot" ? { limit: 1 } : {});
      if (!r.ok) return report("reconcile", { tone: "fail", text: r.error ?? "Permintaan ditolak server." });
      const made = Number(r.json.updated ?? 0);
      const refs = Number(r.json.refsUpdated ?? 0);
      const auth = Number(r.json.dispenseAuthUpdated ?? 0);
      setPilotDone((p) => ({ ...p, reconcile: step === "pilot" && made > 0 }));
      const parts = [
        made > 0 && `${fmt(made)} MedicationRequest dibuat${step === "pilot" ? " (uji)" : ""}`,
        refs > 0 && `${fmt(refs)} rujukan obat dirapikan`,
        auth > 0 && `${fmt(auth)} penyerahan ditautkan ke resepnya`,
      ].filter(Boolean);
      report("reconcile", {
        tone: "ok",
        text:
          parts.length > 0
            ? `${parts.join(" · ")}.${step === "pilot" && made > 0 ? " Periksa di halaman MedicationRequest, lalu jalankan semua sisanya." : ""}`
            : "Tidak ada yang perlu disesuaikan — resep, rujukan obat, dan penyerahan sudah sesuai.",
      });
    } catch {
      report("reconcile", { tone: "fail", text: "Gagal menghubungi server." });
    } finally {
      end();
      await reload();
      void runCheck();
    }
  };

  const runBuild = async (step: Step) => {
    if (!plan || plan.windows.length === 0) return;
    const windows = step === "pilot" ? plan.windows.slice(0, 1) : plan.windows;
    const tot: BuildTotals = { resep: 0, penyerahan: 0, waiting: 0, remaining: 0, windows: 0, errors: [], stopped: false };
    begin("build");
    try {
      outer: for (let i = 0; i < windows.length; i++) {
        const d = windows[i];
        const label = windowLabel(d);
        // `partial` = batas waktu server → ulangi jendela yang sama (maks 6×).
        for (let attempt = 0, retries = 0; attempt < 6; ) {
          if (stopRef.current) {
            tot.stopped = true;
            break outer;
          }
          setProgress(`Jendela ${i + 1}/${windows.length} · ${label} · +${fmt(tot.resep)} resep, +${fmt(tot.penyerahan)} penyerahan`);
          const r = await postReconcile(module, { action: "build", date: d });
          if (r.status === 429 && retries < 5) {
            retries++;
            if (!(await countdown(3 * retries, "limit"))) {
              tot.stopped = true;
              break outer;
            }
            continue;
          }
          if (!r.ok) {
            tot.errors.push(`${label}: ${r.error ?? `HTTP ${r.status}`}`);
            break;
          }
          attempt++;
          const kinds = { resep: r.json.resep as BuildKind | undefined, penyerahan: r.json.penyerahan as BuildKind | undefined };
          tot.resep += Number(kinds.resep?.created ?? 0);
          tot.penyerahan += Number(kinds.penyerahan?.created ?? 0);
          for (const k of ["resep", "penyerahan"] as const) {
            if (kinds[k]?.error) tot.errors.push(`${label} ${k}: ${kinds[k]?.error}`);
          }
          if (!r.json.partial || attempt >= 6) {
            tot.waiting += Number(kinds.resep?.waiting ?? 0) + Number(kinds.penyerahan?.waiting ?? 0);
            tot.remaining += Number(kinds.resep?.remaining ?? 0) + Number(kinds.penyerahan?.remaining ?? 0);
            break;
          }
        }
        tot.windows++;
      }
      const ok = tot.errors.length === 0 && !tot.stopped;
      if (step === "pilot" && ok) {
        setPilotDone((p) => ({ ...p, build: true }));
        setPilotRange(rangeLabel);
      }
      const made = tot.resep + tot.penyerahan;
      const extra = [
        tot.waiting > 0 && `${fmt(tot.waiting)} menunggu Encounter`,
        tot.remaining > 0 && `${fmt(tot.remaining)} tertahan`,
        plan.clipped && `dipotong s/d ${ymdShort(plan.cap)}`,
      ].filter(Boolean);
      report("build", {
        tone: tot.errors.length > 0 ? "fail" : tot.stopped || tot.remaining > 0 ? "warn" : "ok",
        text: [
          made > 0
            ? `+${fmt(tot.resep)} resep, +${fmt(tot.penyerahan)} penyerahan dibangun`
            : "Tidak ada obat baru — semua resep di rentang ini sudah punya baris Medication",
          `(${fmt(tot.windows)} jendela${step === "pilot" ? ", uji" : ""}${tot.stopped ? ", dihentikan" : ""})`,
          extra.length > 0 ? `· ${extra.join(" · ")}` : "",
          tot.errors.length > 0 ? `· ${tot.errors.length} galat: ${tot.errors[0]}` : "",
        ]
          .filter(Boolean)
          .join(" "),
      });
    } catch {
      report("build", { tone: "fail", text: "Gagal menghubungi server." });
    } finally {
      setProgress(null);
      end();
      await reload();
      void runCheck();
    }
  };

  const ask = (tool: ToolId, step: Step) => {
    if (tool === "build" ? buildLock : lockReason) return;
    returnFocus.capture();
    setPending({ tool, step });
    setOpen(true);
  };

  const confirm = () => {
    if (!pending || !open) return;
    const { tool, step } = pending;
    started.current = tool;
    setOpen(false);
    void (tool === "build" ? runBuild(step) : runReconcile(step));
  };

  return (
    <>
      <div className="grid gap-2 @3xl/sync:grid-cols-2">
        <ToolCard
          icon={ScanSearchIcon}
          group="Baca saja"
          groupIcon={DatabaseIcon}
          title="Periksa obat"
          description="Cek kesiapan kirim: obat tanpa kode KFA, kunjungan yang Encounter-nya belum terkirim, resep terkirim yang MedicationRequest-nya belum dibuat, dan penyerahan yang bisa ditautkan ke resepnya. Tidak menulis apa pun."
          progress={checking ? "Memeriksa…" : null}
          outcome={checking ? undefined : checkOutcome}
          primary={{ label: check ? "Periksa ulang" : "Periksa", onClick: () => void runCheck() }}
          lockReason={running ? "Alat sedang berjalan" : null}
          running={checking}
          buttonRef={() => {}}
          className="@3xl/sync:col-span-2"
        >
          {check && <CheckList check={check} openPayload={openPayload} />}
        </ToolCard>
        <ToolCard
          icon={LinkIcon}
          group="SIMGOS"
          groupIcon={DatabaseIcon}
          title="Sesuaikan resep"
          description="Resep yang sudah terkirim tetapi MedicationRequest-nya belum dibuat SIMGOS: tandai send = 0 agar trigger membuatnya. Sekaligus merapikan rujukan obat di resep & penyerahan, dan menautkan penyerahan ke resep yang kini terkirim. Aman diulang."
          progress={running === "reconcile" ? "Menyesuaikan…" : null}
          outcome={outcome.reconcile}
          primary={{ label: "Uji 1 resep", onClick: () => ask("reconcile", "pilot") }}
          secondary={pilotDone.reconcile ? { label: "Jalankan semua sisanya", onClick: () => ask("reconcile", "all") } : null}
          lockReason={lockReason}
          running={running === "reconcile"}
          buttonRef={(el) => {
            buttons.current.reconcile = el;
          }}
        />
        <ToolCard
          icon={HammerIcon}
          group="SIMGOS"
          groupIcon={DatabaseIcon}
          title="Bangun Medication"
          description="SIMGOS hanya membangun obat untuk resep kemarin & hari ini, dan hanya bila Encounter-nya sudah terkirim — kirim Encounter yang terlambat membuat obatnya tak pernah dibuat. Alat ini menjalankan proc SIMGOS untuk rentang di saringan tanggal panel, per 2 hari."
          progress={running === "build" ? (waitText ?? progress ?? "Membangun…") : null}
          outcome={outcome.build}
          extra={<RangeLine label={rangeLabel} windows={plan?.windows.length ?? 0} clippedTo={plan?.clipped ? plan.cap : null} />}
          primary={{ label: "Uji 1 jendela", onClick: () => ask("build", "pilot") }}
          secondary={buildPilotReady ? { label: "Jalankan semua jendela", onClick: () => ask("build", "all") } : null}
          lockReason={buildLock}
          running={running === "build"}
          stopping={stopping}
          onStop={stop}
          buttonRef={(el) => {
            buttons.current.build = el;
          }}
        />
      </div>
      <StageChain
        stages={FLOW}
        current="Medication"
        label="Alur farmasi"
        lead="Alur farmasi — obat dibangun dari resep, lalu menjadi resep (Request) dan penyerahan (Dispense):"
        className="space-y-1.5 px-1"
      />

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent
          className="data-[size=default]:sm:max-w-md"
          onCloseAutoFocus={(e) => {
            const btn = started.current ? buttons.current[started.current] : null;
            if (btn) {
              started.current = null;
              e.preventDefault();
              btn.focus({ preventScroll: true });
              return;
            }
            returnFocus.onCloseAutoFocus(e);
          }}
        >
          {pending && (
            <ConfirmBody
              tool={pending.tool}
              step={pending.step}
              check={check}
              windows={pending.step === "pilot" ? 1 : (plan?.windows.length ?? 0)}
              firstWindow={plan?.windows[0] ?? null}
              rangeLabel={rangeLabel}
              onConfirm={confirm}
            />
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Rentang yang akan dibangun (dari saringan tanggal panel). */
function RangeLine({ label, windows, clippedTo }: { label: string; windows: number; clippedTo: string | null }) {
  return (
    <p className={cn("flex flex-wrap items-center gap-1.5 text-xs", label ? "text-foreground" : "text-muted-foreground")}>
      <CalendarRangeIcon aria-hidden className="size-3.5 text-muted-foreground" />
      {label ? (
        <>
          <span>
            Rentang <span className="font-medium tabular-nums">{label}</span>
          </span>
          <span className="text-muted-foreground tabular-nums">
            · {fmt(windows)} jendela{clippedTo ? ` · dipotong s/d ${ymdShort(clippedTo)}` : ""}
          </span>
        </>
      ) : (
        "Belum ada rentang — pilih tanggal di saringan panel (tombol Semua tanggal)."
      )}
    </p>
  );
}

function ConfirmBody({
  tool,
  step,
  check,
  windows,
  firstWindow,
  rangeLabel,
  onConfirm,
}: {
  tool: ToolId;
  step: Step;
  check: MedicationCheck | null;
  windows: number;
  firstWindow: string | null;
  rangeLabel: string;
  onConfirm: () => void;
}) {
  const Icon = tool === "build" ? HammerIcon : LinkIcon;
  const title =
    tool === "build"
      ? step === "all"
        ? `Bangun ${fmt(windows)} jendela?`
        : "Uji bangun 1 jendela dulu?"
      : step === "all"
        ? "Sesuaikan semua resep?"
        : "Uji sesuaikan 1 resep dulu?";
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogMedia className="bg-warning-muted text-warning">
          <Icon aria-hidden />
        </AlertDialogMedia>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription asChild>
          <div className="space-y-2 text-left">
            {tool === "build" ? (
              <>
                <p>
                  {step === "all"
                    ? `Semua jendela di rentang ${rangeLabel} diproses berurutan; bisa dihentikan kapan saja.`
                    : `Jendela pertama (${firstWindow ? windowLabel(firstWindow) : "—"}) diproses. Periksa barisnya di tabel sebelum menjalankan semua.`}
                </p>
                <ul className="list-disc space-y-1 pl-4 text-xs">
                  <li>Menulis ke SIMGOS: CALL proc SIMGOS sendiri (orderResepToMedication & pelayanaResepToMedication) — tulisan yang sudah disetujui; tanpa Satu Sehat.</li>
                  <li>Hanya resep yang Encounter-nya sudah terkirim; sisanya dihitung “menunggu Encounter”.</li>
                  <li>Aman diulang — obat yang sudah ada tidak dibuat dua kali.</li>
                </ul>
              </>
            ) : (
              <>
                <p>
                  {step === "all"
                    ? `Semua resep terkirim yang MedicationRequest-nya belum dibuat diproses${check ? ` (±${fmt(check.requestPending)})` : ""}.`
                    : "Satu resep terbaru diproses. Periksa MedicationRequest-nya sebelum menjalankan semua."}
                </p>
                <ul className="list-disc space-y-1 pl-4 text-xs">
                  <li>Menulis ke SIMGOS: kolom send = 0 pada obat resep (jenis 1) — trigger SIMGOS membuat MedicationRequest; tanpa Satu Sehat.</li>
                  <li>Sekaligus (seluruh data, bukan hanya uji): merapikan rujukan Medication di resep & penyerahan, dan menautkan penyerahan ke resep yang terkirim.</li>
                  <li>Penyerahan (jenis 2) tidak ditandai — lahir lewat urutan kirim yang benar.</li>
                </ul>
              </>
            )}
          </div>
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel size="sm">Batal</AlertDialogCancel>
        <AlertDialogAction size="sm" onClick={onConfirm}>
          {step === "all" ? (tool === "build" ? "Ya, bangun semua" : "Ya, sesuaikan semua") : "Ya, uji 1 dulu"}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

/** Hasil periksa: satu baris per pemeriksaan — ikon bernada + hitungan + penjelasan. */
function CheckList({ check, openPayload }: { check: MedicationCheck; openPayload: (key: string) => void }) {
  return (
    <ul aria-label="Hasil periksa obat" className="grid gap-x-6 gap-y-1.5 pl-9.5 @3xl/sync:grid-cols-2">
      <CheckItem
        icon={check.ready ? SendIcon : CircleCheckIcon}
        tone={check.ready ? "info" : "ok"}
        count={check.ready}
        label="siap dikirim"
        hint={
          check.ready
            ? `Kode KFA lengkap & Encounter terkirim — kirim lewat Kirim antrian atau Auto kirim. Belum terkirim: ${fmt(check.unsentResep)} resep, ${fmt(check.unsentPenyerahan)} penyerahan.`
            : "Tidak ada obat yang menunggu dikirim."
        }
      />
      <CheckItem
        icon={check.noKfaCount ? BarcodeIcon : CircleCheckIcon}
        tone={check.noKfaCount ? "fail" : "ok"}
        count={check.noKfaCount}
        label="tanpa kode KFA"
        hint={
          check.noKfaCount
            ? "Obat belum dipetakan ke KFA — Satu Sehat menolak (Rule 10027/10030). Petakan barangnya di master SIMGOS; tidak bisa diperbaiki di sini."
            : "Semua obat belum terkirim punya kode KFA."
        }
        keys={check.noKfa}
        total={check.noKfaCount}
        keyLabel="Ref obat"
        maxKeys={3}
        openPayload={openPayload}
      >
        {check.noKfaNames.length > 0 && <NameList names={check.noKfaNames} />}
      </CheckItem>
      <CheckItem
        icon={check.waitingEncounter ? HospitalIcon : CircleCheckIcon}
        tone={check.waitingEncounter ? "info" : "ok"}
        count={check.waitingEncounter}
        label="menunggu Encounter"
        hint={
          check.waitingEncounter ? (
            <>
              Encounter kunjungannya belum terkirim — MedicationRequest/Dispense-nya akan ikut tertahan.{" "}
              <Link href="/encounter" className={CHECK_LINK_CLASS}>
                Buka Encounter
              </Link>
            </>
          ) : (
            "Semua kunjungan asal obat sudah punya Encounter terkirim."
          )
        }
      />
      <CheckItem
        icon={check.noIngredientCount ? FlaskConicalIcon : CircleCheckIcon}
        tone={check.noIngredientCount ? "info" : "ok"}
        count={check.noIngredientCount}
        label="tanpa bahan"
        hint={
          check.noIngredientCount
            ? "Obat ber-KFA tanpa ingredient — tetap diterima Satu Sehat, hanya kurang informatif."
            : "Semua obat ber-KFA mencantumkan bahan."
        }
      />
      <ActionItem
        icon={ReceiptTextIcon}
        count={check.requestPending}
        label="resep tanpa MedicationRequest"
        pendingHint="Obat resep sudah terkirim, tetapi MedicationRequest-nya belum dibuat — jalankan Sesuaikan resep."
        doneHint="Setiap resep terkirim sudah punya MedicationRequest."
      />
      <ActionItem
        icon={PackageCheckIcon}
        count={check.dispenseAuthFillable}
        label="penyerahan bisa ditautkan"
        pendingHint="Penyerahan belum terkirim yang resepnya kini terkirim — Sesuaikan resep mengisi authorizingPrescription-nya."
        doneHint="Tidak ada penyerahan yang menunggu ditautkan ke resepnya."
      />
    </ul>
  );
}

function ActionItem({
  icon,
  count,
  label,
  pendingHint,
  doneHint,
}: {
  icon: LucideIcon;
  count: number;
  label: string;
  pendingHint: string;
  doneHint: string;
}) {
  return (
    <CheckItem
      icon={count ? icon : CircleCheckIcon}
      tone={count ? "warn" : "ok"}
      count={count}
      label={label}
      hint={count ? pendingHint : doneHint}
    />
  );
}

/** Nama obat tanpa KFA terbanyak (data master obat, bukan data pasien). */
function NameList({ names }: { names: { name: string; count: number }[] }) {
  return (
    <ul aria-label="Obat tanpa KFA terbanyak" className="flex flex-wrap gap-1 pt-0.5">
      {names.map((n) => (
        <li
          key={n.name}
          className="inline-flex max-w-full items-center gap-1 rounded-md bg-danger-muted/60 px-1.5 py-0.5 text-[11px] text-foreground"
        >
          <span className="truncate">{n.name}</span>
          <span className="shrink-0 text-muted-foreground tabular-nums">{fmt(n.count)}</span>
        </li>
      ))}
    </ul>
  );
}
