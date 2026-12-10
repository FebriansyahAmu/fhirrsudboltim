"use client";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  BedSingleIcon,
  Building2Icon,
  CircleCheckIcon,
  CircleOffIcon,
  DatabaseIcon,
  DoorOpenIcon,
  HospitalIcon,
  MapPinOffIcon,
  PauseIcon,
  RefreshCwIcon,
  ScanSearchIcon,
  SendIcon,
  ServerCrashIcon,
  StickyNoteIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { formatDateTime } from "@/app/components/dashboard/format";
import { StageChain, type ChainStage } from "@/app/components/modules/StageChain";
import { CHECK_LINK_CLASS, CheckItem } from "@/app/components/sync/CheckItem";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import { ToolCard, type ToolOutcome } from "@/app/components/sync/ToolCard";
import { cn } from "@/lib/utils";
import { LEVEL_OPTIONS } from "./organization-options";

const fmt = (n: number) => n.toLocaleString("id-ID");

type KeyClass = "ready" | "waitingParent" | "held" | "inactive" | "noted";

/** Respons `action: "check"` (baca saja) — lihat lib/dal/organization-check. */
export interface OrganizationCheck {
  levels: { digits: number; total: number; sent: number; masterActive: number; sentActive: number }[];
  total: number;
  sent: number;
  unsent: Record<KeyClass, number>;
  keys: Partial<Record<KeyClass, string[]>>;
  drift: { count: number; keys: string[]; toInactive: number };
  noLocation: { count: number; keys: string[] };
  masterNoRow: { count: number; keys: string[] };
  sync: {
    eventEnabled: boolean | null;
    intervalMin: number | null;
    integrationOn: boolean | null;
    lastAt: string | null;
    enabled: boolean;
    pending: number;
  };
  failures: { message: string; rule: string | null; total: number; lastAt: string | null }[];
  lastSuccessAt: string | null;
}

const FLOW: readonly ChainStage[] = [
  { label: "Organization", hint: "unit", href: "/organization", icon: Building2Icon },
  { label: "Ruangan", hint: "Location", href: "/location", icon: DoorOpenIcon },
  { label: "Kamar & bed", hint: "Location", href: "/location", icon: BedSingleIcon },
  { label: "Encounter", hint: "serviceProvider", href: "/encounter", icon: HospitalIcon },
];

/** "2026-12-09T…" → "9 Des 2026". */
function dateOnly(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Makassar" });
}

/**
 * Alat Organization — "Periksa organisasi" (BACA saja, `action: "check"`,
 * otomatis saat dibuka). Unit berjenjang lewat kodenya; tiap unit baru bisa
 * dikirim setelah induknya terkirim. Unit dengan status basi dibuka lewat chip
 * kode → Payload → Gunakan untuk PUT (payload memakai status live master).
 */
export function OrganizationTools({ openPayload }: SyncToolsProps) {
  const [check, setCheck] = useState<OrganizationCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [outcome, setOutcome] = useState<ToolOutcome | undefined>();

  const runCheck = useCallback(async () => {
    setChecking(true);
    setOutcome(undefined);
    try {
      const res = await fetch("/api/ihs/organization/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action: "check" }),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setOutcome({ tone: "fail", text: typeof json.error === "string" ? json.error : "Permintaan ditolak server." });
        return;
      }
      const c = json as unknown as OrganizationCheck;
      setCheck(c);
      const active = c.levels.reduce((s, l) => s + l.masterActive, 0);
      const sentActive = c.levels.reduce((s, l) => s + l.sentActive, 0);
      const tail = [
        c.unsent.ready ? `${fmt(c.unsent.ready)} siap kirim` : null,
        c.unsent.waitingParent ? `${fmt(c.unsent.waitingParent)} menunggu induk` : null,
        c.drift.count ? `${fmt(c.drift.count)} status basi` : null,
      ].filter(Boolean);
      setOutcome({
        tone: c.unsent.waitingParent || c.drift.count || c.noLocation.count ? "warn" : "ok",
        text: `${fmt(sentActive)} dari ${fmt(active)} unit aktif terkirim${tail.length ? ` — ${tail.join(", ")}` : ""}.`,
      });
    } catch {
      setOutcome({ tone: "fail", text: "Gagal menghubungi server." });
    } finally {
      setChecking(false);
    }
  }, []);

  // Pemeriksaan baca-saja (SELECT agregat) → langsung dijalankan sekali.
  useEffect(() => {
    void runCheck();
  }, [runCheck]);

  return (
    <>
      <ToolCard
        icon={ScanSearchIcon}
        group="Baca saja"
        groupIcon={DatabaseIcon}
        title="Periksa organisasi"
        description="Cek cakupan unit per jenjang, penyebab unit tertahan (induk belum terkirim, ditahan SIMGOS, nonaktif), status yang basi di Satu Sehat, unit tanpa baris Location, sinkron SIMGOS, dan galat kirim — tidak menulis apa pun."
        progress={checking ? "Memeriksa…" : null}
        outcome={checking ? undefined : outcome}
        primary={{ label: check ? "Periksa ulang" : "Periksa", onClick: () => void runCheck() }}
        lockReason={null}
        running={checking}
        buttonRef={() => {}}
      >
        {check && <CheckList check={check} openPayload={openPayload} />}
      </ToolCard>
      <StageChain
        stages={FLOW}
        current="Organization"
        label="Alur organisasi"
        lead="Alur fasilitas — unit terkirim membuka jalan bagi unit di bawahnya, lalu SIMGOS membuat baris Location ruangannya:"
        className="space-y-1.5 px-1"
      />
    </>
  );
}

