"use client";

import { ChevronRightIcon, FolderHeartIcon, TimerIcon, type LucideIcon } from "lucide-react";
import {
  DigestCard,
  DigestProblem,
  digestStr as str,
  firstCoding,
  fmtDigestDuration,
  fmtDigestTime,
  isDigestObj as isObj,
  refOf,
  useJsonDigest,
  type DigestObj as Obj,
} from "@/app/components/modules/form/DigestCard";
import { TONE_CLASS, type EncounterTone } from "@/app/components/modules/encounter/encounter-options";
import { APP_TIME_ZONE } from "@/app/lib/datetime-wita";
import { cn } from "@/lib/utils";
import { CLOSED_STATUSES } from "@/app/lib/schemas/episode-of-care.schema";
import { diagnosisRoleOf, statusMeta, typeTemplateOf } from "./episode-of-care-options";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Toleransi jam perangkat sebelum dianggap "di masa depan". */
const FUTURE_SLACK_MS = 5 * 60_000;

const stepFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: APP_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const stepTime = (v: string | null) => {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? v : stepFmt.format(t);
};

export interface EpisodeStep {
  status: string;
  label: string;
  icon: LucideIcon | null;
  tone: EncounterTone;
  start: string | null;
  end: string | null;
}

export interface EpisodeOfCareDigestData {
  title: string;
  codeLabel: string | null;
  status: string | null;
  /** "berjalan 3 hr" (tanpa selesai) atau "total 12 hr". */
  duration: { label: string; value: string } | null;
  steps: EpisodeStep[];
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

const periodOf = (v: unknown) => (isObj(v) ? { start: str(v.start), end: str(v.end) } : { start: null, end: null });
const timeOf = (v: string | null) => (v ? Date.parse(v) : NaN);

/** Ringkasan EpisodeOfCare yang mudah dibaca + peringatan yang membuat kiriman ditolak. */
export function digestEpisodeOfCare(p: Obj): EpisodeOfCareDigestData {
  const types = Array.isArray(p.type) ? p.type.filter(isObj) : [];
  const coding = firstCoding(types[0]);
  const code = str(coding?.code);
  const template = typeTemplateOf(code);
  const status = str(p.status);

  const identifiers = Array.isArray(p.identifier) ? p.identifier.filter(isObj) : [];
  const episodeNo = str(identifiers[0]?.value);

  const period = periodOf(p.period);
  const startT = timeOf(period.start);
  const endT = timeOf(period.end);

  const history = Array.isArray(p.statusHistory) ? p.statusHistory.filter(isObj) : [];
  const steps: EpisodeStep[] = history.map((h) => {
    const s = str(h.status) ?? "?";
    const meta = statusMeta(s);
    const hp = periodOf(h.period);
    return { status: s, label: meta?.label ?? s, icon: meta?.icon ?? null, tone: meta?.tone ?? "muted", start: hp.start, end: hp.end };
  });

  const diagnoses = Array.isArray(p.diagnosis) ? p.diagnosis.filter(isObj) : [];
  const dx = diagnoses[0];
  const dxRef = refOf(dx?.condition);
  const dxName = isObj(dx?.condition) ? str(dx.condition.display) : null;
  const dxRole = diagnosisRoleOf(str(firstCoding(Array.isArray(dx?.role) ? dx.role[0] : dx?.role)?.code));

  const subject = refOf(p.patient);
  const subjectName = isObj(p.patient) ? str(p.patient.display) : null;
  const manager = isObj(p.careManager) ? (str(p.careManager.display) ?? refOf(p.careManager)) : null;
  const org = refOf(p.managingOrganization);

  const warnings: string[] = [];
  if (!subject) warnings.push("Pasien (patient) belum diisi — episode tidak bisa dikirim.");
  if (!code) warnings.push("Jenis episode (type) belum diisi.");
  if (!period.start) warnings.push("Mulai episode (period.start) belum diisi.");
  if (status && (CLOSED_STATUSES as readonly string[]).includes(status) && !period.end) {
    warnings.push(`Status ${statusMeta(status)?.label ?? status} tanpa tanggal selesai (period.end).`);
  }
  if (!Number.isNaN(startT) && !Number.isNaN(endT) && endT < startT) {
    warnings.push("Tanggal selesai lebih awal dari mulai episode.");
  }
  if (steps.length > 0 && status && steps[steps.length - 1].status !== status) {
    warnings.push(`Entri terakhir riwayat status (${steps[steps.length - 1].label}) berbeda dengan status episode.`);
  }
  const unordered = steps.some((s, i) => {
    const prev = steps[i - 1];
    if (!prev) return false;
    const a = timeOf(prev.end ?? prev.start);
    const b = timeOf(s.start);
    return !Number.isNaN(a) && !Number.isNaN(b) && b < a;
  });
  if (unordered) warnings.push("Riwayat status tidak berurutan waktu.");
  if (steps.slice(0, -1).some((s) => !s.end)) warnings.push("Entri riwayat status sebelum yang terakhir belum punya waktu akhir.");
  const now = Date.now() + FUTURE_SLACK_MS;
  if ((!Number.isNaN(startT) && startT > now) || (!Number.isNaN(endT) && endT > now)) {
    warnings.push("Waktu episode ada di masa depan — periksa jam dan zona waktu.");
  }
  if (dx && (!dxRef || !UUID_REGEX.test(dxRef.replace(/^Condition\//, "")))) {
    warnings.push("Rujukan diagnosis bukan Condition ber-UUID Satu Sehat.");
  }

  const info: string[] = [];
  if (status === "active") {
    info.push("Satu pasien hanya boleh punya satu episode aktif per jenis — episode kedua ditolak (duplicated EpisodeOfCare Type).");
  }
  if (!org) info.push("Tanpa organisasi pengelola (managingOrganization).");
  if (!episodeNo) info.push("Tanpa No. episode (identifier) — disarankan agar mudah dilacak.");

  let duration: EpisodeOfCareDigestData["duration"] = null;
  if (!Number.isNaN(startT)) {
    const until = Number.isNaN(endT) ? Date.now() : endT;
    const minutes = Math.round((until - startT) / 60000);
    if (minutes >= 0) duration = { label: Number.isNaN(endT) ? "berjalan" : "total", value: fmtDigestDuration(minutes) };
  }

  return {
    title: template ? `${template.label} · ${template.display}` : (str(coding?.display) ?? "Episode perawatan"),
    codeLabel: code ? `episodeofcare-type ${code}` : null,
    status,
    duration,
    steps,
    meta: [
      ["No. episode", episodeNo],
      ["Pasien", subject && subjectName ? `${subjectName} · ${subject}` : subject],
      ["Mulai", fmtDigestTime(period.start)],
      ["Selesai", fmtDigestTime(period.end)],
      [
        "Diagnosis",
        dx ? [dxName ?? dxRef, dxRole ? `(${dxRole.label})` : null, diagnoses.length > 1 ? `+${diagnoses.length - 1}` : null].filter(Boolean).join(" ") : null,
      ],
      ["Care manager", manager],
    ],
    warnings,
    notes: info,
  };
}

export function useEpisodeOfCareDigest(json: string) {
  return useJsonDigest(json, "EpisodeOfCare", digestEpisodeOfCare);
}

/** Linimasa riwayat status: langkah berurutan, entri terbuka ditandai "sejak". */
function StatusTimeline({ steps }: { steps: EpisodeStep[] }) {
  if (steps.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="mb-1.5 text-xs text-muted-foreground">Riwayat status</p>
      <ol aria-label="Riwayat status" className="flex flex-wrap items-center gap-1">
        {steps.map((s, i) => {
          const Icon = s.icon;
          const start = stepTime(s.start);
          const end = stepTime(s.end);
          return (
            <li key={`${s.status}-${i}`} className="flex items-center gap-1">
              <span className="flex flex-col rounded-md bg-card px-2 py-1 ring-1 ring-foreground/5 dark:bg-input/30">
                <span className="flex items-center gap-1 text-xs font-medium">
                  <span aria-hidden className={cn("flex size-4 items-center justify-center rounded-full", TONE_CLASS[s.tone])}>
                    {Icon && <Icon className="size-2.5" />}
                  </span>
                  {s.label}
                </span>
                <span className={cn("text-[11px] tabular-nums", start ? "text-muted-foreground" : "text-warning")}>
                  {!start ? "tanpa waktu mulai" : !end ? `sejak ${start}` : `${start} – ${end}`}
                </span>
              </span>
              {i < steps.length - 1 && <ChevronRightIcon aria-hidden className="size-3.5 text-muted-foreground" />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Kartu ringkasan EpisodeOfCare: jenis + kode, status, durasi, linimasa status, referensi, peringatan. */
export function EpisodeOfCareDigest({
  digest,
  problem,
  className,
}: {
  digest: EpisodeOfCareDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = statusMeta(digest.status);
  const StatusIcon = status?.icon;
  return (
    <DigestCard
      label="Ringkasan episode"
      icon={FolderHeartIcon}
      title={digest.title}
      code={digest.codeLabel}
      badge="Episode perawatan"
      className={className}
      aside={
        <>
          <p className="inline-flex items-center gap-1 text-sm font-medium">
            {StatusIcon && <StatusIcon aria-hidden className="size-3.5 text-muted-foreground" />}
            {digest.status ? (status?.label ?? digest.status) : "Tanpa status"}
          </p>
          {digest.duration && (
            <p className="mt-1 flex items-center justify-end gap-1 text-xs text-muted-foreground tabular-nums">
              <TimerIcon aria-hidden className="size-3.5" />
              <span>
                {digest.duration.label} {digest.duration.value}
              </span>
            </p>
          )}
        </>
      }
      meta={digest.meta}
      warnings={digest.warnings}
      notes={digest.notes}
    >
      <StatusTimeline steps={digest.steps} />
    </DigestCard>
  );
}
