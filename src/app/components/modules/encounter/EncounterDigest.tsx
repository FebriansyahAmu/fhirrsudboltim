"use client";

import { ChevronRightIcon, HospitalIcon, TimerIcon, type LucideIcon } from "lucide-react";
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
import { APP_TIME_ZONE } from "@/app/lib/datetime-wita";
import { cn } from "@/lib/utils";
import {
  TONE_CLASS,
  classMeta,
  diagnosisRoleMeta,
  participantMeta,
  serviceClassMeta,
  statusMeta,
  upgradeMeta,
} from "./encounter-options";

const stepFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: APP_TIME_ZONE,
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const stepTime = (v: string | null) => {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? v : stepFmt.format(t);
};

export interface EncounterStep {
  status: string;
  label: string;
  icon: LucideIcon | null;
  tone: keyof typeof TONE_CLASS;
  start: string | null;
  end: string | null;
}

export interface EncounterDigestData {
  title: string;
  icon: LucideIcon;
  identifier: string | null;
  status: string | null;
  duration: string | null;
  steps: EncounterStep[];
  start: string | null;
  end: string | null;
  subject: string | null;
  practitioner: string | null;
  location: string | null;
  diagnosis: string | null;
  warnings: string[];
  notes: string[];
}

const nameRef = (v: unknown) => {
  if (!isObj(v)) return null;
  const ref = str(v.reference);
  const name = str(v.display);
  return ref && name ? `${name} · ${ref}` : (ref ?? name);
};

/** Ringkasan Encounter yang mudah dibaca + peringatan yang membuat kiriman ditolak. */
export function digestEncounter(p: Obj): EncounterDigestData {
  const cls = isObj(p.class) ? p.class : null;
  const clsMeta = classMeta(str(cls?.code));
  const status = str(p.status);
  const period = isObj(p.period) ? p.period : null;
  const startRaw = str(period?.start);
  const endRaw = str(period?.end);
  const startT = startRaw ? Date.parse(startRaw) : NaN;
  const endT = endRaw ? Date.parse(endRaw) : NaN;
  const minutes = Number.isNaN(startT) || Number.isNaN(endT) ? null : Math.round((endT - startT) / 60000);

  const identifiers = Array.isArray(p.identifier) ? p.identifier.filter(isObj) : [];
  const identifier = identifiers.length ? str(identifiers[0].value) : null;

  const participants = Array.isArray(p.participant) ? p.participant.filter(isObj) : [];
  const individual = participants.find((x) => isObj(x.individual) && refOf(x.individual));
  const roleCode = individual
    ? str(firstCoding(Array.isArray(individual.type) ? individual.type.find(isObj) : null)?.code)
    : null;
  const practitionerText = individual ? nameRef(individual.individual) : null;
  const roleLabel = participantMeta(roleCode)?.label ?? roleCode;

  const locations = Array.isArray(p.location) ? p.location.filter(isObj) : [];
  const loc = locations.find((l) => isObj(l.location) && refOf(l.location));
  let serviceText: string | null = null;
  if (loc && Array.isArray(loc.extension)) {
    const ext = loc.extension.filter(isObj).find((e) => str(e.url)?.endsWith("/ServiceClass"));
    const parts = ext && Array.isArray(ext.extension) ? ext.extension.filter(isObj) : [];
    const valueCode = str(firstCoding(parts.find((e) => e.url === "value")?.valueCodeableConcept)?.code);
    const upgradeCode = str(firstCoding(parts.find((e) => e.url === "upgradeClassIndicator")?.valueCodeableConcept)?.code);
    const sc = serviceClassMeta(valueCode);
    serviceText = [sc ? sc.display : valueCode, upgradeMeta(upgradeCode)?.label ?? upgradeCode]
      .filter(Boolean)
      .join(", ") || null;
  }
  const locationText = loc ? nameRef(loc.location) : null;

  const diagnoses = Array.isArray(p.diagnosis) ? p.diagnosis.filter(isObj) : [];
  const primaryDx =
    diagnoses.find((d) => d.rank === 1) ?? diagnoses.find((d) => isObj(d.condition) && refOf(d.condition));
  const dxName = primaryDx && isObj(primaryDx.condition) ? (str(primaryDx.condition.display) ?? refOf(primaryDx.condition)) : null;
  const dxRole = primaryDx ? diagnosisRoleMeta(str(firstCoding(primaryDx.use)?.code))?.label : null;

  const history = Array.isArray(p.statusHistory) ? p.statusHistory.filter(isObj) : [];
  const steps: EncounterStep[] = history.map((h) => {
    const s = str(h.status) ?? "?";
    const meta = statusMeta(s);
    const hp = isObj(h.period) ? h.period : null;
    return {
      status: s,
      label: meta?.label ?? s,
      icon: meta?.icon ?? null,
      tone: meta?.tone ?? "muted",
      start: str(hp?.start),
      end: str(hp?.end),
    };
  });

  const finished = status === "finished";
  const warnings: string[] = [];
  if (!refOf(p.subject)) warnings.push("Pasien (subject) belum diisi.");
  if (!individual) warnings.push("Praktisi (participant.individual) belum diisi.");
  if (!loc) warnings.push("Lokasi kunjungan belum diisi.");
  if (!startRaw) warnings.push("Waktu tiba (period.start) belum diisi.");
  if (finished && !endRaw) warnings.push("Status Selesai tetapi waktu selesai (period.end) kosong.");
  if (finished && diagnoses.length === 0) {
    warnings.push("Status Selesai tanpa diagnosis — ditolak Satu Sehat (Rule 10457).");
  }
  if (finished && steps.some((s) => !s.start || !s.end)) {
    warnings.push("Riwayat status belum tertutup — saat Selesai, setiap entri butuh start dan end (Rule 10122).");
  }
  if (minutes !== null && minutes < 0) warnings.push("Waktu selesai lebih awal dari waktu tiba.");

  const info: string[] = [];
  if (status === "in-progress" && endRaw) info.push("Masih Berlangsung tetapi sudah ada waktu selesai — mungkin seharusnya Selesai.");
  if (steps.length === 0) info.push("Tanpa riwayat status (statusHistory).");
  else if (status && steps[steps.length - 1].status !== status) {
    info.push(`Entri terakhir riwayat status (${steps[steps.length - 1].label}) berbeda dengan status kunjungan.`);
  }

  return {
    title: !clsMeta
      ? "Kunjungan"
      : clsMeta.value === "HH"
        ? clsMeta.label
        : `Kunjungan ${clsMeta.value === "EMER" ? "IGD" : clsMeta.label.toLowerCase()}`,
    icon: clsMeta?.icon ?? HospitalIcon,
    identifier,
    status,
    duration: minutes !== null && minutes >= 0 ? fmtDigestDuration(minutes) : null,
    steps,
    start: fmtDigestTime(startRaw),
    end: fmtDigestTime(endRaw),
    subject: nameRef(p.subject),
    practitioner: practitionerText ? (roleLabel ? `${practitionerText} (${roleLabel})` : practitionerText) : null,
    location: locationText ? (serviceText ? `${locationText} · ${serviceText}` : locationText) : null,
    diagnosis: diagnoses.length
      ? [dxName, dxRole ? `(${dxRole})` : null, diagnoses.length > 1 ? `+${diagnoses.length - 1}` : null]
          .filter(Boolean)
          .join(" ")
      : null,
    warnings,
    notes: info,
  };
}

