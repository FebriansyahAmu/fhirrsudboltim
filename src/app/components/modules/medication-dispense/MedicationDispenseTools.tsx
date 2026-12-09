"use client";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  CircleCheckIcon,
  ClipboardCheckIcon,
  DatabaseIcon,
  HospitalIcon,
  MessageSquareTextIcon,
  NotebookPenIcon,
  PackageCheckIcon,
  PillIcon,
  ReceiptTextIcon,
  RulerIcon,
  ScanSearchIcon,
  SendIcon,
  ServerCrashIcon,
  TimerOffIcon,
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

/** Respons `action: "check"` (baca saja) — lihat lib/dal/medication-dispense-check. */
interface MedicationDispenseCheck {
  total: number;
  sent: number;
  ready: number;
  readyOk: number;
  readyNoUnit: number;
  readyNoAuth: number;
  noUnitCount: number;
  blockedDrugs: { barang: number; name: string; rows: number; noBza: boolean }[];
  noAuthCount: number;
  noAuthNoOrder: number;
  noAuthRequestMissing: number;
  noAuthRequestUnsent: number;
  noAuthRequestSent: number;
  dispenseAuthFillable: number;
  noPerformerCount: number;
  waitingEncounter: number;
  waitingMedication: number;
  zeroFrequencyCount: number;
  noInstructionCount: number;
  latestNopen: string | null;
  statementTotal: number;
  statementSent: number;
  failures: { message: string; rule: string | null; total: number; lastAt: string | null }[];
  lastSuccessAt: string | null;
}

const FLOW: readonly ChainStage[] = [
  { label: "MedicationRequest", hint: "resep", href: "/medication-request", icon: ReceiptTextIcon },
  { label: "QuestionnaireResponse", hint: "pengkajian resep", href: "/questionnaire-response", icon: ClipboardCheckIcon },
  { label: "MedicationDispense", hint: "penyerahan", href: "/medication-dispense", icon: PackageCheckIcon },
  { label: "MedicationStatement", hint: "riwayat pemakaian", href: "/medication-statement", icon: NotebookPenIcon },
];

/** Arti aturan Satu Sehat yang muncul di log penyerahan. */
const RULE_HINT: Record<string, string> = {
  "10050": "satuan jumlah tanpa sistem (quantity.system)",
  "10357": "satuan dosis tanpa sistem (doseQuantity.system)",
  "10393": "resep wajib (authorizingPrescription)",
  "20002": "duplikat — penyerahan sudah ada di Satu Sehat",
};

/**
 * Alat MedicationDispense — hanya "Periksa penyerahan" (BACA saja,
 * `action: "check"`, otomatis saat dibuka). Penyerahan dibuat & disusun ulang
 * trigger SIMGOS; penahannya (satuan BZA, apoteker, resep) diperbaiki di master
 * SIMGOS atau di halaman hulu — di sini hanya dijelaskan & ditautkan.
 */
export function MedicationDispenseTools({ module }: SyncToolsProps) {
  const [check, setCheck] = useState<MedicationDispenseCheck | null>(null);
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
      const c = json as unknown as MedicationDispenseCheck;
      setCheck(c);
      const unsent = c.total - c.sent;
      if (unsent === 0) {
        setOutcome({ tone: "ok", text: `Semua ${fmt(c.total)} penyerahan terkirim.` });
        return;
      }
      const parts = [
        `${fmt(c.readyOk)} siap & lengkap`,
        c.readyNoUnit > 0 ? `${fmt(c.readyNoUnit)} siap tapi satuannya kosong (pasti ditolak)` : null,
        `${fmt(unsent)} belum terkirim`,
        `${fmt(c.sent)} dari ${fmt(c.total)} terkirim`,
      ].filter(Boolean);
      setOutcome({ tone: c.readyNoUnit > 0 || (c.ready > 0 && c.readyOk === 0) ? "warn" : "ok", text: `${parts.join(" · ")}.` });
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
        title="Periksa penyerahan"
        description="Cek penyerahan yang benar-benar lolos, satuan obat yang pasti ditolak, penyebab penyerahan tanpa resep, apoteker, dan galat kirim terbanyak. Penyerahan disusun SIMGOS — perbaikannya di master SIMGOS atau halaman hulu. Tidak menulis apa pun."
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
        current="MedicationDispense"
        label="Alur farmasi"
        lead="Alur farmasi — penyerahan merujuk resep yang terkirim, lalu menjadi riwayat pemakaian obat:"
        className="space-y-1.5 px-1"
      />
    </>
  );
}

