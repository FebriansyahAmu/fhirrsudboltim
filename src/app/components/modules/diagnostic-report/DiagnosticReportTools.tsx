"use client";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  CircleCheckIcon,
  DatabaseIcon,
  MessageSquareTextIcon,
  MicroscopeIcon,
  ScanSearchIcon,
  SendIcon,
  ServerCrashIcon,
  StickyNoteIcon,
  UserRoundXIcon,
} from "lucide-react";
import { formatDateTime } from "@/app/components/dashboard/format";
import { LabChain } from "@/app/components/modules/lab/LabChain";
import { CHECK_LINK_CLASS, CheckItem } from "@/app/components/sync/CheckItem";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import { ToolCard, type ToolOutcome } from "@/app/components/sync/ToolCard";
import { categoryMeta } from "./diagnostic-report-options";

const fmt = (n: number) => n.toLocaleString("id-ID");
const pct = (part: number, total: number) =>
  total > 0 ? `${Math.round((part / total) * 100).toLocaleString("id-ID")}%` : "0%";

/** "2611280023" (YYMMDD…) → "Nov 2026". */
function monthOf(nopen: string | null): string | null {
  const m = nopen ? /^(\d{2})(\d{2})/.exec(nopen) : null;
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return new Date(2000 + Number(m[1]), month - 1, 1).toLocaleDateString("id-ID", { month: "short", year: "numeric" });
}

/** Respons `action: "check"` (baca saja) — lihat lib/dal/diagnostic-report-check. */
interface DiagnosticReportCheck {
  total: number;
  sent: number;
  readyOk: number;
  incomplete: number;
  incompleteObs: number;
  noPerformer: number;
  noPerformerFixable: number;
  noted: number;
  notedYellow: number;
  notedNoPerformer: number;
  notedFixable: number;
  held: number;
  backlogOldest: string | null;
  backlogLatest: string | null;
  noConclusion: number;
  categories: { code: string; total: number }[];
  latestNopen: string | null;
  failures: { message: string; rule: string | null; total: number; lastAt: string | null }[];
  lastSuccessAt: string | null;
}

/**
 * Alat DiagnosticReport — hanya "Periksa laporan" (BACA saja,
 * `action: "check"`, otomatis saat dibuka). Performer kosong diisi sakelar
 * Performer default saat kirim, jadi tidak ada perbaikan yang menulis ke SIMGOS.
 */
export function DiagnosticReportTools({ module }: SyncToolsProps) {
  const [check, setCheck] = useState<DiagnosticReportCheck | null>(null);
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
      const c = json as unknown as DiagnosticReportCheck;
      setCheck(c);
      const unsent = c.total - c.sent;
      if (unsent === 0) {
        setOutcome({ tone: "ok", text: `Semua ${fmt(c.total)} laporan terkirim.` });
        return;
      }
      const parts = [
        `${fmt(c.readyOk)} siap & lengkap`,
        c.incomplete ? `${fmt(c.incomplete)} hasil belum lengkap` : null,
        c.noPerformer ? `${fmt(c.noPerformer)} tanpa pelaksana` : null,
        `${fmt(c.sent)} dari ${fmt(c.total)} terkirim`,
      ].filter(Boolean);
      setOutcome({ tone: c.noPerformer || c.incomplete ? "warn" : "ok", text: `${parts.join(" · ")}.` });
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
        title="Periksa laporan"
        description="Cek laporan lab yang siap dikirim beserta rentang antreannya, kelengkapan hasil Observation, pelaksana kosong, catatan, isi data SIMGOS, dan galat kirim — tidak menulis apa pun."
        progress={checking ? "Memeriksa…" : null}
        outcome={checking ? undefined : outcome}
        primary={{ label: check ? "Periksa ulang" : "Periksa", onClick: () => void runCheck() }}
        lockReason={null}
        running={checking}
        buttonRef={() => {}}
      >
        {check && <CheckList check={check} />}
      </ToolCard>
      <LabChain current="DiagnosticReport" className="space-y-1.5 px-1" />
    </>
  );
}

