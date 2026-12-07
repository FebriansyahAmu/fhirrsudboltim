"use client";

import { ClipboardPlusIcon, type LucideIcon } from "lucide-react";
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
import {
  ACSN_TYPE,
  DICOM_SYSTEM,
  KPTL_SYSTEM,
  PRIORITY_LABEL,
  PRIORITY_OPTIONS,
  STATUS_LABEL,
  STATUS_OPTIONS,
  AE_TITLE_SYSTEM,
  kindOfPayload,
  modalityMeaning,
  systemLabel,
  templateForCode,
} from "./service-request-options";

/** "Nama · Ref/ID" dari Reference; null bila kosong. */
function refText(v: unknown): string | null {
  if (!isObj(v)) return null;
  const ref = str(v.reference);
  const display = str(v.display);
  if (!ref && !display) return null;
  return [display, ref].filter(Boolean).join(" · ");
}

/** "ICD-10 I10 · Hipertensi" atau teks saja dari CodeableConcept pertama. */
function conceptText(list: unknown): string | null {
  const first = Array.isArray(list) ? list.find(isObj) : null;
  if (!first) return null;
  const c = firstCoding(first);
  const code = str(c?.code);
  const display = str(c?.display) ?? str(first.text);
  if (!code && !display) return null;
  return [code && `${systemLabel(str(c?.system))} ${code}`, display].filter(Boolean).join(" · ");
}

const codings = (cc: unknown): Obj[] => (isObj(cc) && Array.isArray(cc.coding) ? cc.coding.filter(isObj) : []);

