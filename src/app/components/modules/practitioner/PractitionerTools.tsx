"use client";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import {
  BadgeCheckIcon,
  BriefcaseBusinessIcon,
  CircleCheckIcon,
  DatabaseIcon,
  FingerprintIcon,
  HistoryIcon,
  IdCardIcon,
  RefreshCwIcon,
  ScanSearchIcon,
  SearchXIcon,
  StethoscopeIcon,
  StickyNoteIcon,
  UserRoundXIcon,
} from "lucide-react";
import { formatDateTime } from "@/app/components/dashboard/format";
import { CheckItem } from "@/app/components/sync/CheckItem";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import { ToolCard, type ToolOutcome } from "@/app/components/sync/ToolCard";
import { cn } from "@/lib/utils";

const fmt = (n: number) => n.toLocaleString("id-ID");

interface Group {
  count: number;
  noted: number;
  keys: string[];
}

/** Respons `action: "check"` (baca saja) — lihat lib/dal/practitioner-check. */
export interface PractitionerCheck {
  total: number;
  resolved: number;
  groups: { invalid: Group; orphan: Group; inactive: Group; notFound: Group };
  notFoundByProfesi: { label: string; count: number; nakes: boolean }[];
  doctors: { active: number; resolved: number; noKtp: number };
  staff: { active: number; noKtp: number; withKtp: number; resolved: number; noRow: number };
  profesi: { label: string; total: number; resolved: number }[];
  sync: { lastAt: string | null; enabled: boolean; pending: number; eventEnabled: boolean | null; intervalMin: number | null };
  logs: { searched: number; found: number; notFound: number; lastSearchAt: string | null };
}

/** "2026-10-15T…" → "15 Okt 2026" (tanggal saja; jam sinkron SIMGOS tidak relevan). */
function dateOnly(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Makassar" });
}

/**
 * Alat Practitioner — "Periksa tenaga kesehatan" (BACA saja, `action:
 * "check"`, otomatis saat dibuka). Practitioner tidak dibuat dari faskes, jadi
 * tidak ada alat tulis: yang belum ber-ID diperbaiki di SIMGOS (NIK) atau di
 * SISDMK (registrasi nakes), lalu dicari ulang lewat Cari antrian.
 */
export function PractitionerTools({ module, openPayload }: SyncToolsProps) {
  const [check, setCheck] = useState<PractitionerCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [outcome, setOutcome] = useState<ToolOutcome | undefined>();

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
      const c = json as unknown as PractitionerCheck;
      setCheck(c);
      const unresolved = c.total - c.resolved;
      if (unresolved === 0) {
        setOutcome({ tone: "ok", text: `Semua ${fmt(c.total)} tenaga kesehatan punya ID Satu Sehat.` });
        return;
      }
      const parts = [
        `${fmt(c.resolved)} dari ${fmt(c.total)} punya ID`,
        c.groups.notFound.count ? `${fmt(c.groups.notFound.count)} tidak ditemukan` : null,
        c.groups.invalid.count ? `${fmt(c.groups.invalid.count)} NIK tidak valid` : null,
        c.doctors.active ? `dokter aktif ${fmt(c.doctors.resolved)}/${fmt(c.doctors.active)}` : null,
      ].filter(Boolean);
      const doctorsOk = c.doctors.resolved === c.doctors.active;
      setOutcome({ tone: doctorsOk ? "ok" : "warn", text: `${parts.join(" · ")}.` });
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
    <ToolCard
      icon={ScanSearchIcon}
      group="Baca saja"
      groupIcon={DatabaseIcon}
      title="Periksa tenaga kesehatan"
      description="Cek cakupan ID nakes (dokter aktif, pegawai, per profesi), penyebab yang belum punya ID, sinkron master pegawai SIMGOS, dan riwayat cari — tidak menulis apa pun."
      progress={checking ? "Memeriksa…" : null}
      outcome={checking ? undefined : outcome}
      primary={{ label: check ? "Periksa ulang" : "Periksa", onClick: () => void runCheck() }}
      lockReason={null}
      running={checking}
      buttonRef={() => {}}
    >
      {check && <CheckList check={check} openPayload={openPayload} />}
    </ToolCard>
  );
}

