"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  CheckCheckIcon,
  CheckIcon,
  CircleSlashIcon,
  ListFilterIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { Controller, useForm, useWatch, type Control, type FieldErrors, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  questionnaireResponseFormSchema,
  questionnaireResponseGetSchema,
  type QrStatusCode,
  type QuestionnaireResponseFormValues,
  type QuestionnaireResponseGetValues,
} from "@/app/lib/schemas/questionnaire-response.schema";
import type { QuestionnaireResponseItem, QuestionnaireResponsePayload } from "@/app/lib/types/fhir";
import type { HttpMethod } from "@/app/lib/types/api";
import { nowWallClock, wallClockToIso } from "@/app/lib/datetime-wita";
import { safeJsonParse, safeJsonStringify } from "@/app/lib/utils/security";
import { ChoiceField, type ChoiceOption } from "@/app/components/modules/form/ChoiceField";
import { DateTimeField } from "@/app/components/modules/form/DateTimeField";
import { FormField, labelIdOf } from "@/app/components/modules/form/FormField";
import { FormSection } from "@/app/components/modules/form/FormSection";
import { ID_INPUT, countErrors, patchError } from "@/app/components/modules/form/form-utils";
import { PayloadModeToggle, type PayloadMode } from "@/app/components/modules/form/PayloadModeToggle";
import { RawJsonEditor } from "@/app/components/modules/form/RawJsonEditor";
import { RefInput } from "@/app/components/modules/form/RefInput";
import { SubmitBar } from "@/app/components/modules/form/SubmitBar";
import type { AutofillRaw, ResourceFormProps } from "@/app/components/modules/form/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  QuestionnaireResponseDigest,
  digestQuestionnaireResponse,
  useQuestionnaireResponseDigest,
} from "./QuestionnaireResponseDigest";
import {
  CODING_ANSWERS,
  ITEM_4_TEXT,
  Q0007_GROUPS,
  Q0007_URL,
  SAFE_ANSWER,
  STATUS_OPTIONS,
  isFinding,
  statusMeta,
  type CodingAnswer,
  type Q0007Group,
  type Q0007Question,
} from "./questionnaire-response-options";

const ENDPOINT = "/QuestionnaireResponse";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const MONO = "font-mono text-xs md:text-xs";