export interface ServiceRequestDigestData {
  title: string;
  codeLabel: string | null;
  kindLabel: string | null;
  kindIcon: LucideIcon | null;
  occurrenceLabel: string;
  status: string | null;
  priority: string | null;
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

/** Ringkasan ServiceRequest yang mudah dibaca + peringatan yang membuat kiriman ditolak. */
export function digestServiceRequest(p: Obj): ServiceRequestDigestData {
  const catCoding = firstCoding(Array.isArray(p.category) ? p.category.find(isObj) : null);
  const codeList = codings(p.code);
  const main = codeList.find((c) => str(c.system) !== KPTL_SYSTEM) ?? codeList[0] ?? null;
  const kptl = codeList.find((c) => str(c.system) === KPTL_SYSTEM) ?? null;
  const mainCode = str(main?.code);
  const kind = kindOfPayload(str(catCoding?.code), mainCode);

  const identifiers = Array.isArray(p.identifier) ? p.identifier.filter(isObj) : [];
  const isAcsn = (i: Obj) => codings(i.type).some((c) => str(c.code) === ACSN_TYPE);
  const requestNo = str(identifiers.find((i) => !isAcsn(i))?.value);
  const acsn = str(identifiers.find(isAcsn)?.value);

  const details = Array.isArray(p.orderDetail) ? p.orderDetail.filter(isObj) : [];
  const modality = str(details.flatMap(codings).find((c) => str(c.system) === DICOM_SYSTEM)?.code);
  const aeTitle = str(details.flatMap(codings).find((c) => str(c.system) === AE_TITLE_SYSTEM)?.display);
  const plan = str(details.find((d) => codings(d).length === 0)?.text);

  const period = isObj(p.occurrencePeriod) ? p.occurrencePeriod : null;
  const occurrenceRaw = str(p.occurrenceDateTime) ?? str(period?.start);
  const authoredRaw = str(p.authoredOn);
  const occT = occurrenceRaw ? Date.parse(occurrenceRaw) : NaN;
  const authT = authoredRaw ? Date.parse(authoredRaw) : NaN;

  const performers = Array.isArray(p.performer) ? p.performer.filter(isObj) : [];
  const performerFirst = performers[0] ? refText(performers[0]) : null;
  const locations = Array.isArray(p.locationReference) ? p.locationReference.filter(isObj) : [];
  const notes = Array.isArray(p.note) ? p.note.filter(isObj) : [];

  const subject = refOf(p.subject);
  const encounter = refOf(p.encounter);
  const requester = refOf(p.requester);
  const isRad = kind?.value === "radiologi";
  const isSpri = kind?.value === "spri";
  const isKontrol = kind?.value === "kontrol";

  const warnings: string[] = [];
  if (performers.length === 0) warnings.push("Pelaksana (performer) kosong — kiriman akan ditolak (Rule 10377).");
  if (!requester) warnings.push("Peminta (requester) kosong — kiriman akan ditolak.");
  if (!subject) warnings.push("Pasien (subject) belum diisi.");
  if (!encounter) warnings.push("Kunjungan (encounter) belum diisi — ServiceRequest dikirim dalam konteks kunjungan.");
  if (!mainCode) warnings.push("Kode permintaan belum diisi.");
  if (isRad && !acsn) warnings.push("Radiologi tanpa ACSN — ImagingStudy tidak bisa ditautkan ke permintaan ini.");
  if (isSpri && !str(period?.start)) warnings.push("Rencana masuk (occurrencePeriod.start) belum diisi.");
  if (isKontrol && !Number.isNaN(occT) && !Number.isNaN(authT) && occT < authT) {
    warnings.push("Tanggal kontrol lebih awal dari waktu order.");
  }

  const info: string[] = [];
  if (!kind && catCoding) info.push("Kategori tidak dikenali — periksa jenis permintaan.");

  const template = templateForCode(mainCode);
  const meta: (readonly [string, string | null])[] = [
    ["Order", fmtDigestTime(authoredRaw)],
    [kind?.occurrenceLabel ?? "Pelaksanaan", fmtDigestTime(occurrenceRaw)],
    ["Pasien", subject && isObj(p.subject) && str(p.subject.display) ? `${str(p.subject.display)} · ${subject}` : subject],
    ["Kunjungan", encounter],
    ["Peminta", refText(p.requester)],
    ["Pelaksana", performerFirst ? (performers.length > 1 ? `${performerFirst} +${performers.length - 1}` : performerFirst) : null],
    ["No. permintaan", requestNo],
  ];
  if (isRad) {
    meta.push(["ACSN", acsn]);
    meta.push(["Modalitas", modality ? [modality, modalityMeaning(modality), aeTitle && `AE ${aeTitle}`].filter(Boolean).join(" · ") : null]);
  }
  if (isKontrol) meta.push(["Lokasi", locations[0] ? refText(locations[0]) : null]);
  if (isSpri) meta.push(["Rencana", plan]);
  meta.push(["Alasan", conceptText(p.reasonCode) ?? (Array.isArray(p.reasonReference) ? refText(p.reasonReference.find(isObj)) : null)]);
  meta.push(["Catatan", notes.length ? str(notes[0].text) : null]);

  return {
    title: template?.label ?? (isObj(p.code) ? str(p.code.text) : null) ?? str(main?.display) ?? "Permintaan",
    codeLabel: mainCode
      ? [`${systemLabel(str(main?.system))} ${mainCode}`, str(kptl?.code) && `KPTL ${str(kptl?.code)}`].filter(Boolean).join(" · ")
      : null,
    kindLabel: kind?.label ?? str(catCoding?.display),
    kindIcon: kind?.icon ?? null,
    occurrenceLabel: kind?.occurrenceLabel ?? "Pelaksanaan",
    status: str(p.status),
    priority: str(p.priority),
    meta,
    warnings,
    notes: info,
  };
}

export function useServiceRequestDigest(json: string) {
  return useJsonDigest(json, "ServiceRequest", digestServiceRequest);
}

/**
 * Kartu ringkasan ServiceRequest: jenis + kode, status & prioritas, waktu,
 * referensi, detail per jenis, dan peringatan penolakan.
 */
export function ServiceRequestDigest({
  digest,
  problem,
  className,
}: {
  digest: ServiceRequestDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = STATUS_OPTIONS.find((o) => o.value === digest.status);
  const priority = PRIORITY_OPTIONS.find((o) => o.value === digest.priority);
  const StatusIcon = status?.icon;
  const PriorityIcon = priority?.icon;
  return (
    <DigestCard
      label="Ringkasan permintaan"
      icon={digest.kindIcon ?? ClipboardPlusIcon}
      title={digest.title}
      code={digest.codeLabel}
      badge={digest.kindLabel}
      className={className}
      aside={
        <>
          <p className="inline-flex items-center gap-1 text-sm font-medium">
            {StatusIcon && <StatusIcon aria-hidden className="size-3.5 text-muted-foreground" />}
            {digest.status ? (STATUS_LABEL[digest.status] ?? digest.status) : "Tanpa status"}
          </p>
          {digest.priority && (
            <p className="mt-1 flex items-center justify-end gap-1 text-xs text-muted-foreground">
              {PriorityIcon && <PriorityIcon aria-hidden className="size-3.5" />}
              <span>
                <span className="sr-only">Prioritas </span>
                {PRIORITY_LABEL[digest.priority] ?? digest.priority}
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