/** Hasil periksa: cakupan · belum punya ID · sinkron master · riwayat cari. */
export function CheckList({ check, openPayload }: { check: PractitionerCheck; openPayload?: (key: string) => void }) {
  const { groups, doctors, staff, sync, logs } = check;
  const nakesNotFound = check.notFoundByProfesi.filter((p) => p.nakes).reduce((s, p) => s + p.count, 0);
  const notedTotal = groups.invalid.noted + groups.orphan.noted + groups.inactive.noted + groups.notFound.noted;
  const doctorsOk = doctors.resolved === doctors.active;
  const lastSync = dateOnly(sync.lastAt);
  return (
    <div className="space-y-3 pl-9.5">
      <CheckGroup label="Cakupan ID nakes">
        <CheckItem
          icon={doctorsOk ? CircleCheckIcon : StethoscopeIcon}
          tone={doctorsOk ? "ok" : "warn"}
          count={doctors.resolved}
          label={`dari ${fmt(doctors.active)} dokter aktif punya ID`}
          hint={
            doctorsOk
              ? "Semua dokter aktif bisa dirujuk sebagai performer/requester/participant di resource klinis."
              : `${fmt(doctors.active - doctors.resolved)} dokter aktif belum punya ID — rujukan dokter itu di resource klinis akan kosong.${
                  doctors.noKtp ? ` ${fmt(doctors.noKtp)} tanpa KTP di SIMGOS.` : ""
                }`
          }
        />
        <CheckItem
          icon={BadgeCheckIcon}
          tone={staff.resolved === staff.withKtp ? "ok" : "info"}
          count={staff.resolved}
          label={`dari ${fmt(staff.withKtp)} pegawai aktif ber-KTP punya ID`}
          hint={
            staff.noKtp
              ? `${fmt(staff.noKtp)} pegawai aktif tanpa KTP di SIMGOS — tidak punya baris practitioner, jadi tidak bisa dicari.`
              : "Semua pegawai aktif punya KTP di SIMGOS."
          }
        >
          {check.profesi.length > 0 && <ProfesiMeters rows={check.profesi} />}
        </CheckItem>
      </CheckGroup>

      <CheckGroup label="Belum punya ID">
        <CheckItem
          icon={groups.notFound.count ? SearchXIcon : CircleCheckIcon}
          tone={nakesNotFound ? "warn" : groups.notFound.count ? "info" : "ok"}
          className={WIDE}
          count={groups.notFound.count}
          label="tidak ditemukan di Satu Sehat"
          hint={
            groups.notFound.count
              ? "Pegawai aktif dengan NIK valid yang belum terdaftar sebagai nakes di SISDMK. Staf Administrasi wajar tidak ditemukan; nakes perlu didaftarkan/diverifikasi di SISDMK lalu dicari ulang."
              : "Semua pegawai aktif ber-NIK valid sudah ditemukan."
          }
          keys={groups.notFound.keys}
          keyLabel="NIK"
          openPayload={openPayload}
        >
          {check.notFoundByProfesi.length > 0 && (
            <ul aria-label="Tidak ditemukan per profesi" className={SUB_LIST}>
              {check.notFoundByProfesi.map((p) => (
                <li key={p.label}>
                  <span className={SUB_COUNT}>{fmt(p.count)}</span> {p.label}
                  {p.nakes ? "" : " — wajar, bukan nakes"}
                </li>
              ))}
            </ul>
          )}
        </CheckItem>
        <CheckItem
          icon={groups.invalid.count ? FingerprintIcon : CircleCheckIcon}
          tone={groups.invalid.count ? "warn" : "ok"}
          count={groups.invalid.count}
          label="NIK tidak valid"
          hint={
            groups.invalid.count
              ? "Bukan 16 digit — tidak bisa dicari dan dilewati Cari antrian. Perbaiki nomor KTP pegawai di SIMGOS; sinkron master membuat baris baru dengan NIK benar."
              : "Semua NIK berformat 16 digit."
          }
          keys={groups.invalid.keys}
          keyLabel="NIK"
          openPayload={openPayload}
        />
        <CheckItem
          icon={groups.inactive.count ? UserRoundXIcon : CircleCheckIcon}
          tone={groups.inactive.count ? "info" : "ok"}
          count={groups.inactive.count}
          label="pegawai nonaktif"
          hint={
            groups.inactive.count
              ? "Tidak lagi dirujuk resource klinis baru — boleh diabaikan."
              : "Tidak ada pegawai nonaktif yang belum punya ID."
          }
          keys={groups.inactive.keys}
          keyLabel="NIK"
          openPayload={openPayload}
        />
        <CheckItem
          icon={groups.orphan.count ? IdCardIcon : CircleCheckIcon}
          tone={groups.orphan.count ? "info" : "ok"}
          count={groups.orphan.count}
          label="NIK tanpa pegawai"
          hint={
            groups.orphan.count
              ? "NIK valid tetapi tidak cocok dengan KTP pegawai mana pun (KTP diganti) — baris lama, tidak dirujuk."
              : "Semua NIK valid cocok dengan KTP pegawai."
          }
          keys={groups.orphan.keys}
          keyLabel="NIK"
          openPayload={openPayload}
        />
        <CheckItem
          icon={notedTotal ? StickyNoteIcon : CircleCheckIcon}
          tone={notedTotal ? "info" : "ok"}
          count={notedTotal}
          label="bercatatan — dilewati antrean"
          hint={
            notedTotal
              ? "Termasuk catatan kuning otomatis dari pencarian yang tidak menemukan hasil. Hapus catatannya di tabel untuk mencari lagi."
              : "Tidak ada baris belum ber-ID yang bercatatan."
          }
        />
      </CheckGroup>

      <CheckGroup label="Sinkron master pegawai (SIMGOS)">
        <CheckItem
          icon={sync.pending ? RefreshCwIcon : CircleCheckIcon}
          tone={!sync.enabled || sync.eventEnabled === false ? "warn" : sync.pending ? "info" : "ok"}
          count={sync.pending}
          label="pegawai berubah setelah sinkron terakhir"
          hint={`${lastSync ? `Sinkron terakhir ${lastSync}` : "Tanggal sinkron tidak diketahui"}${
            sync.enabled ? "" : " · sinkron pegawai nonaktif"
          }. Event SIMGOS ${
            sync.eventEnabled === null
              ? "tidak terbaca"
              : sync.eventEnabled
                ? `aktif${sync.intervalMin ? `, tiap ${fmt(sync.intervalMin)} menit` : ""}`
                : "MATI"
          } — membuat baris practitioner untuk pegawai ber-KTP yang baru/berubah.`}
        />
        <CheckItem
          icon={staff.noRow ? UserRoundXIcon : CircleCheckIcon}
          tone={staff.noRow ? "warn" : "ok"}
          count={staff.noRow}
          label="pegawai aktif ber-KTP tanpa baris practitioner"
          hint={
            staff.noRow
              ? "Belum dibuat sinkron master — tunggu event berikutnya; bila menetap, periksa sinkronisasi #3 di SIMGOS."
              : "Setiap pegawai aktif ber-KTP sudah punya baris practitioner."
          }
        />
      </CheckGroup>

      <CheckGroup label="Riwayat cari dari aplikasi">
        <CheckItem
          icon={logs.searched ? HistoryIcon : BriefcaseBusinessIcon}
          tone="info"
          className={WIDE}
          count={logs.searched}
          label="NIK pernah dicari dari aplikasi"
          hint={
            logs.searched
              ? `${fmt(logs.found)} ditemukan, ${fmt(logs.notFound)} tidak (hasil terakhir per NIK)${
                  logs.lastSearchAt ? ` · terakhir ${formatDateTime(logs.lastSearchAt)} WITA` : ""
                }. Sebagian besar ID diisi bridge SIMGOS, bukan dari aplikasi.`
              : "Belum ada pencarian Practitioner dari aplikasi — ID diisi bridge SIMGOS."
          }
        />
      </CheckGroup>
    </div>
  );
}

/** Meter cakupan per profesi (pegawai aktif ber-KTP): teks + batang tipis. */
function ProfesiMeters({ rows }: { rows: PractitionerCheck["profesi"] }) {
  return (
    <ul aria-label="Cakupan per profesi" className="grid gap-x-4 gap-y-1 pt-1 @md/sync:grid-cols-2">
      {rows.map((p) => {
        const pct = p.total ? (p.resolved / p.total) * 100 : 0;
        const full = p.resolved === p.total;
        return (
          <li key={p.label} className="space-y-0.5">
            <p className="flex items-baseline justify-between gap-2 text-muted-foreground">
              <span className="truncate">{p.label}</span>
              <span className="text-foreground tabular-nums">
                {fmt(p.resolved)}/{fmt(p.total)}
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
