"use client";

import { ClipboardCheckIcon, ClipboardXIcon, type LucideIcon } from "lucide-react";
import {
  DigestCard,
  DigestProblem,
  digestStr as str,
  fmtDigestTime,
  isDigestObj as isObj,
  refOf,
  useJsonDigest,
  type DigestObj as Obj,
} from "@/app/components/modules/form/DigestCard";
import { cn } from "@/lib/utils";
import {
  ANSWER_LABEL,
  CODING_ANSWERS,
  Q0007_GROUPS,
  Q0007_URL,
  isFinding,
  statusMeta,
} from "./questionnaire-response-options";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Toleransi jam perangkat sebelum dianggap "di masa depan". */
const FUTURE_SLACK_MS = 5 * 60_000;

export type AnswerState = "safe" | "finding" | "empty";

export interface GroupSummary {
  linkId: string;
  label: string;
  icon: LucideIcon;
  total: number;
  answered: number;
  /** Semua pertanyaan Sesuai/Tidak sesuai (bukan Ada/Tidak ada). */
  allCoding: boolean;
  findings: { linkId: string; short: string; answer: string }[];
  /** Per pertanyaan, berurutan — untuk strip ringkas. */
  states: { linkId: string; short: string; state: AnswerState }[];
}

export interface QuestionnaireResponseDigestData {
  title: string;
  findingCount: number;
  unanswered: number;
  status: string | null;
  groups: GroupSummary[];
  meta: (readonly [string, string | null])[];
  warnings: string[];
  notes: string[];
}

/** Semua item (rekursif) — struktur SIMGOS menyarangkan grup 2 & 3 di dalam grup 1. */
function flatten(items: unknown, out: Obj[] = [], depth = 0): Obj[] {
  if (!Array.isArray(items) || depth > 4) return out;
  for (const it of items) {
    if (!isObj(it)) continue;
    out.push(it);
    flatten(it.item, out, depth + 1);
  }
  return out;
}

/** Jawaban pertama → nilai form ("sesuai" / "tidak_sesuai" / "ada" / "tidak_ada"). */
function answerOf(item: Obj | undefined): string | null {
  const ans = Array.isArray(item?.answer) ? item.answer.find(isObj) : undefined;
  if (!ans) return null;
  if (typeof ans.valueBoolean === "boolean") return ans.valueBoolean ? "ada" : "tidak_ada";
  const code = isObj(ans.valueCoding) ? str(ans.valueCoding.code) : null;
  if (code === CODING_ANSWERS.sesuai.code) return "sesuai";
  if (code === CODING_ANSWERS.tidak_sesuai.code) return "tidak_sesuai";
  return null;
}

const nameRef = (v: unknown) => {
  const ref = refOf(v);
  const name = isObj(v) ? str(v.display) : null;
  return ref && name ? `${name} · ${ref}` : (ref ?? name);
};

