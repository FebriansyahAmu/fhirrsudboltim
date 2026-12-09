"use client";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  CircleCheckIcon,
  DatabaseIcon,
  HospitalIcon,
  MessageSquareTextIcon,
  NotebookPenIcon,
  PackageCheckIcon,
  PauseIcon,
  PillIcon,
  ReceiptTextIcon,
  ScanSearchIcon,
  SendIcon,
  ServerCrashIcon,
  TagIcon,
  TimerOffIcon,
} from "lucide-react";
import { formatDateTime } from "@/app/components/dashboard/format";
import { StageChain, type ChainStage } from "@/app/components/modules/StageChain";
import { CHECK_LINK_CLASS, CheckItem } from "@/app/components/sync/CheckItem";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import { ToolCard, type ToolOutcome } from "@/app/components/sync/ToolCard";

const fmt = (n: number) => n.toLocaleString("id-ID");
const pct = (part: number, total: number) =>
  total > 0 ? `${Math.round((part / total) * 100).toLocaleString("id-ID")}%` : "0%";

/** "2409030013" (YYMMDD…) → "Sep 2024". */
function monthOf(nopen: string | null): string | null {
  const m = nopen ? /^(\d{2})(\d{2})/.exec(nopen) : null;
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return new Date(2000 + Number(m[1]), month - 1, 1).toLocaleDateString("id-ID", { month: "short", year: "numeric" });
}

/** Respons `action: "check"` (baca saja) — lihat lib/dal/medication-statement-check. */
interface MedicationStatementCheck {
  total: number;
  sent: number;
  ready: number;
  readyOk: number;
  held: number;
  waitingMedication: number;
  waitingEncounter: number;
  zeroFrequencyCount: number;
  backlogOldest: string | null;
  backlogLatest: string | null;
  dispenseUnsent: number;
  noTextCount: number;
  outpatientOnInpatient: number;
  outpatientOnEmergency: number;
  latestNopen: string | null;
  failures: { message: string; rule: string | null; total: number; lastAt: string | null }[];
  lastSuccessAt: string | null;
}

const FLOW: readonly ChainStage[] = [
  { label: "MedicationRequest", hint: "resep", href: "/medication-request", icon: ReceiptTextIcon },
  { label: "MedicationDispense", hint: "penyerahan", href: "/medication-dispense", icon: PackageCheckIcon },
  { label: "MedicationStatement", hint: "riwayat pemakaian", href: "/medication-statement", icon: NotebookPenIcon },
];

/**
 * Alat MedicationStatement — hanya "Periksa riwayat obat" (BACA saja,
 * `action: "check"`, otomatis saat dibuka). Riwayat dibuat & disusun ulang
 * trigger SIMGOS dari penyerahan terkirim; penahannya ada di halaman hulu.
 */
export function MedicationStatementTools({ module }: SyncToolsProps) {
  const [check, setCheck] = useState<MedicationStatementCheck | null>(null);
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
      const c = json as unknown as MedicationStatementCheck;
      setCheck(c);
      const unsent = c.total - c.sent;
      if (unsent === 0) {
        setOutcome({ tone: "ok", text: `Semua ${fmt(c.total)} riwayat obat terkirim.` });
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
        title="Periksa riwayat obat"
        description="Cek riwayat yang siap dikirim beserta rentang antreannya, penahan (Medication, Encounter, penyerahan hulu), isi payload SIMGOS, dan galat kirim. Riwayat disusun SIMGOS dari penyerahan terkirim — tidak menulis apa pun."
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
        current="MedicationStatement"
        label="Alur farmasi"
        lead="Alur farmasi — riwayat pemakaian dibuat SIMGOS begitu penyerahan obat terkirim:"
        className="space-y-1.5 px-1"
      />
    </>
  );
}