/** Contoh payload — struktur Q0007 setingkat (grup 1–3 + item 4). Ganti referensinya sebelum kirim. */
const EXAMPLE_QR = JSON.stringify(
  {
    resourceType: "QuestionnaireResponse",
    questionnaire: Q0007_URL,
    status: "completed",
    subject: { reference: "Patient/PXXXXXXXXXX", display: "Nama pasien" },
    encounter: { reference: "Encounter/00000000-0000-0000-0000-000000000000" },
    authored: "2026-12-08T10:20:00+08:00",
    author: { reference: "Practitioner/10000000000", display: "Nama apoteker" },
    source: { reference: "Patient/PXXXXXXXXXX" },
    item: Q0007_GROUPS.map((g) => ({
      linkId: g.linkId,
      text: g.text,
      item: g.questions.map((q) => ({
        linkId: q.linkId,
        text: q.text,
        answer: [q.kind === "coding" ? { valueCoding: CODING_ANSWERS.sesuai } : { valueBoolean: false }],
      })),
    })),
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902): tandai salah input. */
const EXAMPLE_PATCH = JSON.stringify([{ op: "replace", path: "/status", value: "entered-in-error" }], null, 2);

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

const ANY = "any";
const GET_STATUS_OPTIONS: readonly ChoiceOption[] = [
  { value: ANY, label: "Semua", icon: ListFilterIcon },
  ...STATUS_OPTIONS.map((s) => ({ value: s.value, label: s.label, icon: s.icon })),
];

function GetForm({
  onSubmit,
  loading,
}: {
  onSubmit: (params: { queryParams?: Record<string, string | undefined>; resourceId?: string }) => void;
  loading: boolean;
}) {
  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<QuestionnaireResponseGetValues>({
    resolver: yupResolver(questionnaireResponseGetSchema) as unknown as Resolver<QuestionnaireResponseGetValues>,
    defaultValues: { questionnaireResponseId: "", patientId: "", encounterId: "", status: "" },
  });

  const onValid = (data: QuestionnaireResponseGetValues) => {
    if (data.questionnaireResponseId) {
      onSubmit({ resourceId: data.questionnaireResponseId });
      return;
    }
    if (!data.patientId && !data.encounterId) {
      setError("questionnaireResponseId", { message: "Isi ID, atau cari dengan pasien / Encounter" });
      setFocus("questionnaireResponseId");
      return;
    }
    onSubmit({
      queryParams: {
        questionnaire: Q0007_URL,
        patient: data.patientId ? `Patient/${data.patientId}` : undefined,
        encounter: data.encounterId ? `Encounter/${data.encounterId}` : undefined,
        status: data.status || undefined,
      },
    });
  };

  return (
    <search aria-label="Cari QuestionnaireResponse" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu pengkajian, atau cari milik pasien / kunjungan. Saringan Q0007 ditambahkan otomatis."
        >
          <FormField
            label="ID QuestionnaireResponse"
            hint="Opsional — bila diisi, parameter lain diabaikan"
            error={errors.questionnaireResponseId?.message}
          >
            {(a) => (
              <Input {...a} {...ID_INPUT} {...register("questionnaireResponseId")} placeholder="UUID QuestionnaireResponse" className={MONO} />
            )}
          </FormField>
          <div className="grid gap-3 @md/form:grid-cols-2">
            <FormField label="Pasien" hint="patient" error={errors.patientId?.message}>
              {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
            </FormField>
            <FormField label="Encounter" hint="encounter" error={errors.encounterId?.message}>
              {(a) => <RefInput {...a} prefix="Encounter/" {...register("encounterId")} placeholder="UUID Encounter" />}
            </FormField>
          </div>
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <FormField label="Status" hint="Hanya berlaku saat mencari dengan pasien / Encounter" error={errors.status?.message}>
                {(a) => (
                  <ChoiceField
                    {...a}
                    ref={field.ref}
                    variant="pills"
                    options={GET_STATUS_OPTIONS}
                    value={field.value || ANY}
                    onChange={(v) => field.onChange(v === ANY ? "" : v)}
                    onBlur={field.onBlur}
                  />
                )}
              </FormField>
            )}
          />
        </FormSection>
        <SubmitBar method="GET" endpoint={ENDPOINT} loading={loading} />
      </form>
    </search>
  );
}

// ─────────────────────────────────────────────
// Daftar periksa Q0007
// ─────────────────────────────────────────────

const ANSWER_OPTIONS: Record<Q0007Question["kind"], readonly ChoiceOption[]> = {
  // Jawaban aman selalu di kiri → mudah dipindai.
  coding: [
    { value: "sesuai", label: "Sesuai", icon: CheckIcon, tone: "success" },
    { value: "tidak_sesuai", label: "Tidak sesuai", icon: XIcon, tone: "warning" },
  ],
  boolean: [
    { value: "tidak_ada", label: "Tidak ada", icon: CircleSlashIcon, tone: "success" },
    { value: "ada", label: "Ada", icon: TriangleAlertIcon, tone: "warning" },
  ],
};

type Values = Partial<QuestionnaireResponseFormValues>;

