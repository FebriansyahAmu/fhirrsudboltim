"use client";

import { TestTubeIcon, TimerIcon } from "lucide-react";
import {
  DigestCard,
  DigestProblem,
  digestStr as str,
  firstCoding,
  fmtDigestDuration as fmtDuration,
  fmtDigestTime,
  isDigestObj as isObj,
  refOf,
  useJsonDigest,
  type DigestObj as Obj,
} from "@/app/components/modules/form/DigestCard";
import { STATUS_LABEL, STATUS_OPTIONS, fastingOf, systemLabel, typeTemplateOf } from "./specimen-options";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Toleransi jam perangkat sebelum dianggap "di masa depan". */
const FUTURE_SLACK_MS = 5 * 60_000;

export interface SpecimenDigestData {
  title: string;
  codeLabel: string | null;
  status: string | null;
  /** Diambil → diterima (bila keduanya ada & berurutan). */
  transit: string | null;
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

/** Ringkasan Specimen yang mudah dibaca + peringatan yang membuat kiriman ditolak. */
export function digestSpecimen(p: Obj): SpecimenDigestData {
  const coding = firstCoding(p.type);
  const code = str(coding?.code);
  const template = typeTemplateOf(code);

  const identifiers = Array.isArray(p.identifier) ? p.identifier.filter(isObj) : [];
  const specimenNo = str(identifiers[0]?.value);

  const requests = Array.isArray(p.request) ? p.request.filter(isObj) : [];
  const requestRef = refOf(requests[0]);
  const requestId = requestRef?.startsWith("ServiceRequest/") ? requestRef.slice("ServiceRequest/".length) : null;

  const collection = isObj(p.collection) ? p.collection : null;
  const collectedRaw = str(collection?.collectedDateTime) ?? (isObj(collection?.collectedPeriod) ? str(collection.collectedPeriod.start) : null);
  const receivedRaw = str(p.receivedTime);
  const collectedT = collectedRaw ? Date.parse(collectedRaw) : NaN;
  const receivedT = receivedRaw ? Date.parse(receivedRaw) : NaN;
  const minutes =
    Number.isNaN(collectedT) || Number.isNaN(receivedT) ? null : Math.round((receivedT - collectedT) / 60000);

  const methodCoding = firstCoding(collection?.method);
  const fastingCoding = firstCoding(collection?.fastingStatusCodeableConcept);
  const fasting = fastingOf(str(fastingCoding?.code));
  const collector = isObj(collection?.collector) ? collection.collector : null;
  const notes = Array.isArray(p.note) ? p.note.filter(isObj) : [];

  const subject = refOf(p.subject);
  const subjectName = isObj(p.subject) ? str(p.subject.display) : null;

  const warnings: string[] = [];
  if (!requestRef) {
    warnings.push("ServiceRequest (request) kosong — Specimen harus merujuk permintaan lab yang sudah terkirim.");
  } else if (!requestId || !UUID_REGEX.test(requestId)) {
    warnings.push("Rujukan ServiceRequest bukan UUID Satu Sehat — kiriman akan ditolak (reference target not found).");
  }
  if (!subject) warnings.push("Pasien (subject) belum diisi.");
  if (!code) warnings.push("Jenis spesimen (type) belum diisi.");
  if (minutes !== null && minutes < 0) warnings.push("Waktu diterima lebih awal dari waktu pengambilan.");
  const now = Date.now() + FUTURE_SLACK_MS;
  if ((!Number.isNaN(receivedT) && receivedT > now) || (!Number.isNaN(collectedT) && collectedT > now)) {
    warnings.push("Waktu pengambilan / diterima ada di masa depan — periksa jam dan zona waktu.");
  }

  const info: string[] = [];
  if (!collection) info.push("Tanpa data pengambilan (collection) — boleh; SIMGOS memang tidak mengisinya.");
  if (!specimenNo) info.push("Tanpa No. spesimen (identifier) — disarankan agar spesimen mudah dilacak.");

  return {
    title: template?.label ? `${template.label} · ${template.display}` : (str(coding?.display) ?? "Spesimen"),
    codeLabel: code ? `${systemLabel(str(coding?.system))} ${code}` : null,
    status: str(p.status),
    transit: minutes !== null && minutes >= 0 ? fmtDuration(minutes) : null,
    meta: [
      ["No. spesimen", specimenNo],
      ["Pasien", subject && subjectName ? `${subjectName} · ${subject}` : subject],
      ["ServiceRequest", requestRef],
      ["Diambil", fmtDigestTime(collectedRaw)],
      ["Diterima lab", fmtDigestTime(receivedRaw)],
      ["Metode", str(methodCoding?.display) ?? str(methodCoding?.code)],
      ["Puasa", fasting?.label ?? str(fastingCoding?.code)],
      ["Pengambil", collector ? (str(collector.display) ?? str(collector.reference)) : null],
      ["Catatan", notes.length ? str(notes[0].text) : null],
    ],
    warnings,
    notes: info,
  };
}

export function useSpecimenDigest(json: string) {
  return useJsonDigest(json, "Specimen", digestSpecimen);
}

/** Kartu ringkasan Specimen: jenis + kode, status, waktu, referensi, dan peringatan. */
export function SpecimenDigest({
  digest,
  problem,
  className,
}: {
  digest: SpecimenDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = STATUS_OPTIONS.find((o) => o.value === digest.status);
  const StatusIcon = status?.icon;
  return (
    <DigestCard
      label="Ringkasan spesimen"
      icon={TestTubeIcon}
      title={digest.title}
      code={digest.codeLabel}
      badge="Spesimen lab"
      className={className}
      aside={
        <>
          <p className="inline-flex items-center gap-1 text-sm font-medium">
            {StatusIcon && <StatusIcon aria-hidden className="size-3.5 text-muted-foreground" />}
            {digest.status ? (STATUS_LABEL[digest.status] ?? digest.status) : "Tanpa status"}
          </p>
          {digest.transit && (
            <p className="mt-1 flex items-center justify-end gap-1 text-xs text-muted-foreground tabular-nums">
              <TimerIcon aria-hidden className="size-3.5" />
              <span>
                <span className="sr-only">Ambil sampai diterima </span>
                {digest.transit}
              </span>
            </p>
          )}
        </>
      }
      meta={digest.meta}
      warnings={digest.warnings}
      notes={digest.notes}
    />
  );
}
