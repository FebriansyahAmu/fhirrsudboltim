"use client";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  BedDoubleIcon,
  BedSingleIcon,
  Building2Icon,
  CircleCheckIcon,
  CircleOffIcon,
  DatabaseIcon,
  DoorOpenIcon,
  HospitalIcon,
  NetworkIcon,
  PauseIcon,
  RefreshCwIcon,
  ScanSearchIcon,
  SendIcon,
  ServerCrashIcon,
  StickyNoteIcon,
  TagIcon,
} from "lucide-react";
import { formatDateTime } from "@/app/components/dashboard/format";
import { StageChain, type ChainStage } from "@/app/components/modules/StageChain";
import { CHECK_LINK_CLASS, CheckItem } from "@/app/components/sync/CheckItem";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import { ToolCard, type ToolOutcome } from "@/app/components/sync/ToolCard";
import { cn } from "@/lib/utils";

const fmt = (n: number) => n.toLocaleString("id-ID");

type LevelKeys = Partial<Record<"ready" | "waitingParent" | "inactive" | "held" | "noted", string[]>>;

interface LevelCheck {
  total: number;
  sent: number;
  ready: number;
  waitingParent: number;
  inactive: number;
  held: number;
  noted: number;
  keys: LevelKeys;
}

interface SyncState {
  lastAt: string | null;
  enabled: boolean;
  pending: number;
}

/** Respons `action: "check"` (baca saja) — lihat lib/dal/location-check. */
export interface LocationCheck {
  room: LevelCheck & { masterActive: number; noRowWaitingOrg: number; noRowOther: string[] };
  kamar: LevelCheck & { noClass: number };
  bed: LevelCheck & { occupancy: { kosong: number; reservasi: number; terisi: number }; changedSinceSent: number };
  sync: {
    eventEnabled: boolean | null;
    intervalMin: number | null;
    integrationOn: boolean | null;
    kamar: SyncState;
    bed: SyncState;
  };
  failures: { message: string; rule: string | null; total: number; lastAt: string | null }[];
  lastSuccessAt: string | null;
}

type LevelId = "room" | "kamar" | "bed";

/** Jenjang lokasi: modul panel ↔ bagian hasil periksa. */
const LEVELS: readonly { id: LevelId; module: string; label: string; parent: string | null; keyLabel: string }[] = [
  { id: "room", module: "location", label: "Ruangan", parent: null, keyLabel: "Kode" },
  { id: "kamar", module: "location-room", label: "Kamar", parent: "ruangan", keyLabel: "ID kamar" },
  { id: "bed", module: "location-bed", label: "Tempat tidur", parent: "kamar", keyLabel: "ID tempat tidur" },
];

const FLOW: readonly ChainStage[] = [
  { label: "Organization", hint: "unit", href: "/organization", icon: Building2Icon },
  { label: "Ruangan", hint: "instalasi & ruang", href: "/location", icon: DoorOpenIcon },
  { label: "Kamar", hint: "kamar rawat inap", href: "/location", icon: BedDoubleIcon },
  { label: "Tempat tidur", hint: "bed", href: "/location", icon: BedSingleIcon },
  { label: "Encounter", hint: "lokasi kunjungan", href: "/encounter", icon: HospitalIcon },
];

/** "2026-12-09T…" → "9 Des 2026". */
function dateOnly(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Makassar" });
}

/** Baris aktif = semua kecuali yang belum terkirim & nonaktif di master. */
const activeOf = (l: LevelCheck) => l.total - l.inactive;

/**
 * Alat Location — "Periksa lokasi" (BACA saja, `action: "check"`, otomatis saat
 * dibuka). Tiga jenjang berantai ruangan → kamar → tempat tidur: tiap jenjang
 * baru bisa dikirim setelah induknya terkirim. Tidak ada alat tulis — baris
 * yang tertahan diperbaiki di master SIMGOS.
 */
