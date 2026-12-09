"use client";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  CircleCheckIcon,
  DatabaseIcon,
  HospitalIcon,
  MessageSquareTextIcon,
  ScanSearchIcon,
  SendIcon,
  ServerCrashIcon,
  StickyNoteIcon,
  TagIcon,
  TriangleAlertIcon,
  UserRoundIcon,
  UserRoundXIcon,
} from "lucide-react";
import { formatDateTime } from "@/app/components/dashboard/format";
import { StageChain, type ChainStage } from "@/app/components/modules/StageChain";
import { CHECK_LINK_CLASS, CheckItem } from "@/app/components/sync/CheckItem";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import { ToolCard, type ToolOutcome } from "@/app/components/sync/ToolCard";

const fmt = (n: number) => n.toLocaleString("id-ID");
const pct = (part: number, total: number) =>
  total > 0 ? `${Math.round((part / total) * 100).toLocaleString("id-ID")}%` : "0%";

/** "2411270008" (YYMMDD…) → "Nov 2024". */
function monthOf(nopen: string | null): string | null {
  const m = nopen ? /^(\d{2})(\d{2})/.exec(nopen) : null;
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return new Date(2000 + Number(m[1]), month - 1, 1).toLocaleDateString("id-ID", { month: "short", year: "numeric" });
}

/** Respons `action: "check"` (baca saja) — lihat lib/dal/allergy-intolerance-check. */
interface AllergyIntoleranceCheck {
  total: number;
  sent: number;
  readyOk: number;
  noCategory: number;
  waitingEncounter: number;
  waitingPatient: number;
  staleEncounter: number;
  stalePatient: number;
  noted: number;
  notedYellow: number;
  held: number;
  backlogOldest: string | null;
  backlogLatest: string | null;
  noKnownAllergy: number;
  noKnownAllergySent: number;
  noTextCount: number;
  latestNopen: string | null;
  failures: { message: string; rule: string | null; total: number; lastAt: string | null }[];
  lastSuccessAt: string | null;
}

const FLOW: readonly ChainStage[] = [
  { label: "Patient", hint: "pasien", href: "/patient", icon: UserRoundIcon },
  { label: "Encounter", hint: "kunjungan", href: "/encounter", icon: HospitalIcon },
  { label: "AllergyIntolerance", hint: "alergi", href: "/allergy", icon: TriangleAlertIcon },
];

/**
 * Alat AllergyIntolerance — hanya "Periksa alergi" (BACA saja,
 * `action: "check"`, otomatis saat dibuka). Rujukan basi diisi saat kirim, jadi
 * tidak ada perbaikan yang perlu menulis ke SIMGOS.
 */
export function AllergyIntoleranceTools({ module }: SyncToolsProps) {
  const [check, setCheck] = useState<AllergyIntoleranceCheck | null>(null);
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
      const c = json as unknown as AllergyIntoleranceCheck;
      setCheck(c);
      const unsent = c.total - c.sent;
      if (unsent === 0) {
        setOutcome({ tone: "ok", text: `Semua ${fmt(c.total)} alergi terkirim.` });
        return;
      }
      const blocked = unsent - c.readyOk;
      const parts = [
        `${fmt(c.readyOk)} siap & lengkap`,
        blocked > 0 ? `${fmt(blocked)} tertahan` : null,
        `${fmt(c.sent)} dari ${fmt(c.total)} terkirim`,
      ].filter(Boolean);
      setOutcome({ tone: blocked > 0 ? "warn" : "ok", text: `${parts.join(" · ")}.` });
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
        title="Periksa alergi"
        description="Cek alergi yang siap dikirim beserta rentang antreannya, penahan (kategori, Encounter, pasien, catatan), isi data SIMGOS, dan galat kirim. Rujukan yang basi di SIMGOS diisi otomatis saat kirim — tidak menulis apa pun."
        progress={checking ? "Memeriksa…" : null}
        outcome={checking ? undefined : outcome}
        primary={{ label: check ? "Periksa ulang" : "Periksa", onClick: () => void runCheck() }}
        lockReason={null}
        running={checking}
        buttonRef={() => {}}
      >
        {check && <CheckList check={check} />}
      </ToolCard>
      <StageChain
        stages={FLOW}
        current="AllergyIntolerance"
        label="Alur alergi"
        lead="Alur alergi — riwayat alergi SIMGOS dikirim pada kunjungan yang sudah terkirim:"
        className="space-y-1.5 px-1"
      />
    </>
  );
}