/** Ringkasan QuestionnaireResponse Q0007 + peringatan yang membuat kiriman ditolak. */
export function digestQuestionnaireResponse(p: Obj): QuestionnaireResponseDigestData {
  const all = flatten(p.item);
  const byId = new Map<string, Obj>();
  for (const it of all) {
    const id = str(it.linkId);
    if (id && !byId.has(id)) byId.set(id, it);
  }

  const groups: GroupSummary[] = Q0007_GROUPS.map((g) => {
    const states: GroupSummary["states"] = [];
    const findings: GroupSummary["findings"] = [];
    let answered = 0;
    for (const q of g.questions) {
      const a = answerOf(byId.get(q.linkId));
      if (a) answered++;
      const finding = isFinding(q, a);
      if (finding && a) findings.push({ linkId: q.linkId, short: q.short, answer: ANSWER_LABEL[a] ?? a });
      states.push({ linkId: q.linkId, short: q.short, state: !a ? "empty" : finding ? "finding" : "safe" });
    }
    return {
      linkId: g.linkId,
      label: g.label,
      icon: g.icon,
      total: g.questions.length,
      answered,
      allCoding: g.questions.every((q) => q.kind === "coding"),
      findings,
      states,
    };
  });

  const findingCount = groups.reduce((n, g) => n + g.findings.length, 0);
  const total = groups.reduce((n, g) => n + g.total, 0);
  const unanswered = total - groups.reduce((n, g) => n + g.answered, 0);

  const status = str(p.status);
  const subject = refOf(p.subject);
  const encounter = refOf(p.encounter);
  const author = refOf(p.author);
  const source = refOf(p.source);
  const authored = str(p.authored);
  const questionnaire = str(p.questionnaire);

  const item4 = byId.get("4");
  const item4Ans = Array.isArray(item4?.answer) ? item4.answer.find(isObj) : undefined;
  const medRef = isObj(item4Ans?.valueReference) ? str(item4Ans.valueReference.reference) : null;

  const warnings: string[] = [];
  if (!subject) warnings.push("Pasien (subject) belum diisi — kiriman ditolak.");
  if (!source) warnings.push("Sumber (source) kosong — Satu Sehat menolak: “Reference is mandatory : QuestionnaireResponse.source”.");
  if (!author) warnings.push("Apoteker (author) belum diisi — kiriman ditolak.");
  if (!encounter) warnings.push("Encounter belum diisi.");
  else if (!UUID_REGEX.test(encounter.replace(/^Encounter\//, ""))) warnings.push("Rujukan Encounter bukan UUID Satu Sehat.");
  if (!authored) warnings.push("Waktu pengkajian (authored) belum diisi.");
  else if (Date.parse(authored) > Date.now() + FUTURE_SLACK_MS) {
    warnings.push("Waktu pengkajian ada di masa depan — periksa jam dan zona waktu.");
  }
  if (questionnaire && questionnaire !== Q0007_URL) warnings.push("Kuesioner bukan Q0007 — ringkasan jawaban mungkin tidak berlaku.");
  if (unanswered > 0) warnings.push(`${unanswered} pertanyaan Q0007 belum dijawab.`);
  if (medRef && !UUID_REGEX.test(medRef.replace(/^MedicationRequest\//, ""))) {
    warnings.push("Rujukan resep (item 4) bukan MedicationRequest ber-UUID.");
  }

  const notes: string[] = [];
  const clinical = groups.find((g) => g.linkId === "3");
  if (clinical && clinical.findings.some((f) => f.linkId !== "3.1")) {
    notes.push("Ada temuan klinis (duplikasi, alergi/ROTD, kontraindikasi, atau interaksi) — pastikan sudah ditindaklanjuti apoteker.");
  }
  if (Array.isArray(p.item) && p.item.length === 1 && byId.has("2") && byId.has("3")) {
    notes.push("Grup 2 & 3 tersarang di dalam grup 1 (bentuk kiriman SIMGOS) — tetap diterima Satu Sehat.");
  }
  if (!item4) notes.push("Tanpa item 4 (resep yang dikaji) — sama seperti SIMGOS.");
  if (subject && source && subject !== source) notes.push("Sumber (source) berbeda dengan pasien — pastikan memang diisi wali/keluarga.");

  return {
    title:
      unanswered === total
        ? "Pengkajian resep belum dijawab"
        : findingCount === 0
          ? "Resep layak — semua persyaratan terpenuhi"
          : `${findingCount} temuan perlu tindak lanjut`,
    findingCount,
    unanswered,
    status,
    groups,
    meta: [
      ["Pasien", nameRef(p.subject)],
      ["Encounter", encounter],
      ["Apoteker", nameRef(p.author)],
      ["Diisi", fmtDigestTime(authored)],
      ["Resep", medRef],
      ["Sumber", source && source === subject ? "Pasien" : source],
    ],
    warnings,
    notes,
  };
}

export function useQuestionnaireResponseDigest(json: string) {
  return useJsonDigest(json, "QuestionnaireResponse", digestQuestionnaireResponse);
}

const STATE_CLASS: Record<AnswerState, string> = {
  safe: "bg-success",
  finding: "bg-warning",
  empty: "bg-foreground/10",
};

/** Meter per grup: hitungan teks + strip satu ruas per pertanyaan (dekoratif). */
function GroupMeters({ groups }: { groups: GroupSummary[] }) {
  return (
    <ul aria-label="Hasil per grup" className="mt-3 grid gap-2 @md/digest:grid-cols-3">
      {groups.map((g) => {
        const Icon = g.icon;
        const done = g.answered === g.total;
        const summary =
          g.answered === 0
            ? "belum dijawab"
            : g.findings.length > 0
              ? `${g.findings.length} temuan`
              : done
                ? `${g.total}/${g.total} ${g.allCoding ? "sesuai" : "aman"}`
                : `${g.answered}/${g.total} dijawab`;
        return (
          <li key={g.linkId} className="rounded-md bg-card px-2.5 py-2 ring-1 ring-foreground/5 dark:bg-input/30">
            <p className="flex items-center gap-1.5 text-xs">
              <Icon aria-hidden className="size-3.5 text-muted-foreground" />
              <span className="font-medium">{g.label}</span>
              <span
                className={cn(
                  "ml-auto tabular-nums",
                  g.findings.length > 0 ? "font-medium text-warning" : done ? "text-success" : "text-muted-foreground",
                )}
              >
                {summary}
              </span>
            </p>
            <div aria-hidden className="mt-1.5 flex gap-0.5">
              {g.states.map((s) => (
                <span key={s.linkId} className={cn("h-1.5 flex-1 rounded-full", STATE_CLASS[s.state])} />
              ))}
            </div>
            {g.findings.length > 0 && (
              <p className="mt-1.5 text-[11px] text-pretty text-muted-foreground">
                {g.findings.map((f) => `${f.linkId} ${f.short}: ${f.answer}`).join(" · ")}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Kartu ringkasan pengkajian resep: hasil, meter per grup, referensi, peringatan. */
export function QuestionnaireResponseDigest({
  digest,
  problem,
  className,
}: {
  digest: QuestionnaireResponseDigestData | null;
  problem?: string | null;
  className?: string;
}) {
  if (!digest) return problem ? <DigestProblem problem={problem} className={className} /> : null;
  const status = statusMeta(digest.status);
  const StatusIcon = status?.icon;
  return (
    <DigestCard
      label="Ringkasan pengkajian resep"
      icon={digest.findingCount > 0 ? ClipboardXIcon : ClipboardCheckIcon}
      title={digest.title}
      code="Questionnaire Q0007"
      badge="Pengkajian resep"
      className={className}
      aside={
        <p className="inline-flex items-center gap-1 text-sm font-medium">
          {StatusIcon && <StatusIcon aria-hidden className="size-3.5 text-muted-foreground" />}
          {digest.status ? (status?.label ?? digest.status) : "Tanpa status"}
        </p>
      }
      meta={digest.meta}
      warnings={digest.warnings}
      notes={digest.notes}
    >
      <GroupMeters groups={digest.groups} />
    </DigestCard>
  );
}