export function LocationTools({ module, openPayload }: SyncToolsProps) {
  const [check, setCheck] = useState<LocationCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [outcome, setOutcome] = useState<ToolOutcome | undefined>();
  const level = LEVELS.find((l) => l.module === module) ?? LEVELS[0];

  const runCheck = useCallback(async () => {
    setChecking(true);
    setOutcome(undefined);
    try {
      const res = await fetch(`/api/ihs/${encodeURIComponent(module)}/reconcile`, {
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
      const c = json as unknown as LocationCheck;
      setCheck(c);
      const ready = c.room.ready + c.kamar.ready + c.bed.ready;
      const waiting = c.kamar.waitingParent + c.bed.waitingParent;
      const parts = LEVELS.map((l) => `${l.label.toLowerCase()} ${fmt(c[l.id].sent)}/${fmt(activeOf(c[l.id]))}`);
      const tail = [ready ? `${fmt(ready)} siap kirim` : null, waiting ? `${fmt(waiting)} menunggu induk` : null].filter(Boolean);
      setOutcome({
        tone: waiting || c.kamar.held || c.room.held ? "warn" : "ok",
        text: `Terkirim dari yang aktif: ${parts.join(" · ")}${tail.length ? ` — ${tail.join(", ")}` : ""}.`,
      });
    } catch {
      setOutcome({ tone: "fail", text: "Gagal menghubungi server." });
    } finally {
      setChecking(false);
    }
  }, [module]);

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
        title="Periksa lokasi"
        description="Cek cakupan ruangan, kamar, dan tempat tidur, penyebab baris tertahan (induk belum terkirim, nonaktif, kelas kosong), hunian tempat tidur, sinkron SIMGOS, dan galat kirim — tidak menulis apa pun."
        progress={checking ? "Memeriksa…" : null}
        outcome={checking ? undefined : outcome}
        primary={{ label: check ? "Periksa ulang" : "Periksa", onClick: () => void runCheck() }}
        lockReason={null}
        running={checking}
        buttonRef={() => {}}
      >
        {check && <CheckList check={check} current={level.id} openPayload={openPayload} />}
      </ToolCard>
      <StageChain
        stages={FLOW}
        current={level.label}
        label="Alur lokasi"
        lead="Alur lokasi — tiap jenjang dikirim setelah induknya terkirim; Encounter memakai lokasi paling rinci yang sudah terkirim:"
        className="space-y-1.5 px-1"
      />
    </>
  );
}

/** Hasil periksa: cakupan · jenjang aktif · jenjang lain · sinkron & riwayat. */
export function CheckList({
  check,
  current,
  openPayload,
}: {
  check: LocationCheck;
  current: LevelId;
  openPayload?: (key: string) => void;
}) {
  const { room, kamar, bed, sync } = check;
  const failTotal = check.failures.reduce((s, f) => s + f.total, 0);
  // Chip kunci membuka dialog Payload panel aktif → hanya untuk jenjang aktif.
  const open = (id: LevelId) => (id === current ? openPayload : undefined);
  const lastKamar = dateOnly(sync.kamar.lastAt);
  const lastBed = dateOnly(sync.bed.lastAt);
  const eventText =
    sync.eventEnabled === null
      ? "tidak terbaca"
      : sync.eventEnabled
        ? `aktif${sync.intervalMin ? `, tiap ${fmt(sync.intervalMin)} menit` : ""}`
        : "MATI";

  return (
    <div className="space-y-3 pl-9.5">
      <CheckGroup label="Cakupan (dari yang aktif)">
        <li className="@3xl/sync:col-span-2">
          <LevelMeters check={check} current={current} />
        </li>
      </CheckGroup>

      <CheckGroup label="Ruangan">
        <CheckItem
          icon={room.inactive ? CircleOffIcon : CircleCheckIcon}
          tone={room.inactive ? "info" : "ok"}
          count={room.inactive}
          label="belum terkirim — ruangan nonaktif"
          hint={
            room.inactive
              ? "Ruangan sudah nonaktif (atau terhapus) di master SIMGOS — umumnya ruangan uji coba. Tidak perlu dikirim."
              : "Tidak ada ruangan nonaktif yang tertunda."
          }
          keys={room.keys.inactive}
          keyLabel="Kode"
          openPayload={open("room")}
        />
        <CheckItem
          icon={room.ready ? SendIcon : CircleCheckIcon}
          tone={room.ready ? "info" : "ok"}
          count={room.ready + room.held}
          label="ruangan aktif belum terkirim"
          hint={
            room.ready + room.held
              ? `${fmt(room.ready)} siap lewat Kirim antrian${room.held ? `, ${fmt(room.held)} tertahan flag kirim SIMGOS (induk belum terkirim saat dibuat)` : ""}.`
              : "Semua ruangan aktif yang punya baris Location sudah terkirim."
          }
          keys={[...(room.keys.ready ?? []), ...(room.keys.held ?? [])]}
          keyLabel="Kode"
          openPayload={open("room")}
        />
        <CheckItem
          icon={room.noRowWaitingOrg + room.noRowOther.length ? NetworkIcon : CircleCheckIcon}
          tone={room.noRowWaitingOrg ? "warn" : room.noRowOther.length ? "info" : "ok"}
          className={WIDE}
          count={room.noRowWaitingOrg + room.noRowOther.length}
          label={`dari ${fmt(room.masterActive)} ruangan aktif di master belum punya baris Location`}
          hint={
            room.noRowWaitingOrg + room.noRowOther.length ? (
              <>
                {room.noRowWaitingOrg
                  ? `${fmt(room.noRowWaitingOrg)} menunggu Organization-nya terkirim — baris Location dibuat trigger SIMGOS setelah itu. `
                  : null}
                {room.noRowOther.length
                  ? `${room.noRowOther.includes("1") ? "Lokasi induk rumah sakit (kode 1)" : `Kode ${room.noRowOther.join(", ")}`} belum punya baris meski Organization-nya terkirim — hanya informasi. `
                  : null}
                {room.noRowWaitingOrg ? (
                  <Link href="/organization" className={CHECK_LINK_CLASS}>
                    Buka Organization
                  </Link>
                ) : null}
              </>
            ) : (
              "Setiap ruangan aktif di master sudah punya baris Location."
            )
          }
        />
      </CheckGroup>

      <CheckGroup label="Kamar">
        <ParentWait level={kamar} parent="Ruangan" keyLabel="ID kamar" openPayload={open("kamar")} />
        <CheckItem
          icon={kamar.noClass ? TagIcon : CircleCheckIcon}
          tone={kamar.noClass ? "warn" : "ok"}
          count={kamar.noClass}
          label="tanpa kelas layanan"
          hint={
            kamar.noClass
              ? "Kelas kamar di master tidak terpetakan ke kelas layanan Satu Sehat — SIMGOS menahan kirimnya (flag 0). Isi kelas kamar di SIMGOS; baris bertanda chip Kosong di kolom Kelas."
              : "Semua kamar belum terkirim punya kelas layanan."
          }
          keys={kamar.keys.held}
          keyLabel="ID kamar"
          openPayload={open("kamar")}
        />
        <ReadyItem level={kamar} keyLabel="ID kamar" openPayload={open("kamar")} />
        <NotedItem level={kamar} />
      </CheckGroup>

      <CheckGroup label="Tempat tidur">
        <ReadyItem level={bed} keyLabel="ID tempat tidur" openPayload={open("bed")} />
        <ParentWait level={bed} parent="Kamar" keyLabel="ID tempat tidur" openPayload={open("bed")} />
        <CheckItem
          icon={bed.inactive ? CircleOffIcon : CircleCheckIcon}
          tone="info"
          count={bed.inactive}
          label="nonaktif di master — tidak dikirim"
          hint="Tempat tidur dibatalkan / tidak aktif di SIMGOS. Kirim antrian dan Auto kirim melewatinya."
          keys={bed.keys.inactive}
          keyLabel="ID tempat tidur"
          openPayload={open("bed")}
        />
        <CheckItem
          icon={BedSingleIcon}
          tone="info"
          count={bed.occupancy.kosong + bed.occupancy.reservasi + bed.occupancy.terisi}
          label="tempat tidur aktif — hunian saat ini"
          hint={`${fmt(bed.occupancy.kosong)} kosong (Unoccupied), ${fmt(bed.occupancy.terisi)} terisi${
            bed.occupancy.reservasi ? `, ${fmt(bed.occupancy.reservasi)} reservasi` : ""
          } (Occupied) — dikirim sebagai operationalStatus.`}
        >
          <OccupancyBar occupancy={bed.occupancy} />
        </CheckItem>
        <CheckItem
          icon={bed.changedSinceSent ? RefreshCwIcon : CircleCheckIcon}
          tone="info"
          className={WIDE}
          count={bed.changedSinceSent}
          label="terkirim, lalu berubah lagi di SIMGOS"
          hint={
            bed.changedSinceSent
              ? "SIMGOS menandai ulang tempat tidur ini (flag kirim 1) setelah terkirim — biasanya hunian berganti. Status di Satu Sehat bisa tertinggal; perbarui per baris lewat Payload → Gunakan untuk PUT, atau PATCH operationalStatus."
              : "Tidak ada tempat tidur terkirim yang berubah lagi."
          }
        />
        <NotedItem level={bed} />
      </CheckGroup>

      <CheckGroup label="Sinkron SIMGOS & riwayat kirim">
        <CheckItem
          icon={sync.kamar.pending + sync.bed.pending ? RefreshCwIcon : CircleCheckIcon}
          tone={sync.eventEnabled === false || sync.integrationOn === false ? "warn" : "ok"}
          count={sync.kamar.pending + sync.bed.pending}
          label="perubahan kamar/tempat tidur menunggu sinkron"
          hint={`Sinkron kamar ${lastKamar ?? "—"}${sync.kamar.enabled ? "" : " (nonaktif)"}, tempat tidur ${lastBed ?? "—"}${
            sync.bed.enabled ? "" : " (nonaktif)"
          }. Event SIMGOS ${eventText}${sync.integrationOn === false ? " — integrasi Satu Sehat SIMGOS MATI" : ""}; perubahan kecil wajar tertunda satu siklus.`}
        />
        <CheckItem
          icon={failTotal ? ServerCrashIcon : CircleCheckIcon}
          tone={failTotal ? "info" : "ok"}
          count={failTotal}
          label="permintaan Location gagal tercatat"
          hint={
            check.lastSuccessAt
              ? `Sukses terakhir ${formatDateTime(check.lastSuccessAt)} WITA. Sebagian besar lokasi dikirim pengirim SIMGOS, bukan aplikasi ini.${
                  failTotal ? " Galat terbanyak:" : ""
                }`
              : "Belum ada permintaan Location yang sukses dari aplikasi."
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

function ReadyItem({ level, keyLabel, openPayload }: { level: LevelCheck; keyLabel: string; openPayload?: (key: string) => void }) {
  return (
    <CheckItem
      icon={level.ready ? SendIcon : CircleCheckIcon}
      tone={level.ready ? "info" : "ok"}
      count={level.ready}
      label="siap kirim"
      hint={
        level.ready
          ? "Aktif, induk sudah terkirim — kirim lewat Kirim antrian atau Auto kirim."
          : "Tidak ada baris aktif yang menunggu dikirim."
      }
      keys={level.keys.ready}
      total={level.ready}
      keyLabel={keyLabel}
      openPayload={openPayload}
    />
  );
}

function ParentWait({
  level,
  parent,
  keyLabel,
  openPayload,
}: {
  level: LevelCheck;
  parent: string;
  keyLabel: string;
  openPayload?: (key: string) => void;
}) {
  return (
    <CheckItem
      icon={level.waitingParent ? PauseIcon : CircleCheckIcon}
      tone={level.waitingParent ? "warn" : "ok"}
      count={level.waitingParent}
      label={`menunggu ${parent.toLowerCase()} terkirim`}
      hint={
        level.waitingParent
          ? `partOf kosong karena ${parent.toLowerCase()} induknya belum punya ID. Kirim ${parent.toLowerCase()} itu dulu — SIMGOS lalu mengisi partOf dan menandai baris ini siap.`
          : `Semua baris aktif sudah punya ${parent.toLowerCase()} induk yang terkirim.`
      }
      keys={level.keys.waitingParent}
      keyLabel={keyLabel}
      openPayload={openPayload}
    />
  );
}

function NotedItem({ level }: { level: LevelCheck }) {
  if (!level.noted) return null;
  return (
    <CheckItem
      icon={StickyNoteIcon}
      tone="warn"
      count={level.noted}
      label="bercatatan — dilewati antrean"
      hint="Termasuk catatan kuning otomatis dari kiriman gagal. Hapus catatannya di tabel agar ikut Kirim antrian."
    />
  );
}

/** Meter cakupan per jenjang: terkirim dari baris aktif. */
function LevelMeters({ check, current }: { check: LocationCheck; current: LevelId }) {
  return (
    <ul aria-label="Cakupan per jenjang" className="grid gap-x-4 gap-y-1.5 text-xs @md/sync:grid-cols-3">
      {LEVELS.map((l) => {
        const lv = check[l.id];
        const active = activeOf(lv);
        const pct = active ? Math.min(100, (lv.sent / active) * 100) : 0;
        const full = lv.sent >= active;
        return (
          <li key={l.id} className="space-y-0.5">
            <p className="flex items-baseline justify-between gap-2 text-muted-foreground">
              <span className={cn("truncate", l.id === current && "font-medium text-foreground")}>
                {l.label}
                {l.id === current ? <span className="sr-only"> (jenis yang dibuka)</span> : null}
              </span>
              <span className="text-foreground tabular-nums">
                {fmt(lv.sent)}/{fmt(active)}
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

/** Batang hunian tempat tidur aktif (kosong vs terisi/reservasi). */
function OccupancyBar({ occupancy }: { occupancy: LocationCheck["bed"]["occupancy"] }) {
  const total = occupancy.kosong + occupancy.reservasi + occupancy.terisi;
  if (!total) return null;
  const seg = (n: number) => `${(n / total) * 100}%`;
  return (
    <div className="flex h-1.5 max-w-64 gap-0.5 overflow-hidden rounded-full pt-0" aria-hidden>
      <div className="h-full rounded-full bg-success" style={{ width: seg(occupancy.kosong) }} />
      {occupancy.reservasi > 0 && <div className="h-full rounded-full bg-warning" style={{ width: seg(occupancy.reservasi) }} />}
      <div className="h-full rounded-full bg-info" style={{ width: seg(occupancy.terisi) }} />
    </div>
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
