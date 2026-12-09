"use client";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  CircleCheckIcon,
  ClipboardCheckIcon,
  DatabaseIcon,
  HospitalIcon,
  MessageSquareTextIcon,
  PackageCheckIcon,
  PillIcon,
  ReceiptTextIcon,
  ScanSearchIcon,
  SendIcon,
  StethoscopeIcon,
  UserRoundXIcon,
} from "lucide-react";
import { StageChain, type ChainStage } from "@/app/components/modules/StageChain";
import { CHECK_LINK_CLASS, CheckItem } from "@/app/components/sync/CheckItem";
import type { SyncToolsProps } from "@/app/components/sync/extension";
import { ToolCard, type ToolOutcome } from "@/app/components/sync/ToolCard";

const fmt = (n: number) => n.toLocaleString("id-ID");
const pct = (part: number, total: number) =>
  total > 0 ? `${Math.round((part / total) * 100).toLocaleString("id-ID")}%` : "0%";

/** Respons `action: "check"` (baca saja) — lihat lib/dal/medication-request-check. */
interface MedicationRequestCheck {
  total: number;
  sent: number;
  ready: number;
  waitingMedication: number;
  waitingEncounter: number;
  noSubject: string[];
  noSubjectCount: number;
  noRequesterCount: number;
  noInstructionCount: number;
  noScheduleCount: number;
  latestNopen: string | null;
  upstreamUnsent: number;
  requestPending: number;
  dispenseUnsent: number;
  dispenseLinked: number;
  dispenseAuthFillable: number;
}

const FLOW: readonly ChainStage[] = [
  { label: "Medication", hint: "obat", href: "/medication", icon: PillIcon },
  { label: "MedicationRequest", hint: "resep", href: "/medication-request", icon: ReceiptTextIcon },
  { label: "QuestionnaireResponse", hint: "pengkajian resep", href: "/questionnaire-response", icon: ClipboardCheckIcon },
  { label: "MedicationDispense", hint: "penyerahan", href: "/medication-dispense", icon: PackageCheckIcon },
];