function QuestionRow({
  question,
  control,
  error,
  onAnswer,
}: {
  question: Q0007Question;
  control: Control<QuestionnaireResponseFormValues>;
  error?: string;
  onAnswer: () => void;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const findingId = `${id}-finding`;
  return (
    <Controller
      control={control}
      name={question.name}
      render={({ field }) => {
        const finding = isFinding(question, field.value);
        return (
          <li
            className={cn(
              "grid gap-2 rounded-md px-2.5 py-2 transition-colors @md/form:grid-cols-[minmax(0,1fr)_16rem] @md/form:items-center motion-reduce:transition-none",
              finding ? "bg-warning-muted/70 dark:bg-warning-muted/40" : "hover:bg-muted/60 dark:hover:bg-input/20",
            )}
          >
            <div className="flex min-w-0 items-start gap-2">
              <span className="mt-px shrink-0 rounded bg-card px-1.5 py-px font-mono text-[11px] text-muted-foreground ring-1 ring-foreground/5 dark:bg-input/30">
                {question.linkId}
              </span>
              <div className="min-w-0 space-y-0.5">
                <p id={labelIdOf(id)} className="text-xs leading-relaxed text-pretty">
                  {question.text}
                </p>
                {finding && (
                  <p id={findingId} className="flex items-center gap-1 text-[11px] font-medium text-warning">
                    <TriangleAlertIcon aria-hidden className="size-3" />
                    Temuan — {question.kind === "coding" ? "tidak sesuai" : "ada masalah"}, perlu tindak lanjut
                  </p>
                )}
                {error && (
                  <p id={errorId} className="text-[11px] text-destructive">
                    {error}
                  </p>
                )}
              </div>
            </div>
            <ChoiceField
              id={id}
              ref={field.ref}
              aria-invalid={error ? true : undefined}
              aria-describedby={[finding ? findingId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined}
              variant="segmented"
              iconsAlways
              options={ANSWER_OPTIONS[question.kind]}
              value={field.value}
              onChange={(v) => {
                field.onChange(v);
                onAnswer();
              }}
              onBlur={field.onBlur}
            />
          </li>
        );
      }}
    />
  );
}

function ChecklistGroup({
  group,
  control,
  values,
  errors,
  onAllSafe,
  onAnswer,
}: {
  group: Q0007Group;
  control: Control<QuestionnaireResponseFormValues>;
  values: Values;
  errors: FieldErrors<QuestionnaireResponseFormValues>;
  onAllSafe: () => void;
  onAnswer: () => void;
}) {
  const titleId = useId();
  const Icon = group.icon;
  const findings = group.questions.filter((q) => isFinding(q, values[q.name] as string | undefined)).length;
  const answered = group.questions.filter((q) => values[q.name]).length;
  const total = group.questions.length;
  const allCoding = group.questions.every((q) => q.kind === "coding");
  const summary =
    findings > 0
      ? `${findings} temuan`
      : answered === total
        ? `${total}/${total} ${allCoding ? "sesuai" : "aman"}`
        : `${answered}/${total} dijawab`;

  return (
    <div role="group" aria-labelledby={titleId} className="rounded-lg bg-muted/40 p-2 dark:bg-input/10">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 pb-1.5">
        <span aria-hidden className="flex size-6 items-center justify-center rounded-md bg-accent text-accent-foreground">
          <Icon className="size-3.5" />
        </span>
        <p id={titleId} className="text-sm font-medium">
          {group.linkId} · {group.text}
          <span className="sr-only">, {summary}</span>
        </p>
        <span
          aria-hidden
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-px text-[11px] font-medium tabular-nums",
            findings > 0 ? "bg-warning-muted text-warning" : "bg-success-muted text-success",
          )}
        >
          {findings > 0 ? <TriangleAlertIcon className="size-3" /> : <CheckIcon className="size-3" />}
          {summary}
        </span>
        <Button type="button" variant="ghost" size="xs" className="ml-auto" onClick={onAllSafe} disabled={findings === 0 && answered === total}>
          <CheckCheckIcon aria-hidden data-icon="inline-start" />
          Semua {allCoding ? "sesuai" : "aman"}
          <span className="sr-only"> untuk {group.label}</span>
        </Button>
      </div>
      <ul className="space-y-0.5">
        {group.questions.map((q) => (
          <QuestionRow key={q.name} question={q} control={control} error={errors[q.name]?.message} onAnswer={onAnswer} />
        ))}
      </ul>
    </div>
  );
}

// ─────────────────────────────────────────────
// POST / PUT / PATCH
// ─────────────────────────────────────────────

const STATUS_CHOICES: readonly ChoiceOption<QrStatusCode>[] = STATUS_OPTIONS.map((s) => ({
  value: s.value,
  label: s.label,
  icon: s.icon,
}));

const DEFAULT_ANSWERS = Object.fromEntries(
  Q0007_GROUPS.flatMap((g) => g.questions).map((q) => [q.name, SAFE_ANSWER[q.kind]]),
) as Pick<QuestionnaireResponseFormValues, Q0007Question["name"]>;

function answerItem(q: Q0007Question, value: string | undefined): QuestionnaireResponseItem {
  const answer =
    q.kind === "coding"
      ? value && value in CODING_ANSWERS
        ? [{ valueCoding: { ...CODING_ANSWERS[value as CodingAnswer] } }]
        : undefined
      : value === "ada" || value === "tidak_ada"
        ? [{ valueBoolean: value === "ada" }]
        : undefined;
  return { linkId: q.linkId, text: q.text, ...(answer ? { answer } : {}) };
}

/**
 * Rakit payload dari isian (struktur Q0007 setingkat: grup 1–3, item 4 opsional).
 * Toleran terhadap isian belum lengkap (dipakai juga untuk ringkasan langsung).
 */
