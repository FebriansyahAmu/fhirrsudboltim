"use client";

import { SyringeIcon, TimerIcon, type LucideIcon } from "lucide-react";
import {
  DigestCard,
  DigestProblem,
  digestStr as str,
  firstCoding,
  fmtDigestTime,
  isDigestObj as isObj,
  refOf,
  useJsonDigest,
  type DigestObj as Obj,
} from "@/app/components/modules/form/DigestCard";
import { STATUS_LABEL, STATUS_OPTIONS, categoryOf, presetForCode, systemLabel } from "./procedure-options";

// Intl.DurationFormat (Baseline 2025) belum ada di lib TypeScript proyek.
type DurationFormatCtor = new (locale: string, opts: { style: "short" }) => {
  format(d: { days?: number; hours?: number; minutes?: number }): string;
};
const DurationFormat = (Intl as unknown as { DurationFormat?: DurationFormatCtor }).DurationFormat;
const durationFmt = DurationFormat ? new DurationFormat("id-ID", { style: "short" }) : null;

/** Selisih menit → "1 j, 30 mnt" (cadangan sederhana bila DurationFormat tidak ada). */
function fmtDuration(totalMinutes: number): string {
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (totalMinutes === 0) return "< 1 mnt";
  const parts = { ...(days ? { days } : {}), ...(hours ? { hours } : {}), ...(minutes ? { minutes } : {}) };
  if (durationFmt) return durationFmt.format(parts);
  return [days && `${days} hr`, hours && `${hours} j`, minutes && `${minutes} mnt`].filter(Boolean).join(" ");
}

/** "ICD-10 A15.0 · Tuberculosis of lung…" dari CodeableConcept pertama di array. */
function codedText(list: unknown): string | null {
  const first = Array.isArray(list) ? list.find(isObj) : null;
  if (!first) return null;
  const c = firstCoding(first);
  const code = str(c?.code);
  const display = str(c?.display) ?? str(first.text);
  if (!code && !display) return null;
  return [code && `${systemLabel(str(c?.system))} ${code}`, display].filter(Boolean).join(" · ");
}

export interface ProcedureDigestData {
  title: string;
  codeLabel: string | null;
  categoryLabel: string | null;
  categoryIcon: LucideIcon | null;
  status: string | null;
  start: string | null;
  end: string | null;
  duration: string | null;
  subject: string | null;
  encounter: string | null;
  performer: string | null;
  reason: string | null;
  bodySite: string | null;
  note: string | null;
  warnings: string[];
  notes: string[];
}

/** Ringkasan Procedure yang mudah dibaca + peringatan yang membuat kiriman ditolak. */
export function digestProcedure(p: Obj): ProcedureDigestData {
  const coding = firstCoding(p.code);
  const system = str(coding?.system);
  const code = str(coding?.code);
  const catCoding = firstCoding(p.category);
  const category = categoryOf(str(catCoding?.code));

  const period = isObj(p.performedPeriod) ? p.performedPeriod : null;
  const startRaw = str(period?.start) ?? str(p.performedDateTime);
  const endRaw = str(period?.end);
  const startT = startRaw ? Date.parse(startRaw) : NaN;
  const endT = endRaw ? Date.parse(endRaw) : NaN;
  const minutes = Number.isNaN(startT) || Number.isNaN(endT) ? null : Math.round((endT - startT) / 60000);

  const performers = Array.isArray(p.performer) ? p.performer.filter(isObj) : [];
  const actor = performers[0] && isObj(performers[0].actor) ? performers[0].actor : null;
  const performerText = actor ? (str(actor.display) ?? str(actor.reference)) : null;
  const notes = Array.isArray(p.note) ? p.note.filter(isObj) : [];

  const subject = refOf(p.subject);
  const subjectName = isObj(p.subject) ? str(p.subject.display) : null;
  const encounter = refOf(p.encounter);

  const warnings: string[] = [];
  if (!subject) warnings.push("Pasien (subject) belum diisi.");
  if (!encounter) warnings.push("Kunjungan (encounter) belum diisi — Procedure dikirim dalam konteks kunjungan.");
  if (!code) warnings.push("Kode tindakan belum diisi.");
  if (minutes !== null && minutes < 0) warnings.push("Waktu selesai lebih awal dari waktu mulai.");

  const info: string[] = [];
  if (!startRaw) {
    info.push("Tanpa waktu pelaksanaan (performedPeriod) — boleh; data SIMGOS memang tidak mengisinya.");
  }

  return {
    title: presetForCode(system, code)?.label ?? str(coding?.display) ?? "Tindakan",
    codeLabel: code ? `${systemLabel(system)} ${code}` : null,
    categoryLabel: category?.label ?? str(catCoding?.display),
    categoryIcon: category?.icon ?? null,
    status: str(p.status),
    start: fmtDigestTime(startRaw),
    end: fmtDigestTime(endRaw),
    duration: minutes !== null && minutes >= 0 ? fmtDuration(minutes) : null,
    subject: subject && subjectName ? `${subjectName} · ${subject}` : subject,
    encounter,
    performer: performerText ? (performers.length > 1 ? `${performerText} +${performers.length - 1}` : performerText) : null,
    reason: codedText(p.reasonCode),
    bodySite: codedText(p.bodySite),
    note: notes.length ? (str(notes[0].text) ?? null) : null,
    warnings,
    notes: info,
  };
}

export function useProcedureDigest(json: string) {
  return useJsonDigest(json, "Procedure", digestProcedure);
}

/**
 * Kartu ringkasan Procedure: tindakan + kode, kategori, status & durasi,
 * waktu, referensi, detail klinis, dan peringatan.
 */
export function ProcedureDigest({
  digest,
  problem,
  className,
}: {
  digest: ProcedureDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = STATUS_OPTIONS.find((o) => o.value === digest.status);
  const StatusIcon = status?.icon;
  return (
    <DigestCard
      label="Ringkasan tindakan"
      icon={digest.categoryIcon ?? SyringeIcon}
      title={digest.title}
      code={digest.codeLabel}
      badge={digest.categoryLabel}
      className={className}
      aside={
        <>
          <p className="inline-flex items-center gap-1 text-sm font-medium">
            {StatusIcon && <StatusIcon aria-hidden className="size-3.5 text-muted-foreground" />}
            {digest.status ? (STATUS_LABEL[digest.status] ?? digest.status) : "Tanpa status"}
          </p>
          {digest.duration && (
            <p className="mt-1 flex items-center justify-end gap-1 text-xs text-muted-foreground tabular-nums">
              <TimerIcon aria-hidden className="size-3.5" />
              <span>
                <span className="sr-only">Durasi </span>
                {digest.duration}
              </span>
            </p>
          )}
        </>
      }
      meta={[
        ["Mulai", digest.start],
        ["Selesai", digest.end],
        ["Pasien", digest.subject],
        ["Kunjungan", digest.encounter],
        ["Pelaksana", digest.performer],
        ["Alasan", digest.reason],
        ["Lokasi tubuh", digest.bodySite],
        ["Catatan", digest.note],
      ]}
      warnings={digest.warnings}
      notes={digest.notes}
    />
  );
}