/** Hasil periksa: cakupan · belum terkirim · terkirim bermasalah · sinkron & riwayat. */
export function CheckList({ check, openPayload }: { check: OrganizationCheck; openPayload?: (key: string) => void }) {
  const { unsent, keys, drift, noLocation, masterNoRow, sync } = check;
  const failTotal = check.failures.reduce((s, f) => s + f.total, 0);
  const lastSync = dateOnly(sync.lastAt);
  const eventText =
    sync.eventEnabled === null
      ? "tidak terbaca"
      : sync.eventEnabled
        ? `aktif${sync.intervalMin ? `, tiap ${fmt(sync.intervalMin)} menit` : ""}`
        : "MATI";

  return (
    <div className="space-y-3 pl-9.5">
      <CheckGroup label="Cakupan (unit aktif di master)">
        <li className="@3xl/sync:col-span-2">
          <LevelMeters levels={check.levels} />
        </li>
      </CheckGroup>

      <CheckGroup label="Belum terkirim">
        <CheckItem
          icon={unsent.ready ? SendIcon : CircleCheckIcon}
          tone={unsent.ready ? "info" : "ok"}
          count={unsent.ready}
          label="siap kirim"
          hint={
            unsent.ready
              ? "Aktif, induk sudah terkirim — kirim lewat Kirim antrian atau Auto kirim. Setelah terkirim, SIMGOS menandai unit di bawahnya siap dan membuat baris Location ruangannya."
              : "Tidak ada unit aktif yang menunggu dikirim."
          }
          keys={keys.ready}
          total={unsent.ready}
          keyLabel="Kode"
          openPayload={openPayload}
        />
        <CheckItem
          icon={unsent.waitingParent ? PauseIcon : CircleCheckIcon}
          tone={unsent.waitingParent ? "warn" : "ok"}
          count={unsent.waitingParent}
          label="menunggu unit induk terkirim"
          hint={
            unsent.waitingParent
              ? "partOf & tipe kosong karena unit induknya (kode tanpa 2 digit terakhir) belum punya ID. Kirim induknya dulu — SIMGOS lalu melengkapi baris ini dan menandainya siap."
              : "Semua unit aktif sudah punya induk yang terkirim."
          }
          keys={keys.waitingParent}
          keyLabel="Kode"
          openPayload={openPayload}
        />
        <CheckItem
          icon={unsent.held ? PauseIcon : CircleCheckIcon}
          tone={unsent.held ? "info" : "ok"}
          count={unsent.held}
          label="ditahan flag kirim SIMGOS"
          hint={
            unsent.held
              ? "Aktif dan induknya terkirim, tetapi flag kirim 0 (tidak ikut antrean). Biasanya baris lama sebelum induknya terkirim — kirim manual lewat Payload bila unit ini memang dipakai, atau ubah ruangannya di master agar SIMGOS menandai ulang."
              : "Tidak ada unit yang ditahan."
          }
          keys={keys.held}
          keyLabel="Kode"
          openPayload={openPayload}
        />
        <CheckItem
          icon={unsent.inactive ? CircleOffIcon : CircleCheckIcon}
          tone="info"
          count={unsent.inactive}
          label="nonaktif di master — tidak perlu dikirim"
          hint="Ruangan sudah nonaktif (atau terhapus) di master SIMGOS — umumnya unit uji coba."
          keys={keys.inactive}
          keyLabel="Kode"
          openPayload={openPayload}
        />
        {unsent.noted > 0 && (
          <CheckItem
            icon={StickyNoteIcon}
            tone="warn"
            count={unsent.noted}
            label="bercatatan — dilewati antrean"
            hint="Termasuk catatan kuning otomatis dari kiriman gagal. Hapus catatannya di tabel agar ikut Kirim antrian."
            keys={keys.noted}
            keyLabel="Kode"
            openPayload={openPayload}
          />
        )}
      </CheckGroup>

      <CheckGroup label="Sudah terkirim">
        <CheckItem
          icon={drift.count ? TriangleAlertIcon : CircleCheckIcon}
          tone={drift.count ? "warn" : "ok"}
          className={WIDE}
          count={drift.count}
          label="status di Satu Sehat kemungkinan basi"
          hint={
            drift.count
              ? `Status aktif saat terkirim berbeda dengan master ruangan sekarang${
                  drift.toInactive ? ` (${fmt(drift.toInactive)} kini nonaktif)` : ""
                }. Buka kodenya → Payload (status sudah diambil live dari master) → Gunakan untuk PUT, atau PATCH templat Nonaktifkan. Kolom Status di tabel bertanda “beda”.`
              : "Status aktif semua unit terkirim sama dengan master ruangan."
          }
          keys={drift.keys}
          keyLabel="Kode"
          openPayload={openPayload}
        />
        <CheckItem
          icon={noLocation.count ? MapPinOffIcon : CircleCheckIcon}
          tone={noLocation.count ? "warn" : "ok"}
          count={noLocation.count}
          label="terkirim tanpa baris Location"
          hint={
            noLocation.count ? (
              <>
                Baris Location ruangan dibuat trigger SIMGOS saat flag kirim unit beralih ke 0 setelah terkirim — app ini kini
                melakukannya otomatis tiap kirim sukses. Unit lama di sini terkirim sebelum itu.{" "}
                <Link href="/location" className={CHECK_LINK_CLASS}>
                  Buka Location
                </Link>
              </>
            ) : (
              "Setiap unit terkirim (selain rumah sakit induk) sudah punya baris Location."
            )
          }
          keys={noLocation.keys}
          keyLabel="Kode"
        />
        <CheckItem
          icon={masterNoRow.count ? RefreshCwIcon : CircleCheckIcon}
          tone={masterNoRow.count ? "warn" : "ok"}
          count={masterNoRow.count}
          label="ruangan aktif di master tanpa baris Organization"
          hint={
            masterNoRow.count
              ? "Belum diambil sinkron SIMGOS (ruanganToOrganization). Biasanya terisi pada siklus event berikutnya."
              : "Setiap ruangan aktif di master sudah punya baris Organization."
          }
          keys={masterNoRow.keys}
          keyLabel="Kode"
        />
      </CheckGroup>

      <CheckGroup label="Sinkron SIMGOS & riwayat kirim">
        <CheckItem
          icon={sync.pending ? RefreshCwIcon : CircleCheckIcon}
          tone={sync.eventEnabled === false || sync.integrationOn === false || !sync.enabled ? "warn" : "ok"}
          count={sync.pending}
          label="perubahan master ruangan menunggu sinkron"
          hint={`Sinkron ruangan → organization terakhir ${lastSync ?? "—"}${sync.enabled ? "" : " (nonaktif)"}. Event SIMGOS ${eventText}${
            sync.integrationOn === false ? " — integrasi Satu Sehat SIMGOS MATI" : ""
          }; perubahan kecil wajar tertunda satu siklus.`}
        />
        <CheckItem
          icon={failTotal ? ServerCrashIcon : CircleCheckIcon}
          tone={failTotal ? "info" : "ok"}
          count={failTotal}
          label="permintaan Organization gagal tercatat"
          hint={
            check.lastSuccessAt
              ? `Sukses terakhir ${formatDateTime(check.lastSuccessAt)} WITA. Unit terkirim sejauh ini dikirim pengirim SIMGOS, bukan aplikasi ini.${
                  failTotal ? " Galat terbanyak:" : ""
                }`
              : "Belum ada permintaan Organization yang sukses dari aplikasi — unit terkirim berasal dari pengirim SIMGOS."
          }
        >
          {check.failures.length > 0 && (
            <ul aria-label="Galat terbanyak" className={SUB_LIST}>
              {check.failures.map((f, i) => (
                <li key={i} className="text-pretty">
                  <span className={SUB_COUNT}>{fmt(f.total)}×</span>{" "}
                  {f.rule ? <span className="font-mono text-[11px] text-foreground">Rule {f.rule} — </span> : null}
                  {f.message}
                  {f.lastAt ? ` · terakhir ${formatDateTime(f.lastAt)}` : ""}
                </li>
              ))}
            </ul>
          )}
        </CheckItem>
      </CheckGroup>
    </div>
  );
}

/** Meter cakupan per jenjang: unit aktif yang sudah terkirim. */
function LevelMeters({ levels }: { levels: OrganizationCheck["levels"] }) {
  return (
    <ul aria-label="Cakupan per jenjang" className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs @md/sync:grid-cols-5">
      {levels.map((lv) => {
        const label = LEVEL_OPTIONS.find((o) => o.digits === lv.digits)?.label ?? `${lv.digits} digit`;
        const pct = lv.masterActive ? Math.min(100, (lv.sentActive / lv.masterActive) * 100) : 0;
        const full = lv.sentActive >= lv.masterActive;
        return (
          <li key={lv.digits} className="space-y-0.5">
            <p className="flex items-baseline justify-between gap-2 text-muted-foreground">
              <span className="truncate">{label}</span>
              <span className="text-foreground tabular-nums">
                {fmt(lv.sentActive)}/{fmt(lv.masterActive)}
              </span>
            </p>
            <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className={cn("h-full rounded-full", full ? "bg-success" : "bg-warning")} style={{ width: `${pct}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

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