function buildPayload(data: Values, method: HttpMethod): QuestionnaireResponsePayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.questionnaireResponseId);
  const patient = t(data.patientId);
  const patientName = t(data.patientDisplay);
  const author = t(data.authorId);
  const authorName = t(data.authorDisplay);
  const encounter = t(data.encounterId);
  const medication = t(data.medicationRequestId);

  const items: QuestionnaireResponseItem[] = Q0007_GROUPS.map((g) => ({
    linkId: g.linkId,
    text: g.text,
    item: g.questions.map((q) => answerItem(q, data[q.name] as string | undefined)),
  }));
  if (data.medicationRequestSet && medication) {
    items.push({ linkId: "4", text: ITEM_4_TEXT, answer: [{ valueReference: { reference: `MedicationRequest/${medication}` } }] });
  }

  return {
    resourceType: "QuestionnaireResponse",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    questionnaire: Q0007_URL,
    status: data.status ?? "completed",
    subject: { reference: patient ? `Patient/${patient}` : "", ...(patientName ? { display: patientName } : {}) },
    encounter: { reference: encounter ? `Encounter/${encounter}` : "" },
    authored: wallClockToIso(data.authored) ?? "",
    author: { reference: author ? `Practitioner/${author}` : "", ...(authorName ? { display: authorName } : {}) },
    // Pasien sebagai sumber informasi — wajib bagi Satu Sehat.
    source: { reference: patient ? `Patient/${patient}` : "" },
    item: items,
  };
}

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: QuestionnaireResponsePayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;
  const medicationSwitchId = useId();

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_QR);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);

  const rawDigest = useQuestionnaireResponseDigest(mode === "raw" && !isPatch ? rawJson : "");

  // Autofill dari panel SIMGOS → pindah ke JSON mentah & isi payload.
  useEffect(() => {
    if (!autofillRaw?.json) return;
    const parsed = safeJsonParse(autofillRaw.json);
    setMode("raw");
    setRawJson(autofillRaw.json);
    setRawError(null);
    setRawIdError(null);
    const id = parsed && typeof parsed === "object" ? (parsed as { id?: unknown }).id : null;
    setRawId(typeof id === "string" ? id : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat nonce berganti
  }, [autofillRaw?.nonce]);

  const {
    register,
    control,
    handleSubmit,
    getValues,
    setValue,
    setError,
    setFocus,
    trigger,
    formState: { errors, submitCount },
  } = useForm<QuestionnaireResponseFormValues>({
    resolver: yupResolver(questionnaireResponseFormSchema) as unknown as Resolver<QuestionnaireResponseFormValues>,
    defaultValues: {
      questionnaireResponseId: "",
      status: "completed",
      authored: nowWallClock(),
      patientId: "",
      patientDisplay: "",
      encounterId: "",
      authorId: "",
      authorDisplay: "",
      ...DEFAULT_ANSWERS,
      medicationRequestSet: false,
      medicationRequestId: "",
    },
  });

  const watched = useWatch({ control }) as Values;
  const formDigest = useMemo(
    () =>
      mode === "form"
        ? digestQuestionnaireResponse(buildPayload(watched, method) as unknown as Record<string, unknown>)
        : null,
    [mode, watched, method],
  );

  const revalidate = (...names: (keyof QuestionnaireResponseFormValues)[]) => {
    if (submitCount > 0) void trigger(names);
  };

  const setAllSafe = (group: Q0007Group) => {
    for (const q of group.questions) setValue(q.name, SAFE_ANSWER[q.kind], { shouldDirty: true });
    revalidate(...group.questions.map((q) => q.name));
  };

  const onValidForm = (data: QuestionnaireResponseFormValues) => {
    if (method === "PUT" && !data.questionnaireResponseId) {
      setError("questionnaireResponseId", { message: "ID QuestionnaireResponse wajib untuk PUT" });
      setFocus("questionnaireResponseId");
      return;
    }
    onSubmit({
      payload: buildPayload(data, method),
      resourceId: method === "PUT" ? data.questionnaireResponseId : undefined,
    });
  };

  const handleRawSubmit = () => {
    const text = isPatch ? patchJson : rawJson;
    const parsed = safeJsonParse(text);
    let error: string | null = null;
    if (parsed === null || typeof parsed !== "object") {
      error = "JSON tidak valid. Periksa tanda kutip, koma, dan kurung.";
    } else if (isPatch) {
      error = patchError(parsed);
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "QuestionnaireResponse") {
      error = 'Payload harus berupa objek dengan "resourceType": "QuestionnaireResponse". Untuk JSON Patch, pilih metode PATCH.';
    }
    if (error) {
      setRawError(error);
      rawRef.current?.focus();
      return;
    }
    setRawError(null);
    // PUT/PATCH butuh ID di URL: dari isian, atau (PUT) dari `id` di payload.
    const fromBody =
      !isPatch && typeof (parsed as { id?: unknown }).id === "string" ? (parsed as { id: string }).id : "";
    const id = rawId.trim() || fromBody;
    if (needsId && !id) {
      setRawIdError(`ID QuestionnaireResponse wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({
      payload: parsed as QuestionnaireResponsePayload | unknown[],
      resourceId: needsId ? id : undefined,
    });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;

  const idField = (
    <FormField
      label="ID QuestionnaireResponse"
      required
      hint={isPatch ? UUID_HINT : "Diambil dari “id” di payload bila dikosongkan"}
      error={rawIdError ?? undefined}
    >
      {(a) => (
        <Input
          {...a}
          {...ID_INPUT}
          ref={rawIdRef}
          value={rawId}
          onChange={(e) => {
            setRawId(e.target.value);
            setRawIdError(null);
          }}
          placeholder="UUID QuestionnaireResponse"
          className={MONO}
        />
      )}
    </FormField>
  );

  // PATCH: hanya JSON Patch — form tidak berlaku.
  if (isPatch) {
    return (
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          handleRawSubmit();
        }}
      >
        <p className="text-xs text-pretty text-muted-foreground">
          PATCH Satu Sehat memakai <span className="font-medium text-foreground">JSON Patch</span> (RFC 6902): array
          operasi yang hanya mengubah bagian tertentu. Contoh di bawah menandai pengkajian sebagai salah input —{" "}
          <code className="font-mono text-[11px]">replace /status</code> menjadi{" "}
          <code className="font-mono text-[11px]">entered-in-error</code>.
        </p>
        {idField}
        <RawJsonEditor
          ref={rawRef}
          label="JSON Patch"
          value={patchJson}
          onChange={(v) => {
            setPatchJson(v);
            setRawError(null);
          }}
          error={rawError}
          placeholder='[{ "op": "replace", "path": "/status", "value": "amended" }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status, /author, atau /item/1/item/2/answer/0."
        />
        <SubmitBar method={method} endpoint={endpoint} loading={loading} />
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <PayloadModeToggle value={mode} onChange={setMode} />

      {mode === "form" ? (
        <form onSubmit={handleSubmit(onValidForm)} noValidate className="@container/form space-y-5">
          {method === "PUT" && (
            <FormSection title="Identifikasi">
              <FormField label="ID QuestionnaireResponse" required hint={UUID_HINT} error={errors.questionnaireResponseId?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("questionnaireResponseId")}
                    placeholder="UUID QuestionnaireResponse"
                    className={MONO}
                  />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Pengkajian"
            description={
              <>
                Kuesioner tetap <code className="font-mono text-[11px]">Questionnaire/Q0007</code> (pengkajian resep).
                Jam dalam WITA.
              </>
            }
          >
            <div className="grid gap-3 @lg/form:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
              <Controller
                control={control}
                name="status"
                render={({ field }) => (
                  <FormField label="Status" required hint={statusMeta(field.value)?.hint} error={errors.status?.message}>
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        variant="pills"
                        options={STATUS_CHOICES}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
              <Controller
                control={control}
                name="authored"
                render={({ field }) => (
                  <FormField label="Waktu pengkajian" required hint="authored" error={errors.authored?.message}>
                    {(a) => (
                      <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                    )}
                  </FormField>
                )}
              />
            </div>
          </FormSection>

          <FormSection title="Referensi" description="Satu Sehat mewajibkan pasien, Encounter, apoteker, dan sumber (source).">
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Pasien" required error={errors.patientId?.message}>
                {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
              </FormField>
              <FormField label="Nama pasien" hint="Opsional" error={errors.patientDisplay?.message}>
                {(a) => <Input {...a} {...register("patientDisplay")} autoComplete="off" placeholder="Nama lengkap" />}
              </FormField>
              <FormField label="Apoteker" required hint="author" error={errors.authorId?.message}>
                {(a) => <RefInput {...a} prefix="Practitioner/" {...register("authorId")} placeholder="ID IHS apoteker" />}
              </FormField>
              <FormField label="Nama apoteker" hint="Opsional" error={errors.authorDisplay?.message}>
                {(a) => <Input {...a} {...register("authorDisplay")} autoComplete="off" placeholder="Nama apoteker" />}
              </FormField>
              <FormField
                label="Encounter"
                required
                hint={`${UUID_HINT} — kunjungan asal resep`}
                error={errors.encounterId?.message}
                className="@md/form:col-span-2"
              >
                {(a) => <RefInput {...a} prefix="Encounter/" {...register("encounterId")} placeholder="UUID Encounter" />}
              </FormField>
            </div>
            <p className="text-xs text-muted-foreground">
              Sumber informasi (source) diisi otomatis dengan pasien — kosongnya source membuat kiriman ditolak.
            </p>
          </FormSection>

          <section aria-labelledby="qr-checklist-title" className="space-y-2.5">
            <div>
              <h3 id="qr-checklist-title" className="font-heading text-sm font-medium">
                Daftar periksa Q0007
              </h3>
              <p className="text-xs text-pretty text-muted-foreground">
                Bawaan sama dengan SIMGOS: semua persyaratan sesuai dan tanpa masalah klinis. Jawaban yang menyimpang
                disorot sebagai temuan.
              </p>
            </div>
            {Q0007_GROUPS.map((g) => (
              <ChecklistGroup
                key={g.linkId}
                group={g}
                control={control}
                values={watched}
                errors={errors}
                onAllSafe={() => setAllSafe(g)}
                onAnswer={() => revalidate(...g.questions.map((q) => q.name))}
              />
            ))}
          </section>

          <FormSection title="4 · Resep yang dikaji" description="Opsional — SIMGOS tidak mengirimkannya. Merujuk MedicationRequest yang sudah terkirim.">
            <Controller
              control={control}
              name="medicationRequestSet"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch
                    id={medicationSwitchId}
                    ref={field.ref}
                    size="sm"
                    checked={field.value}
                    onBlur={field.onBlur}
                    onCheckedChange={(on) => {
                      field.onChange(on);
                      revalidate("medicationRequestId");
                    }}
                  />
                  <Label htmlFor={medicationSwitchId} className="text-xs font-normal">
                    Sertakan resep <span className="text-muted-foreground">(item 4 · MedicationRequest)</span>
                  </Label>
                </div>
              )}
            />
            {/* Tetap dipasang (hanya disembunyikan) → urutan fokus galat = urutan tampilan. */}
            <div hidden={!watched.medicationRequestSet} className="rounded-lg bg-muted/40 p-3 dark:bg-input/20">
              <FormField label="MedicationRequest" required hint={UUID_HINT} error={errors.medicationRequestId?.message}>
                {(a) => (
                  <RefInput {...a} prefix="MedicationRequest/" {...register("medicationRequestId")} placeholder="UUID MedicationRequest" />
                )}
              </FormField>
            </div>
          </FormSection>

          <QuestionnaireResponseDigest digest={formDigest} />

          <SubmitBar method={method} endpoint={endpoint} loading={loading}>
            {submitCount > 0 && errorCount > 0 ? (
              <span className="text-destructive">{errorCount} isian perlu diperbaiki</span>
            ) : (
              <>
                Kolom bertanda <span className="text-destructive">*</span> wajib diisi
              </>
            )}
          </SubmitBar>
        </form>
      ) : (
        <form
          noValidate
          className="@container/form space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            handleRawSubmit();
          }}
        >
          {needsId && idField}
          <QuestionnaireResponseDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "QuestionnaireResponse", … }'
            onSyncFromForm={syncRaw}
          />
          <SubmitBar method={method} endpoint={endpoint} loading={loading}>
            {rawDigest.digest && rawDigest.digest.warnings.length > 0 && (
              <span className="text-warning">{rawDigest.digest.warnings.length} peringatan — lihat ringkasan di atas</span>
            )}
          </SubmitBar>
        </form>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// Komponen utama
// ─────────────────────────────────────────────

export default function QuestionnaireResponseForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: ResourceFormProps<QuestionnaireResponsePayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: QuestionnaireResponsePayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