/** Hasil periksa dalam tiga kelompok: kirim alergi · isi data · riwayat kirim. */
function CheckList({ check }: { check: AllergyIntoleranceCheck }) {
  const unsent = check.total - check.sent;
  const failTotal = check.failures.reduce((s, f) => s + f.total, 0);
  const from = monthOf(check.backlogOldest);
  const to = monthOf(check.backlogLatest);
  const range = from && to ? (from === to ? from : `${from} – ${to}`) : null;
  const stale = check.staleEncounter + check.stalePatient;
  return (
    <div className="space-y-3 pl-9.5">
      <CheckGroup label="Kirim alergi">
        <CheckItem
          icon={check.readyOk ? SendIcon : CircleCheckIcon}
          tone={check.readyOk ? "info" : "ok"}
          className={WIDE}
          count={check.readyOk}
          label={range ? `siap & lengkap · antrean ${range}` : "siap & lengkap"}
          hint={
            check.readyOk
              ? `Pasien & Encounter sudah terkirim — kirim lewat Kirim antrian atau Auto kirim. ${
                  stale
                    ? `Rujukan Encounter (${fmt(check.staleEncounter)}) dan pasien (${fmt(check.stalePatient)}) yang masih kosong di SIMGOS diisi otomatis saat kirim. `
                    : ""
                }Antrean mencakup kunjungan lama, jadi kosongkan filter tanggal panel agar semuanya ikut.`
              : unsent === 0
                ? "Semua alergi sudah terkirim."
                : "Tidak ada alergi yang lolos — lihat penahan di bawah."
          }
        />
        <CheckItem
          icon={check.noCategory ? TagIcon : CircleCheckIcon}
          tone={check.noCategory ? "warn" : "ok"}
          count={check.noCategory}
          label="tanpa kategori"
          hint={
            check.noCategory
              ? "Jenis alergi kosong di riwayat alergi SIMGOS → kategori [null], pasti ditolak (Rule 10075). Isi jenisnya di SIMGOS; baris bertanda chip Kosong di kolom Kategori."
              : "Semua alergi belum terkirim punya kategori."
          }
        />
        <CheckItem
          icon={check.noted ? StickyNoteIcon : CircleCheckIcon}
          tone={check.noted ? "warn" : "ok"}
          count={check.noted}
          label="bercatatan — dilewati antrean"
          hint={
            check.noted
              ? `${check.notedYellow ? `${fmt(check.notedYellow)} catatan kuning otomatis dari kiriman gagal lama (identifier objek — kini sudah dibungkus array). ` : ""}Hapus catatannya di tabel agar ikut Kirim antrian.`
              : "Tidak ada alergi belum terkirim yang bercatatan."
          }
        />
        {check.waitingEncounter > 0 && (
          <CheckItem
            icon={HospitalIcon}
            tone="info"
            count={check.waitingEncounter}
            label="menunggu Encounter"
            hint={
              <>
                Encounter kunjungannya belum terkirim.{" "}
                <Link href="/encounter" className={CHECK_LINK_CLASS}>
                  Buka Encounter
                </Link>
              </>
            }
          />
        )}
        {check.waitingPatient > 0 && (
          <CheckItem
            icon={UserRoundXIcon}
            tone="info"
            count={check.waitingPatient}
            label="menunggu pasien"
            hint={
              <>
                Pasien belum punya ID Satu Sehat.{" "}
                <Link href="/patient" className={CHECK_LINK_CLASS}>
                  Buka Patient
                </Link>
              </>
            }
          />
        )}
      </CheckGroup>

      <CheckGroup label="Isi data (seluruh alergi)">
        <CheckItem
          icon={check.noKnownAllergy ? TriangleAlertIcon : CircleCheckIcon}
          tone={check.noKnownAllergy ? "info" : "ok"}
          className={WIDE}
          count={check.noKnownAllergy}
          label={`“tidak ada alergi” dicatat sebagai alergi aktif (${pct(check.noKnownAllergy, check.total)})`}
          hint={
            check.noKnownAllergy
              ? `Kode No known allergies / Nothing dengan status Aktif + Terkonfirmasi, umumnya berkategori Biologis. Satu Sehat menerimanya (${fmt(check.noKnownAllergySent)} sudah terkirim) — hanya informasi.`
              : "Tidak ada pernyataan “tidak ada alergi”."
          }
        />
        <CheckItem
          icon={check.noTextCount ? MessageSquareTextIcon : CircleCheckIcon}
          tone={check.noTextCount ? "info" : "ok"}
          count={check.noTextCount}
          label={`tanpa keterangan (${pct(check.noTextCount, check.total)})`}
          hint="Deskripsi riwayat alergi kosong atau “-” — opsional, tetap diterima."
        />
      </CheckGroup>

      <CheckGroup label="Riwayat kirim">
        <CheckItem
          icon={failTotal ? ServerCrashIcon : CircleCheckIcon}
          tone={failTotal ? "warn" : "ok"}
          className={WIDE}
          count={failTotal}
          label="kiriman gagal tercatat"
          hint={
            check.lastSuccessAt
              ? `Kirim sukses terakhir ${formatDateTime(check.lastSuccessAt)} WITA.${failTotal ? " Galat terbanyak:" : ""}`
              : "Belum ada kiriman AllergyIntolerance yang sukses."
          }
        >
          {check.failures.length > 0 && <FailureList failures={check.failures} />}
        </CheckItem>
      </CheckGroup>
    </div>
  );
}

/** Butir berteks panjang → selebar dua kolom (tak menyisakan ruang kosong di sebelahnya). */
const WIDE = "@3xl/sync:col-span-2";

const SUB_LIST = "space-y-0.5 pt-0.5 text-muted-foreground";
const SUB_COUNT = "font-medium text-foreground tabular-nums";

/** Pesan galat mentah Satu Sehat → keterangan singkat yang bisa ditindaklanjuti. */
const FAILURE_NOTE: Record<string, string> = {
  unparseable_resource: "identifier dikirim sebagai objek (“expected array”) — sudah diperbaiki, dibungkus array saat kirim",
};

function FailureList({ failures }: { failures: AllergyIntoleranceCheck["failures"] }) {
  return (
    <ul aria-label="Galat kirim terbanyak" className={SUB_LIST}>
      {failures.map((f, i) => (
        <li key={i} className="text-pretty">
          <span className={SUB_COUNT}>{fmt(f.total)}×</span>{" "}
          {f.rule ? <span className="font-mono text-[11px] text-foreground">Rule {f.rule}</span> : null}
          {f.rule ? " — " : ""}
          {FAILURE_NOTE[f.message] ?? f.message}
          {f.lastAt ? (
            <>
              {" "}
              · terakhir <span className="whitespace-nowrap">{formatDateTime(f.lastAt)}</span>
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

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