/** Hasil periksa dalam tiga kelompok: kirim penyerahan · aturan pakai · riwayat kirim & hilir. */
function CheckList({ check }: { check: MedicationDispenseCheck }) {
  const unsent = check.total - check.sent;
  const failTotal = check.failures.reduce((s, f) => s + f.total, 0);
  return (
    <div className="space-y-3 pl-9.5">
      <CheckGroup label="Kirim penyerahan">
        <CheckItem
          icon={check.readyOk ? SendIcon : CircleCheckIcon}
          tone={check.readyOk ? "info" : unsent === 0 ? "ok" : "warn"}
          count={check.readyOk}
          label="siap & lengkap"
          hint={
            check.readyOk
              ? "Resep, apoteker, Encounter, obat, dan satuan lengkap — kirim lewat Kirim antrian atau Auto kirim."
              : unsent === 0
                ? "Semua penyerahan sudah terkirim."
                : `Dari ${fmt(check.ready)} baris bertanda siap, tidak ada yang lolos — lihat penahan di bawah.`
          }
        />
        <CheckItem
          icon={check.noPerformerCount ? UserRoundXIcon : CircleCheckIcon}
          tone={check.noPerformerCount ? "warn" : "ok"}
          count={check.noPerformerCount}
          label="tanpa apoteker"
          hint={
            check.noPerformerCount ? (
              <>
                NIP petugas farmasi belum terpetakan ke Practitioner — SIMGOS menahan penyerahan ini (send = 0).{" "}
                <Link href="/practitioner" className={CHECK_LINK_CLASS}>
                  Buka Practitioner
                </Link>
              </>
            ) : (
              "Semua penyerahan belum terkirim punya apoteker."
            )
          }
        />
        <CheckItem
          icon={check.noUnitCount ? RulerIcon : CircleCheckIcon}
          tone={check.noUnitCount ? "fail" : "ok"}
          className={WIDE}
          count={check.noUnitCount}
          label={check.readyNoUnit ? `satuan tanpa sistem (${fmt(check.readyNoUnit)} bertanda siap)` : "satuan tanpa sistem"}
          hint={
            check.noUnitCount
              ? "Ditolak Satu Sehat (Rule 10050 jumlah / 10357 dosis). Satuan BZA obat di master SIMGOS belum dipilih atau obatnya belum punya data BZA — petakan di sana; tidak bisa diperbaiki di sini."
              : "Semua penyerahan belum terkirim punya satuan bersistem."
          }
        >
          {check.blockedDrugs.length > 0 && <DrugList drugs={check.blockedDrugs} />}
        </CheckItem>
        <CheckItem
          icon={check.noAuthCount ? ReceiptTextIcon : CircleCheckIcon}
          tone={check.noAuthCount ? "warn" : "ok"}
          className={WIDE}
          count={check.noAuthCount}
          label={check.readyNoAuth ? `tanpa resep (${fmt(check.readyNoAuth)} bertanda siap)` : "tanpa resep"}
          hint={
            check.noAuthCount
              ? "authorizingPrescription wajib (Rule 10393) — panel menahannya sebagai Menunggu MedicationRequest. Penyebabnya:"
              : "Semua penyerahan belum terkirim sudah merujuk resepnya."
          }
        >
          {check.noAuthCount > 0 && <AuthBreakdown check={check} />}
        </CheckItem>
        <CheckItem
          icon={check.waitingEncounter ? HospitalIcon : CircleCheckIcon}
          tone={check.waitingEncounter ? "info" : "ok"}
          count={check.waitingEncounter}
          label="menunggu Encounter"
          hint={
            check.waitingEncounter ? (
              <>
                Encounter kunjungannya belum terkirim.{" "}
                <Link href="/encounter" className={CHECK_LINK_CLASS}>
                  Buka Encounter
                </Link>
              </>
            ) : (
              "Semua penyerahan belum terkirim sudah punya Encounter terkirim."
            )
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
        {check.zeroFrequencyCount > 0 && (
          <CheckItem
            icon={TimerOffIcon}
            tone="warn"
            count={check.zeroFrequencyCount}
            label="frekuensi aturan pakai 0"
            hint="Signa resep kosong di SIMGOS → jadwal “0 × per 0 hari” dan dosis 0. Periksa signa di SIMGOS sebelum dikirim."
          />
        )}
      </CheckGroup>

      <CheckGroup label="Aturan pakai (seluruh penyerahan)">
        <CheckItem
          icon={check.noInstructionCount ? MessageSquareTextIcon : CircleCheckIcon}
          tone={check.noInstructionCount ? "info" : "ok"}
          count={check.noInstructionCount}
          label={`tanpa teks aturan pakai (${pct(check.noInstructionCount, check.total)})`}
          hint="Jadwal & dosis selalu terisi dari signa, tetapi keterangan penyerahan kosong — tetap diterima, hanya kurang informatif bagi pasien."
        />
      </CheckGroup>

      <CheckGroup label="Riwayat kirim & hilir">
        <CheckItem
          icon={failTotal ? ServerCrashIcon : CircleCheckIcon}
          tone={failTotal ? "warn" : "ok"}
          count={failTotal}
          label="kiriman gagal tercatat"
          hint={
            check.lastSuccessAt
              ? `Kirim sukses terakhir ${formatDateTime(check.lastSuccessAt)} WITA. Galat terbanyak:`
              : "Belum ada kiriman MedicationDispense yang sukses."
          }
        >
          {check.failures.length > 0 && <FailureList failures={check.failures} />}
        </CheckItem>
        <CheckItem
          icon={NotebookPenIcon}
          tone={check.statementSent < check.statementTotal ? "info" : "ok"}
          count={check.statementSent}
          label={`MedicationStatement terkirim dari ${fmt(check.statementTotal)}`}
          hint={
            <>
              Riwayat pemakaian obat dibuat SIMGOS begitu penyerahan terkirim.{" "}
              <Link href="/medication-statement" className={CHECK_LINK_CLASS}>
                Buka MedicationStatement
              </Link>
            </>
          }
        />
      </CheckGroup>
    </div>
  );
}

/** Butir berisi daftar panjang → selebar dua kolom (tak menyisakan ruang kosong di sebelahnya). */
const WIDE = "@3xl/sync:col-span-2";

const SUB_LIST = "space-y-0.5 pt-0.5 text-muted-foreground";
const SUB_COUNT = "font-medium text-foreground tabular-nums";

/** Pecahan penyebab "tanpa resep" — angka + penjelasan + tautan perbaikan. */
function AuthBreakdown({ check }: { check: MedicationDispenseCheck }) {
  const rows: { count: number; text: ReactNode }[] = [
    {
      count: check.noAuthRequestMissing,
      text: (
        <>
          resepnya belum dibangun — obat resep di hulu belum terkirim (
          <Link href="/medication" className={CHECK_LINK_CLASS}>
            Medication
          </Link>
          )
        </>
      ),
    },
    {
      count: check.noAuthRequestSent,
      text: "resepnya sudah terkirim, tetapi penyerahan tak pernah disusun ulang (resep tertaut lewat REF; trigger resep hanya memicu jalur order detil)",
    },
    {
      count: check.noAuthRequestUnsent,
      text: (
        <>
          resepnya belum terkirim (
          <Link href="/medication-request" className={CHECK_LINK_CLASS}>
            MedicationRequest
          </Link>
          )
        </>
      ),
    },
    { count: check.noAuthNoOrder, text: "tanpa order resep elektronik — tidak akan tertaut" },
  ];
  return (
    <ul aria-label="Penyebab penyerahan tanpa resep" className={SUB_LIST}>
      {rows
        .filter((r) => r.count > 0)
        .map((r, i) => (
          <li key={i} className="text-pretty">
            <span className={SUB_COUNT}>{fmt(r.count)}</span> {r.text}
          </li>
        ))}
    </ul>
  );
}

/** Obat penyebab satuan kosong — nama, jumlah baris, dan jenis masalah BZA (teks, bukan warna). */
function DrugList({ drugs }: { drugs: MedicationDispenseCheck["blockedDrugs"] }) {
  return (
    <ul aria-label="Obat dengan satuan BZA bermasalah" className="flex flex-wrap gap-1 pt-0.5">
      {drugs.map((d) => (
        // Blok teks biasa (bukan flex + truncate) → nama obat tetap utuh, membungkus di layar sempit.
        <li key={d.barang} className="max-w-full rounded-md bg-danger-muted/60 px-1.5 py-0.5 text-[11px] text-pretty text-foreground">
          {d.name}{" "}
          <span className="text-muted-foreground">
            · {d.noBza ? "belum ada BZA" : "satuan BZA kosong"} · <span className="tabular-nums">{fmt(d.rows)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function FailureList({ failures }: { failures: MedicationDispenseCheck["failures"] }) {
  return (
    <ul aria-label="Galat kirim terbanyak" className={SUB_LIST}>
      {failures.map((f, i) => (
        <li key={i} className="text-pretty">
          <span className={SUB_COUNT}>{fmt(f.total)}×</span>{" "}
          {f.rule ? <span className="font-mono text-[11px] text-foreground">Rule {f.rule}</span> : null}
          {f.rule ? " — " : ""}
          {(f.rule && RULE_HINT[f.rule]) || f.message}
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
