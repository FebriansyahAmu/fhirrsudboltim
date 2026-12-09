"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  CircleCheckIcon,
  DatabaseIcon,
  FingerprintIcon,
  HistoryIcon,
  IdCardIcon,
  MapPinOffIcon,
  ScanSearchIcon,
  SearchCheckIcon,
  SendIcon,
  StethoscopeIcon,
  UserRoundCheckIcon,
  UserRoundXIcon,
  UserRoundPenIcon,
  type LucideIcon,
} from "lucide-react";
import { formatDateTime } from "@/app/components/dashboard/format";
import { useReturnFocus } from "@/app/components/common/use-return-focus";
import { CHECK_LINK_CLASS, CheckItem, type CheckTone } from "@/app/components/sync/CheckItem";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import { ToolCard, type ToolOutcome } from "@/app/components/sync/ToolCard";
import { useToolRunner } from "@/app/components/sync/use-tool-runner";
import { SYNC_BATCH, retryAfterSecs, sendRow } from "@/app/lib/ihs/sync-client";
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
import { ID_SYSTEM } from "./patient-options";

const fmt = (n: number) => n.toLocaleString("id-ID");

type PatientClass = "invalid-nik" | "citizen" | "mismatch" | "exists" | "village" | "ready";

interface PatientGroup {
  count: number;
  noted: number;
  keys: string[];
}

/** Respons `action: "check"` (baca saja) — lihat lib/dal/patient-check. */
interface PatientCheck {
  total: number;
  sent: number;
  unsent: number;
  groups: Record<PatientClass, PatientGroup>;
  mismatch: Record<"nama" | "tanggal_lahir" | "jenis_kelamin", number>;
  neverTried: number;
  staleNik: PatientGroup;
  resolveTargets: { key: string; nik: string }[];
  rejectedVillageCodes: number;
  encounters: { unsent: number; unsent2026: number; patients2026: number };
  lastSuccessAt: string | null;
}

type ToolId = "resolve" | "village";
type Step = "pilot" | "all";
type Pending = { tool: "resolve" } | { tool: "village"; step: Step };

/**
 * Alat Patient:
 *  • "Periksa pasien" — BACA saja (`action: "check"`), otomatis saat dibuka:
 *    penyebab pasien belum terkirim dari hasil kirim terakhir + Encounter tertahan.
 *  • "Kirim ulang tanpa kode desa ditolak" — POST seperti Kirim antrian dengan
 *    `skipVillage=1`, untuk kelompok Rule 10621 (termasuk yang bercatatan);
 *    uji 1 pasien dulu, lalu sisanya.
 *  • "Cari ID by NIK" — GET `Patient?identifier=nik|<NIK master>` per pasien
 *    yang sudah ada di Satu Sehat (duplikat) atau ber-NIK basi. Server menulis
 *    balik id/identifier/meta/name ke SIMGOS (kolom kosong saja; cadangan NORM).
 */