/** "2611210018" → "21 Nov 2026" (awalan YYMMDD No. Pendaftaran). */
function nopenDate(nopen: string | null): string | null {
  const m = /^(\d{2})(\d{2})(\d{2})/.exec(nopen ?? "");
  if (!m) return null;
  const d = new Date(Date.UTC(2000 + Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * Alat MedicationRequest — hanya "Periksa resep" (BACA saja, `action: "check"`,
 * otomatis saat dibuka). Resep dibuat trigger SIMGOS dari obat resep terkirim,
 * jadi perbaikan hulu ("Sesuaikan resep", "Bangun Medication") tetap di halaman
 * Medication — di sini hanya ditautkan, tidak diduplikasi.
 */
export function MedicationRequestTools({ module, openPayload }: SyncToolsProps) {
  const [check, setCheck] = useState<MedicationRequestCheck | null>(null);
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
      const c = json as unknown as MedicationRequestCheck;
      setCheck(c);
      const unsent = c.total - c.sent;
      const upstream = c.upstreamUnsent + c.requestPending;
      setOutcome(
        unsent === 0
          ? { tone: upstream > 0 ? "warn" : "ok", text: `Semua ${fmt(c.total)} resep terkirim${upstream > 0 ? ` · ${fmt(c.upstreamUnsent)} obat resep di hulu belum terkirim` : ""}.` }
          : {
              tone: c.noSubjectCount > 0 || upstream > 0 ? "warn" : "ok",
              text: `${fmt(c.ready)} siap dikirim · ${fmt(unsent)} belum terkirim · ${fmt(c.sent)} dari ${fmt(c.total)} terkirim${upstream > 0 ? ` · ${fmt(c.upstreamUnsent)} obat resep di hulu belum terkirim` : ""}.`,
            },
      );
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
        title="Periksa resep"
        description="Cek kesiapan kirim resep, kelengkapan aturan pakai, obat resep di hulu yang belum terkirim, dan penyerahan di hilir. Resep dibuat SIMGOS dari obat resep yang terkirim — perbaikannya lewat halaman Medication. Tidak menulis apa pun."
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
        current="MedicationRequest"
        label="Alur farmasi"
        lead="Alur farmasi — resep lahir dari obat resep yang terkirim, lalu ditelaah apoteker dan diserahkan:"
        className="space-y-1.5 px-1"
      />
    </>
  );
}

/** Hasil periksa dalam tiga kelompok: kirim resep · kualitas aturan pakai · hulu & hilir. */
function CheckList({ check, openPayload }: { check: MedicationRequestCheck; openPayload: (key: string) => void }) {
  const unsent = check.total - check.sent;
  const latest = nopenDate(check.latestNopen);
  return (
    <div className="space-y-3 pl-9.5">
      <CheckGroup label="Kirim resep">
        <CheckItem
          icon={check.ready ? SendIcon : CircleCheckIcon}
          tone={check.ready ? "info" : "ok"}
          count={check.ready}
          label="siap dikirim"
          hint={
            check.ready
              ? "Pasien, Encounter, obat, dan dokter lengkap — kirim lewat Kirim antrian atau Auto kirim."
              : unsent === 0
                ? "Semua resep sudah terkirim."
                : "Tidak ada resep yang siap — lihat penahan di bawah."
          }
        />
        <CheckItem
          icon={check.noSubjectCount ? UserRoundXIcon : CircleCheckIcon}
          tone={check.noSubjectCount ? "fail" : "ok"}
          count={check.noSubjectCount}
          label="tanpa pasien"
          hint={
            check.noSubjectCount
              ? "Kunjungan tanpa pasien/Encounter (data lama) — Satu Sehat menolak (Rule 10136). Tidak bisa diperbaiki dari sini."
              : "Semua resep belum terkirim punya pasien."
          }
          keys={check.noSubject}
          total={check.noSubjectCount}
          keyLabel="No. resep"
          maxKeys={3}
          openPayload={openPayload}
        />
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
              "Semua resep belum terkirim sudah punya Encounter terkirim."
            )
          }
        />
        <CheckItem
          icon={check.waitingMedication ? PillIcon : CircleCheckIcon}
          tone={check.waitingMedication ? "info" : "ok"}
          count={check.waitingMedication}
          label="menunggu Medication"
          hint={check.waitingMedication ? "Obatnya belum terkirim — kirim dulu di halaman Medication." : "Obat setiap resep sudah terkirim."}
        />
        {check.noRequesterCount > 0 && (
          <CheckItem
            icon={StethoscopeIcon}
            tone="warn"
            count={check.noRequesterCount}
            label="tanpa dokter peresep"
            hint="DPJP order resep belum terpetakan ke Practitioner — SIMGOS menahan resep ini (send = 0)."
          />
        )}
      </CheckGroup>

      <CheckGroup label="Aturan pakai (seluruh resep)">
        <CheckItem
          icon={check.noInstructionCount ? MessageSquareTextIcon : CircleCheckIcon}
          tone={check.noInstructionCount ? "info" : "ok"}
          count={check.noInstructionCount}
          label={`tanpa teks aturan pakai (${pct(check.noInstructionCount, check.total)})`}
          hint="Keterangan order resep kosong di SIMGOS — tetap diterima, tetapi apoteker & pasien tidak mendapat petunjuk. Isi keterangan saat order resep."
        />
        <CheckItem
          icon={check.noScheduleCount ? MessageSquareTextIcon : CircleCheckIcon}
          tone={check.noScheduleCount ? "info" : "ok"}
          count={check.noScheduleCount}
          label={`tanpa jadwal & dosis terstruktur (${pct(check.noScheduleCount, check.total)})`}
          hint="SIMGOS tidak pernah mengisi timing / doseQuantity — hanya teks + rute. Form Kirim manual bisa menambahkannya."
        />
      </CheckGroup>

      <CheckGroup label="Hulu & hilir">
        <CheckItem
          icon={check.upstreamUnsent ? PillIcon : CircleCheckIcon}
          tone={check.upstreamUnsent ? "warn" : "ok"}
          count={check.upstreamUnsent}
          label="obat resep belum terkirim"
          hint={
            check.upstreamUnsent ? (
              <>
                Resep baru lahir setelah obatnya terkirim{latest ? ` — resep terakhir untuk kunjungan ${latest}` : ""}. Kirim obatnya
                (atau jalankan Bangun Medication / Sesuaikan resep) di{" "}
                <Link href="/medication" className={CHECK_LINK_CLASS}>
                  halaman Medication
                </Link>
                .
              </>
            ) : (
              "Semua obat resep sudah terkirim."
            )
          }
        />
        <CheckItem
          icon={check.requestPending ? ReceiptTextIcon : CircleCheckIcon}
          tone={check.requestPending ? "warn" : "ok"}
          count={check.requestPending}
          label="obat terkirim tanpa resep"
          hint={
            check.requestPending ? (
              <>
                Trigger SIMGOS belum membuat MedicationRequest-nya — jalankan Sesuaikan resep di{" "}
                <Link href="/medication" className={CHECK_LINK_CLASS}>
                  halaman Medication
                </Link>
                .
              </>
            ) : (
              "Setiap obat resep terkirim sudah punya MedicationRequest."
            )
          }
        />
        <CheckItem
          icon={check.dispenseLinked ? PackageCheckIcon : CircleCheckIcon}
          tone={check.dispenseLinked ? "info" : "ok"}
          count={check.dispenseLinked}
          label="penyerahan tertaut menunggu kirim"
          hint={
            check.dispenseLinked ? (
              <>
                Belum terkirim tetapi sudah merujuk resepnya — dari {fmt(check.dispenseUnsent)} penyerahan belum terkirim.{" "}
                <Link href="/medication-dispense" className={CHECK_LINK_CLASS}>
                  Buka MedicationDispense
                </Link>
              </>
            ) : (
              "Tidak ada penyerahan tertaut yang menunggu."
            )
          }
        />
        <CheckItem
          icon={check.dispenseAuthFillable ? PackageCheckIcon : CircleCheckIcon}
          tone={check.dispenseAuthFillable ? "warn" : "ok"}
          count={check.dispenseAuthFillable}
          label="penyerahan bisa ditautkan"
          hint={
            check.dispenseAuthFillable
              ? "Resepnya kini terkirim — Sesuaikan resep (halaman Medication) mengisi authorizingPrescription-nya."
              : `Sisa ${fmt(Math.max(0, check.dispenseUnsent - check.dispenseLinked))} penyerahan tanpa tautan menunggu resepnya terkirim.`
          }
        />
      </CheckGroup>
    </div>
  );
}

function CheckGroup({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-1.5">
      <h4 id={id} className="text-[11px] font-medium text-muted-foreground">
        {label}
      </h4>
      <ul className="grid gap-x-6 gap-y-1.5 @3xl/sync:grid-cols-2">{children}</ul>
    </section>
  );
}