/** Hasil periksa dalam tiga kelompok: kirim riwayat · isi payload · riwayat kirim. */
function CheckList({ check }: { check: MedicationStatementCheck }) {
  const unsent = check.total - check.sent;
  const failTotal = check.failures.reduce((s, f) => s + f.total, 0);
  const from = monthOf(check.backlogOldest);
  const to = monthOf(check.backlogLatest);
  const range = from && to ? (from === to ? from : `${from} – ${to}`) : null;
  const misCategorized = check.outpatientOnInpatient + check.outpatientOnEmergency;
  return (
    <div className="space-y-3 pl-9.5">
      <CheckGroup label="Kirim riwayat">
        <CheckItem
          icon={check.readyOk ? SendIcon : CircleCheckIcon}
          tone={check.readyOk ? "info" : "ok"}
          className={WIDE}
          count={check.readyOk}
          label={range ? `siap & lengkap · antrean ${range}` : "siap & lengkap"}
          hint={
            check.readyOk
              ? "Medication & Encounter acuannya sudah terkirim — kirim lewat Kirim antrian atau Auto kirim. Antrean mencakup kunjungan lama, jadi kosongkan filter tanggal panel agar semuanya ikut."
              : unsent === 0
                ? "Semua riwayat sudah terkirim."
                : "Tidak ada riwayat yang lolos — lihat penahan di bawah."
          }
        />
        <CheckItem
          icon={check.dispenseUnsent ? PackageCheckIcon : CircleCheckIcon}
          tone={check.dispenseUnsent ? "info" : "ok"}
          count={check.dispenseUnsent}
          label="penyerahan hulu belum terkirim"
          hint={
            check.dispenseUnsent ? (
              <>
                Riwayatnya belum dibuat SIMGOS — baris muncul begitu penyerahan terkirim.{" "}
                <Link href="/medication-dispense" className={CHECK_LINK_CLASS}>
                  Buka MedicationDispense
                </Link>
              </>
            ) : (
              "Semua penyerahan sudah terkirim dan punya riwayat."
            )
          }
        />
        <CheckItem
          icon={check.held ? PauseIcon : CircleCheckIcon}
          tone={check.held ? "warn" : "ok"}
          count={check.held}
          label="ditahan SIMGOS"
          hint={
            check.held
              ? "send = 0 — SIMGOS menahan riwayat yang obat atau Encounter-nya belum terbentuk."
              : "Tidak ada riwayat belum terkirim yang ditahan SIMGOS."
          }
        />
        {check.waitingMedication > 0 && (
          <CheckItem
            icon={PillIcon}
            tone="info"
            count={check.waitingMedication}
            label="menunggu Medication"
            hint={
              <>
                Obat penyerahannya belum terkirim.{" "}
                <Link href="/medication" className={CHECK_LINK_CLASS}>
                  Buka Medication
                </Link>
              </>
            }
          />
        )}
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
        {check.zeroFrequencyCount > 0 && (
          <CheckItem
            icon={TimerOffIcon}
            tone="warn"
            count={check.zeroFrequencyCount}
            label="frekuensi aturan pakai 0"
            hint="Signa penyerahan kosong di SIMGOS → jadwal “0 × per hari”. Periksa signa di SIMGOS sebelum dikirim."
          />
        )}
      </CheckGroup>

      <CheckGroup label="Isi payload (seluruh riwayat)">
        <CheckItem
          icon={check.noTextCount ? MessageSquareTextIcon : CircleCheckIcon}
          tone={check.noTextCount ? "info" : "ok"}
          count={check.noTextCount}
          label={`tanpa teks aturan pakai (${pct(check.noTextCount, check.total)})`}
          hint="Jadwal selalu terisi dari signa, tetapi keterangannya kosong — tetap diterima Satu Sehat."
        />
        <CheckItem
          icon={misCategorized ? TagIcon : CircleCheckIcon}
          tone={misCategorized ? "info" : "ok"}
          count={misCategorized}
          label="kategori Rawat jalan pada kunjungan rawat inap / IGD"
          hint={
            misCategorized
              ? `SIMGOS selalu mengisi kategori Rawat jalan — termasuk ${fmt(check.outpatientOnInpatient)} kunjungan rawat inap dan ${fmt(check.outpatientOnEmergency)} kunjungan IGD. Diterima Satu Sehat; hanya informasi.`
              : "Kategori riwayat sesuai kelas kunjungannya."
          }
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
              : "Belum ada kiriman MedicationStatement yang sukses."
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

function FailureList({ failures }: { failures: MedicationStatementCheck["failures"] }) {
  return (
    <ul aria-label="Galat kirim terbanyak" className={SUB_LIST}>
      {failures.map((f, i) => (
        <li key={i} className="text-pretty">
          <span className={SUB_COUNT}>{fmt(f.total)}×</span>{" "}
          {f.rule ? <span className="font-mono text-[11px] text-foreground">Rule {f.rule}</span> : null}
          {f.rule ? " — " : ""}
          {f.message}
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