/** Hasil periksa dalam tiga kelompok: kirim laporan · isi data · riwayat kirim. */
function CheckList({ check }: { check: DiagnosticReportCheck }) {
  const unsent = check.total - check.sent;
  const failTotal = check.failures.reduce((s, f) => s + f.total, 0);
  const from = monthOf(check.backlogOldest);
  const to = monthOf(check.backlogLatest);
  const range = from && to ? (from === to ? from : `${from} – ${to}`) : null;
  const noPerformerOld = check.noPerformer - check.noPerformerFixable;
  return (
    <div className="space-y-3 pl-9.5">
      <CheckGroup label="Kirim laporan">
        <CheckItem
          icon={check.readyOk ? SendIcon : CircleCheckIcon}
          tone={check.readyOk ? "info" : "ok"}
          className={WIDE}
          count={check.readyOk}
          label={range ? `siap & lengkap · antrean ${range}` : "siap & lengkap"}
          hint={
            check.readyOk
              ? "Pelaksana ada dan semua Observation lab tindakannya sudah terkirim — kirim lewat Kirim antrian atau Auto kirim. Antrean mencakup kunjungan lama, jadi kosongkan filter tanggal panel agar semuanya ikut."
              : unsent === 0
                ? "Semua laporan sudah terkirim."
                : "Tidak ada laporan yang lolos — lihat penahan di bawah."
          }
        />
        <CheckItem
          icon={check.incomplete ? MicroscopeIcon : CircleCheckIcon}
          tone={check.incomplete ? "info" : "ok"}
          className={WIDE}
          count={check.incomplete}
          label="hasil belum lengkap"
          hint={
            check.incomplete ? (
              <>
                Masih ada {fmt(check.incompleteObs)} Observation lab tindakan yang sama belum terkirim; SIMGOS menambahkannya ke
                hasil laporan begitu terkirim. Tidak menahan antrean — bila dikirim sekarang, laporan hanya memuat hasil yang
                sudah ada. Kirim Observation-nya dulu bila ingin lengkap.{" "}
                <Link href="/observation" className={CHECK_LINK_CLASS}>
                  Buka Observation
                </Link>
              </>
            ) : (
              "Semua laporan belum terkirim sudah memuat seluruh Observation lab-nya."
            )
          }
        />
        <CheckItem
          icon={check.noPerformer ? UserRoundXIcon : CircleCheckIcon}
          tone={check.noPerformer ? "warn" : "ok"}
          className={WIDE}
          count={check.noPerformer}
          label="tanpa pelaksana"
          hint={
            check.noPerformer
              ? `Kunjungan lab tanpa catatan hasil di SIMGOS → tak ada dokter → ditolak (Rule 10384); baris bertanda chip Kosong di kolom Pelaksana. ${
                  check.noPerformerFixable
                    ? `${fmt(check.noPerformerFixable)} data 2026 bisa dikirim dengan sakelar Performer default (Organization RS + dr. Iswanto Korompot, Sp.PK). `
                    : ""
                }${noPerformerOld ? `${fmt(noPerformerOld)} data 2025 tidak diisi — perlu catatan hasil lab di SIMGOS.` : ""}`
              : "Semua laporan belum terkirim punya pelaksana."
          }
        />
        <CheckItem
          icon={check.noted ? StickyNoteIcon : CircleCheckIcon}
          tone={check.noted ? "warn" : "ok"}
          count={check.noted}
          label="bercatatan — dilewati antrean"
          hint={
            check.noted
              ? `${check.notedNoPerformer ? `${fmt(check.notedNoPerformer)} dari kiriman gagal karena pelaksana kosong. ` : ""}${
                  check.notedFixable
                    ? `Aktifkan Performer default, lalu hapus catatan ${fmt(check.notedFixable)} baris 2026 agar ikut Kirim antrian.`
                    : "Hapus catatannya di tabel agar ikut Kirim antrian."
                }`
              : "Tidak ada laporan belum terkirim yang bercatatan."
          }
        />
      </CheckGroup>

      <CheckGroup label="Isi data (seluruh laporan)">
        <CheckItem
          icon={check.noConclusion ? MessageSquareTextIcon : CircleCheckIcon}
          tone={check.noConclusion ? "info" : "ok"}
          count={check.noConclusion}
          label={`tanpa kesimpulan (${pct(check.noConclusion, check.total)})`}
          hint="Catatan dokter atas hasil kosong — opsional, tetap diterima."
        />
        <CheckItem
          icon={CircleCheckIcon}
          tone="ok"
          count={check.categories.length}
          label="kategori pemeriksaan"
          hint={check.categories.length ? "Semua laporan lab berstatus final, kode LOINC:" : "Belum ada laporan."}
        >
          {check.categories.length > 0 && (
            <ul aria-label="Laporan per kategori" className={SUB_LIST}>
              {check.categories.map((c) => (
                <li key={c.code}>
                  <span className={SUB_COUNT}>{fmt(c.total)}</span> {categoryMeta(c.code)?.label ?? c.code}{" "}
                  <span className="font-mono text-[11px]">({c.code})</span>
                </li>
              ))}
            </ul>
          )}
        </CheckItem>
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
              : "Belum ada kiriman DiagnosticReport yang sukses."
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

/** Nomor aturan Satu Sehat → keterangan singkat yang bisa ditindaklanjuti. */
const RULE_NOTE: Record<string, string> = {
  "10384": "pelaksana (performer) kosong — kirim dengan sakelar Performer default (2026+)",
};

function FailureList({ failures }: { failures: DiagnosticReportCheck["failures"] }) {
  return (
    <ul aria-label="Galat kirim terbanyak" className={SUB_LIST}>
      {failures.map((f, i) => (
        <li key={i} className="text-pretty">
          <span className={SUB_COUNT}>{fmt(f.total)}×</span>{" "}
          {f.rule ? <span className="font-mono text-[11px] text-foreground">Rule {f.rule}</span> : null}
          {f.rule ? " — " : ""}
          {(f.rule && RULE_NOTE[f.rule]) ?? f.message}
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