export function PatientTools({ module, sendBusy, setBusy, reload, setRowStates, openPayload }: SyncToolsProps) {
  const [check, setCheck] = useState<PatientCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkOutcome, setCheckOutcome] = useState<ToolOutcome | undefined>();
  const [pending, setPending] = useState<Pending | null>(null);
  const [villagePilotOk, setVillagePilotOk] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; ok: number } | null>(null);
  const runner = useToolRunner<ToolId>(setBusy);
  const { running, stopping, outcome, stopRef, begin, end, stop, report, countdown, waitText, sleep } = runner;
  const primaryRefs = useRef<Partial<Record<ToolId, HTMLButtonElement | null>>>({});
  const startedRef = useRef<ToolId | null>(null);
  const returnFocus = useReturnFocus();

  const runCheck = useCallback(async () => {
    setChecking(true);
    setCheckOutcome(undefined);
    try {
      const res = await fetch(`/api/ihs/${encodeURIComponent(module)}/reconcile`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action: "check" }),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setCheckOutcome({ tone: "fail", text: typeof json.error === "string" ? json.error : "Permintaan ditolak server." });
        return;
      }
      const c = json as unknown as PatientCheck;
      setCheck(c);
      if (c.unsent === 0) {
        setCheckOutcome({ tone: "ok", text: `Semua ${fmt(c.total)} pasien sudah punya ID Satu Sehat.` });
        return;
      }
      const g = c.groups;
      const fixSimgos = g["invalid-nik"].count + g.citizen.count + g.mismatch.count;
      const parts = [
        `${fmt(g.ready.count)} siap kirim`,
        g.village.count ? `${fmt(g.village.count)} kode desa ditolak` : null,
        g.exists.count ? `${fmt(g.exists.count)} sudah ada` : null,
        fixSimgos ? `${fmt(fixSimgos)} perlu diperbaiki di SIMGOS` : null,
        `${fmt(c.sent)} dari ${fmt(c.total)} terkirim`,
      ].filter(Boolean);
      setCheckOutcome({ tone: fixSimgos || g.village.count ? "warn" : "ok", text: `${parts.join(" · ")}.` });
    } catch {
      setCheckOutcome({ tone: "fail", text: "Gagal menghubungi server." });
    } finally {
      setChecking(false);
    }
  }, [module]);

  // Pemeriksaan baca-saja → langsung dijalankan sekali.
  useEffect(() => {
    void runCheck();
  }, [runCheck]);

  /** GET by NIK satu pasien (dengan jeda batas laju). */
  const resolveOne = async (key: string, nik: string): Promise<"found" | "missing" | "fail" | "stopped"> => {
    const qs = new URLSearchParams({ identifier: `${ID_SYSTEM.nik}|${nik}`, module: "patient", key });
    for (;;) {
      if (stopRef.current) return "stopped";
      let res: Response;
      try {
        res = await fetch(`/api/fhir/Patient?${qs}`, { credentials: "same-origin", headers: { Accept: "application/json" } });
      } catch {
        return "fail";
      }
      if (res.status === 429) {
        if (!(await countdown(retryAfterSecs(res), "limit"))) return "stopped";
        continue;
      }
      const bundle = (await res.json().catch(() => null)) as { total?: unknown; entry?: unknown } | null;
      if (!res.ok || !bundle) return "fail";
      const total = Number(bundle.total ?? (Array.isArray(bundle.entry) ? bundle.entry.length : 0));
      return total > 0 ? "found" : "missing";
    }
  };

  /**
   * Jalankan satu langkah per pasien dengan status baris, jeda batch, dan
   * hentikan. Mengembalikan jumlah yang diproses.
   */
  const loop = async (
    keys: readonly string[],
    step: (key: string) => Promise<"ok" | "fail" | "skip" | "stopped">,
    onResult: (r: "ok" | "fail" | "skip") => void,
  ): Promise<number> => {
    let done = 0;
    let ok = 0;
    setProgress({ done, total: keys.length, ok });
    setRowStates(Object.fromEntries(keys.map((k) => [k, "pending" as const])));
    for (const key of keys) {
      if (stopRef.current) break;
      setRowStates((s) => ({ ...s, [key]: "sending" }));
      const r = await step(key);
      if (r === "stopped") break;
      onResult(r);
      done++;
      if (r === "ok") ok++;
      setRowStates((s) => ({ ...s, [key]: r === "ok" ? "ok" : "fail" }));
      setProgress({ done, total: keys.length, ok });
      if (done % SYNC_BATCH.size === 0 && done < keys.length) {
        if (!(await countdown(SYNC_BATCH.pauseSecs, "batch"))) break;
      } else {
        await sleep(150);
      }
    }
    return done;
  };

  const finish = async () => {
    end();
    setProgress(null);
    await reload();
    void runCheck();
  };

  // ── Cari ID by NIK (GET; tulis-balik tersanksi + cadangan NORM) ──
  const runResolve = async () => {
    const targets = check?.resolveTargets ?? [];
    if (!targets.length) return;
    const nikByKey = new Map(targets.map((t) => [t.key, t.nik]));
    begin("resolve");
    let found = 0;
    let missing = 0;
    let fail = 0;
    try {
      const done = await loop(
        targets.map((t) => t.key),
        async (key) => {
          const r = await resolveOne(key, nikByKey.get(key) ?? "");
          if (r === "stopped") return "stopped";
          if (r === "found") return "ok";
          if (r === "missing") missing++;
          return r === "missing" ? "skip" : "fail";
        },
        (r) => {
          if (r === "ok") found++;
          else if (r === "fail") fail++;
        },
      );
      report("resolve", {
        tone: fail ? "fail" : missing ? "warn" : "ok",
        text: `${done < targets.length ? `Dihentikan setelah ${fmt(done)} dari ${fmt(targets.length)}. ` : ""}${fmt(found)} ditemukan & ID-nya dilengkapi di SIMGOS${
          missing ? ` · ${fmt(missing)} tidak ditemukan by NIK — cari dengan nama & tanggal lahir di Kirim manual (GET)` : ""
        }${fail ? ` · ${fmt(fail)} gagal` : ""}.`,
      });
    } finally {
      await finish();
    }
  };

  // ── Kirim ulang tanpa kode desa ditolak (POST; uji 1 → semua sisanya) ──
  const runVillage = async (stepKind: Step) => {
    const all = check?.groups.village.keys ?? [];
    const keys = stepKind === "pilot" ? all.slice(0, 1) : all;
    if (!keys.length) return;
    begin("village");
    let ok = 0;
    let fail = 0;
    try {
      const done = await loop(
        keys,
        async (key) => {
          const r = await sendRow(module, key, {
            shouldStop: () => stopRef.current,
            backoff: (res) => countdown(retryAfterSecs(res), "limit"),
            payloadParams: "skipVillage=1",
          });
          return r === "stopped" ? "stopped" : r;
        },
        (r) => {
          if (r === "ok") ok++;
          else fail++;
        },
      );
      if (stepKind === "pilot") setVillagePilotOk(ok > 0);
      report("village", {
        tone: fail ? (ok ? "warn" : "fail") : "ok",
        text:
          stepKind === "pilot"
            ? ok
              ? "Uji berhasil — pasien terkirim tanpa kode desa. Lanjutkan ke sisanya."
              : "Uji gagal — buka Riwayat kirim / log untuk melihat galatnya sebelum melanjutkan."
            : `${done < keys.length ? `Dihentikan setelah ${fmt(done)} dari ${fmt(keys.length)}. ` : ""}${fmt(ok)} terkirim${fail ? ` · ${fmt(fail)} gagal (lihat galat di log)` : ""}.`,
      });
    } finally {
      await finish();
    }
  };

  const confirm = () => {
    if (!pending) return;
    startedRef.current = pending.tool;
    setPending(null);
    if (pending.tool === "resolve") void runResolve();
    else void runVillage(pending.step);
  };

  const ask = (p: Pending) => {
    returnFocus.capture();
    setPending(p);
  };

  const baseLock = sendBusy ? "Kirim antrian / Auto kirim sedang berjalan" : checking ? "Memeriksa…" : !check ? "Tunggu hasil periksa" : null;
  const lockFor = (tool: ToolId) => baseLock ?? (running && running !== tool ? "Alat lain sedang berjalan" : null);
  const targets = check?.resolveTargets.length ?? 0;
  const village = check?.groups.village.count ?? 0;
  const progressText = (verb: string) =>
    progress ? (waitText ?? `${verb} ${fmt(Math.min(progress.done + 1, progress.total))} dari ${fmt(progress.total)} · ${fmt(progress.ok)} berhasil`) : null;

  return (
    <>
      <ToolCard
        icon={ScanSearchIcon}
        group="Baca saja"
        groupIcon={DatabaseIcon}
        title="Periksa pasien"
        description="Cek mengapa pasien belum punya ID Satu Sehat — dari hasil kirim terakhir tiap NIK — beserta kode desa yang ditolak, NIK berubah, catatan, dan Encounter yang tertahan. Tidak menulis apa pun."
        progress={checking ? "Memeriksa…" : null}
        outcome={checking ? undefined : checkOutcome}
        primary={{ label: check ? "Periksa ulang" : "Periksa", onClick: () => void runCheck() }}
        lockReason={running ? "Alat lain sedang berjalan" : null}
        running={checking}
        buttonRef={() => {}}
      >
        {check && <CheckList check={check} openPayload={openPayload} />}
      </ToolCard>

      <ToolCard
        icon={MapPinOffIcon}
        group="Satu Sehat · kirim"
        groupIcon={SendIcon}
        title="Kirim ulang tanpa kode desa ditolak"
        description="POST Create by NIK untuk pasien yang ditolak Rule 10621 — kode desanya dibuang, sisa alamat tetap. Termasuk yang bercatatan (catatannya tidak diubah). Uji 1 pasien dulu: belum pasti Satu Sehat menerima alamat tanpa kode desa."
        progress={running === "village" ? progressText("Mengirim") : null}
        outcome={running === "village" ? undefined : outcome.village}
        primary={{
          label: village ? "Uji 1 pasien" : "Tidak ada sasaran",
          onClick: () => village && ask({ tool: "village", step: "pilot" }),
        }}
        secondary={
          villagePilotOk && village > 0
            ? { label: `Kirim ${fmt(village)} sisanya`, onClick: () => ask({ tool: "village", step: "all" }) }
            : null
        }
        lockReason={lockFor("village") ?? (check && !village ? "Tidak ada pasien dengan kode desa ditolak" : null)}
        running={running === "village"}
        stopping={stopping}
        onStop={stop}
        buttonRef={(el) => {
          primaryRefs.current.village = el;
        }}
      />

      <ToolCard
        icon={SearchCheckIcon}
        group="Satu Sehat · tulis-balik"
        groupIcon={FingerprintIcon}
        title="Cari ID by NIK"
        description={`GET Patient dengan NIK master untuk pasien yang sudah ada di Satu Sehat (duplikat) atau NIK-nya berubah. Bila ditemukan, ID pasien dilengkapi di SIMGOS (kolom kosong saja) — Encounter-nya pun bisa dikirim. Jeda ${SYNC_BATCH.pauseSecs} dtk tiap ${SYNC_BATCH.size} pasien.`}
        progress={running === "resolve" ? progressText("Mencari") : null}
        outcome={running === "resolve" ? undefined : outcome.resolve}
        primary={{
          label: targets ? `Cari ${fmt(targets)} pasien` : "Tidak ada sasaran",
          onClick: () => targets && ask({ tool: "resolve" }),
        }}
        lockReason={lockFor("resolve") ?? (check && !targets ? "Tidak ada pasien duplikat / NIK berubah" : null)}
        running={running === "resolve"}
        stopping={stopping}
        onStop={stop}
        buttonRef={(el) => {
          primaryRefs.current.resolve = el;
        }}
      />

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
          {pending && <ConfirmBody pending={pending} targets={targets} village={village} onConfirm={confirm} />}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function ConfirmBody({
  pending,
  targets,
  village,
  onConfirm,
}: {
  pending: Pending;
  targets: number;
  village: number;
  onConfirm: () => void;
}) {
  const isResolve = pending.tool === "resolve";
  const pilot = pending.tool === "village" && pending.step === "pilot";
  const Icon = isResolve ? SearchCheckIcon : MapPinOffIcon;
  const title = isResolve
    ? `Cari ID ${fmt(targets)} pasien by NIK?`
    : pilot
      ? "Uji kirim 1 pasien tanpa kode desa?"
      : `Kirim ${fmt(village)} pasien tanpa kode desa?`;
  const points = isResolve
    ? [
        "Hanya membaca dari Satu Sehat (GET) — tidak membuat pasien baru.",
        "Menulis ke SIMGOS: id, identifier, meta, dan nama — hanya kolom yang masih kosong; NIK berubah dicocokkan lewat NORM.",
        "Bisa dihentikan kapan saja; yang sudah ditemukan tetap tersimpan.",
      ]
    : [
        "Membuat pasien di Satu Sehat (POST Create by NIK) dari data master; hanya kode desa yang ditolak yang dibuang.",
        "ID yang didapat ditulis balik ke SIMGOS (kolom kosong saja). Catatan baris tidak diubah.",
        pilot ? "Satu pasien terbaru saja — periksa hasilnya sebelum mengirim sisanya." : "Bisa dihentikan kapan saja; yang sudah terkirim tetap tersimpan.",
      ];
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogMedia className="bg-accent text-accent-foreground">
          <Icon aria-hidden />
        </AlertDialogMedia>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription asChild>
          <div className="space-y-2 text-left">
            <p>
              {isResolve
                ? "Satu Sehat dicari dengan NIK dari master pasien. Pasien yang ditemukan mendapat ID di SIMGOS, jadi Encounter yang menunggunya bisa dikirim."
                : "Pasien ini selalu ditolak karena kode desanya belum dikenal Satu Sehat (Rule 10621)."}
            </p>
            <ul className="list-disc space-y-1 pl-4 text-xs">
              {points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel size="sm">Batal</AlertDialogCancel>
        <AlertDialogAction size="sm" onClick={onConfirm}>
          {isResolve ? "Ya, cari" : pilot ? "Ya, uji 1 dulu" : "Ya, kirim semua"}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

/** Hasil periksa dalam tiga kelompok: kirim · perbaiki di SIMGOS · dampak. */
function CheckList({ check, openPayload }: { check: PatientCheck; openPayload: (key: string) => void }) {
  const g = check.groups;
  const notedHint = (grp: PatientGroup) =>
    grp.noted ? ` ${fmt(grp.noted)} bercatatan — dilewati Kirim antrian; hapus catatannya bila sudah ditangani.` : "";
  const item = (
    grp: PatientGroup,
    icon: LucideIcon,
    tone: CheckTone,
    label: string,
    hint: ReactNode,
    extra?: { wide?: boolean; children?: ReactNode },
  ) => (
    <CheckItem
      icon={grp.count ? icon : CircleCheckIcon}
      tone={grp.count ? tone : "ok"}
      className={extra?.wide ? WIDE : undefined}
      count={grp.count}
      label={label}
      hint={hint}
      keys={grp.keys}
      total={grp.count}
      keyLabel="NORM"
      openPayload={openPayload}
    >
      {extra?.children}
    </CheckItem>
  );

  return (
    <div className="space-y-3 pl-9.5">
      <CheckGroup label="Kirim pasien">
        {item(
          g.ready,
          SendIcon,
          "info",
          "siap kirim (dirakit dari master)",
          g.ready.count
            ? `Create by NIK dari data master pasien — Kirim antrian atau Auto kirim.${check.neverTried ? ` ${fmt(check.neverTried)} belum pernah dicoba.` : ""}${notedHint(g.ready)}`
            : check.unsent === 0
              ? "Semua pasien sudah punya ID Satu Sehat."
              : "Tidak ada pasien yang bisa langsung dikirim — lihat penahan di bawah.",
          { wide: true },
        )}
        {item(
          g.village,
          MapPinOffIcon,
          "warn",
          "kode desa ditolak (Rule 10621)",
          g.village.count
            ? `${fmt(check.rejectedVillageCodes)} kode desa tidak dikenal Satu Sehat dan selalu ditolak. Nyalakan sakelar “Lewati kode desa ditolak”: hanya kode desanya yang dibuang, alamat lain tetap. Coba satu pasien dulu lewat Payload.${notedHint(g.village)}`
            : "Tidak ada pasien dengan kode desa yang pernah ditolak.",
          { wide: true },
        )}
        {item(
          g.exists,
          UserRoundCheckIcon,
          "info",
          "sudah ada di Satu Sehat",
          g.exists.count
            ? `POST ditolak duplikat (Rule 20002) — jangan dikirim ulang; jalankan “Cari ID by NIK” agar ID-nya tersimpan di SIMGOS.${notedHint(g.exists)}`
            : "Tidak ada pasien yang ditolak sebagai duplikat.",
        )}
      </CheckGroup>

      <CheckGroup label="Perbaiki di SIMGOS (master pasien)">
        {item(
          g.citizen,
          UserRoundXIcon,
          "fail",
          "NIK tidak terdaftar di Dukcapil",
          g.citizen.count
            ? "“Citizen Not Exists” — NIK salah ketik, NIK KK, atau belum terdaftar. Perbaiki NIK di kartu identitas pasien SIMGOS, lalu kirim ulang."
            : "Tidak ada NIK yang ditolak Dukcapil.",
        )}
        {item(
          g.mismatch,
          UserRoundPenIcon,
          "warn",
          "data tidak cocok dengan Dukcapil",
          g.mismatch.count ? "Samakan data master pasien dengan KTP, lalu kirim ulang:" : "Tidak ada data yang berbeda dengan Dukcapil.",
          {
            children:
              g.mismatch.count > 0 ? (
                <ul aria-label="Data tidak cocok per isian" className={SUB_LIST}>
                  {(
                    [
                      ["nama", "nama lengkap"],
                      ["tanggal_lahir", "tanggal lahir"],
                      ["jenis_kelamin", "jenis kelamin"],
                    ] as const
                  )
                    .filter(([k]) => check.mismatch[k] > 0)
                    .map(([k, label]) => (
                      <li key={k}>
                        <span className={SUB_COUNT}>{fmt(check.mismatch[k])}</span> {label}
                      </li>
                    ))}
                </ul>
              ) : null,
          },
        )}
        {item(
          g["invalid-nik"],
          IdCardIcon,
          "fail",
          "NIK tidak valid",
          g["invalid-nik"].count ? "NIK kosong, bukan 16 digit, atau nol semua — isi NIK yang benar di SIMGOS." : "Semua NIK berformat 16 digit.",
        )}
        {item(
          check.staleNik,
          HistoryIcon,
          "info",
          "NIK berubah di master",
          check.staleNik.count
            ? "NIK di staging masih NIK lama, jadi pencarian SIMGOS gagal. Payload dan Cari ID memakai NIK master; ID ditulis ke baris lewat NORM."
            : "NIK staging sama dengan NIK master.",
        )}
      </CheckGroup>

      <CheckGroup label="Dampak">
        <CheckItem
          icon={check.encounters.unsent ? StethoscopeIcon : CircleCheckIcon}
          tone={check.encounters.unsent ? "warn" : "ok"}
          className={WIDE}
          count={check.encounters.unsent}
          label="Encounter menunggu pasien ini"
          hint={
            check.encounters.unsent ? (
              <>
                {fmt(check.encounters.unsent2026)} di antaranya kunjungan 2026 ({fmt(check.encounters.patients2026)} pasien). Encounter
                baru bisa dikirim setelah pasiennya punya ID Satu Sehat — begitu pula data klinis di bawahnya.{" "}
                <Link href="/encounter" className={CHECK_LINK_CLASS}>
                  Buka Encounter
                </Link>
              </>
            ) : (
              "Tidak ada Encounter yang tertahan oleh pasien."
            )
          }
        />
        <CheckItem
          icon={CircleCheckIcon}
          tone="ok"
          count={check.sent}
          label={`pasien punya ID (dari ${fmt(check.total)})`}
          hint={
            check.lastSuccessAt
              ? `Create by NIK sukses terakhir dari aplikasi ${formatDateTime(check.lastSuccessAt)} WITA. Sebagian besar ID didapat SIMGOS lewat pencarian NIK.`
              : "Sebagian besar ID didapat SIMGOS lewat pencarian NIK."
          }
        />
      </CheckGroup>
    </div>
  );
}

/** Butir berteks panjang → selebar dua kolom. */
const WIDE = "@3xl/sync:col-span-2";
const SUB_LIST = "space-y-0.5 pt-0.5 text-muted-foreground";
const SUB_COUNT = "font-medium text-foreground tabular-nums";

function CheckGroup({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-1.5">
      <h4 id={id} className="text-[11px] font-medium text-muted-foreground">
        {label}
      </h4>
      <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 @3xl/sync:grid-cols-2">{children}</ul>
    </section>
  );
}