export function useEncounterDigest(json: string) {
  return useJsonDigest(json, "Encounter", digestEncounter);
}

/** Linimasa riwayat status: langkah berurutan, entri terbuka ditandai "sejak". */
function StatusTimeline({ steps }: { steps: EncounterStep[] }) {
  if (steps.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="mb-1.5 text-xs text-muted-foreground">Riwayat status</p>
      <ol aria-label="Riwayat status" className="flex flex-wrap items-center gap-1">
        {steps.map((s, i) => {
          const Icon = s.icon;
          const start = stepTime(s.start);
          const end = stepTime(s.end);
          const open = !s.end;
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
                  {!start ? "tanpa waktu mulai" : open ? `sejak ${start}` : start === end ? start : `${start} – ${end}`}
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

/**
 * Kartu ringkasan Encounter: kelas + status + durasi, linimasa riwayat status,
 * pasien, praktisi + peran, lokasi + kelas layanan, diagnosis, dan peringatan.
 */
export function EncounterDigest({
  digest,
  problem,
  className,
}: {
  digest: EncounterDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = statusMeta(digest.status);
  const StatusIcon = status?.icon;
  return (
    <DigestCard
      label="Ringkasan kunjungan"
      icon={digest.icon}
      title={digest.title}
      code={digest.identifier ? `No. ${digest.identifier}` : null}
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
                <span className="sr-only">Durasi </span>
                {digest.duration}
              </span>
            </p>
          )}
        </>
      }
      meta={[
        ["Tiba", digest.start],
        ["Selesai", digest.end],
        ["Pasien", digest.subject],
        ["Praktisi", digest.practitioner],
        ["Lokasi", digest.location],
        ["Diagnosis", digest.diagnosis],
      ]}
      warnings={digest.warnings}
      notes={digest.notes}
    >
      <StatusTimeline steps={digest.steps} />
    </DigestCard>
  );
}
