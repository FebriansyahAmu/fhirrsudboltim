"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type FieldErrors,
  type FieldPath,
  type Resolver,
} from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import { PlusIcon, Trash2Icon } from "lucide-react";
import {
  diagnosticReportFormSchema,
  diagnosticReportGetSchema,
  type DiagnosticReportFormValues,
  type DiagnosticReportGetValues,
  type DrCategory,
  type DrStatus,
} from "@/app/lib/schemas/diagnostic-report.schema";
import type { DiagnosticReportPayload, FhirReference } from "@/app/lib/types/fhir";
import type { HttpMethod } from "@/app/lib/types/api";
import { nowWallClock, wallClockToIso } from "@/app/lib/datetime-wita";
import { safeJsonParse, safeJsonStringify } from "@/app/lib/utils/security";
import { ChoiceField, type ChoiceOption } from "@/app/components/modules/form/ChoiceField";
import { DateTimeField } from "@/app/components/modules/form/DateTimeField";
import { FormField } from "@/app/components/modules/form/FormField";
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
import { Textarea } from "@/components/ui/textarea";
import { DiagnosticReportDigest, digestDiagnosticReport, useDiagnosticReportDigest } from "./DiagnosticReportDigest";
import {
  CATEGORY_OPTIONS,
  CATEGORY_SYSTEM,
  LAB_LEAD,
  LOINC_SYSTEM,
  LOINC_TEMPLATES,
  ORG_ID,
  STATUS_OPTIONS,
  categoryMeta,
  identifierSystem,
  statusMeta,
  templateByCode,
} from "./diagnostic-report-options";

const ENDPOINT = "/DiagnosticReport";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const MONO = "font-mono text-xs md:text-xs";
const SAMPLE_UUID = "00000000-0000-0000-0000-000000000000";

/** Contoh payload — bentuk laporan SIMGOS yang diterima. Ganti referensinya sebelum kirim. */
const EXAMPLE_DR = JSON.stringify(
  {
    resourceType: "DiagnosticReport",
    identifier: [{ system: identifierSystem(), use: "official", value: "26120900001" }],
    basedOn: [{ reference: `ServiceRequest/${SAMPLE_UUID}` }],
    status: "final",
    category: [{ coding: [{ system: CATEGORY_SYSTEM, code: "HM", display: "Hematology" }] }],
    code: { coding: [{ system: LOINC_SYSTEM, code: "58410-2", display: "CBC panel - Blood by Automated count" }] },
    subject: { reference: "Patient/PXXXXXXXXXX", display: "Nama pasien" },
    encounter: { reference: `Encounter/${SAMPLE_UUID}` },
    effectiveDateTime: "2026-12-09T10:20:00+08:00",
    issued: "2026-12-09T10:20:00+08:00",
    performer: [
      { reference: `Organization/${ORG_ID || "100000000"}` },
      { reference: `Practitioner/${LAB_LEAD.id}`, display: LAB_LEAD.display },
    ],
    specimen: [{ reference: `Specimen/${SAMPLE_UUID}` }],
    result: [{ reference: `Observation/${SAMPLE_UUID}` }, { reference: `Observation/${SAMPLE_UUID}` }],
    conclusion: "Dalam batas normal",
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902): laporan diubah & diberi kesimpulan. */
const EXAMPLE_PATCH = JSON.stringify(
  [
    { op: "replace", path: "/status", value: "amended" },
    { op: "add", path: "/conclusion", value: "Leukositosis ringan" },
  ],
  null,
  2,
);

const CATEGORY_CHOICES: ChoiceOption<DrCategory>[] = CATEGORY_OPTIONS.map((o) => ({ value: o.value, label: o.label, icon: o.icon }));
const STATUS_CHOICES: ChoiceOption<DrStatus>[] = STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label, icon: o.icon }));

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

function GetForm({
  onSubmit,
  loading,
}: {
  onSubmit: (params: { queryParams?: Record<string, string | undefined>; resourceId?: string }) => void;
  loading: boolean;
}) {
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<DiagnosticReportGetValues>({
    resolver: yupResolver(diagnosticReportGetSchema) as unknown as Resolver<DiagnosticReportGetValues>,
    defaultValues: { diagnosticReportId: "", patientId: "", encounterId: "" },
  });

  const onValid = (data: DiagnosticReportGetValues) => {
    if (data.diagnosticReportId) {
      onSubmit({ resourceId: data.diagnosticReportId });
      return;
    }
    if (!data.patientId && !data.encounterId) {
      setError("diagnosticReportId", { message: "Isi ID, atau cari dengan pasien / kunjungan" });
      setFocus("diagnosticReportId");
      return;
    }
    onSubmit({
      queryParams: {
        subject: data.patientId || undefined,
        encounter: data.encounterId || undefined,
      },
    });
  };

  return (
    <search aria-label="Cari DiagnosticReport" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu laporan, atau cari laporan milik pasien dan/atau kunjungan tertentu."
        >
          <FormField
            label="ID DiagnosticReport"
            hint="Opsional — bila diisi, parameter lain diabaikan"
            error={errors.diagnosticReportId?.message}
          >
            {(a) => (
              <Input {...a} {...ID_INPUT} {...register("diagnosticReportId")} placeholder="UUID DiagnosticReport" className={MONO} />
            )}
          </FormField>
          <div className="grid gap-3 @md/form:grid-cols-2">
            <FormField label="Pasien" hint="subject" error={errors.patientId?.message}>
              {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
            </FormField>
            <FormField label="Kunjungan" hint="encounter" error={errors.encounterId?.message}>
              {(a) => <RefInput {...a} prefix="Encounter/" {...register("encounterId")} placeholder="UUID Encounter" />}
            </FormField>
          </div>
        </FormSection>
        <SubmitBar method="GET" endpoint={ENDPOINT} loading={loading} />
      </form>
    </search>
  );
}

// ─────────────────────────────────────────────
// POST / PUT / PATCH
// ─────────────────────────────────────────────

const CUSTOM = "__custom";
const LEAD = "__lead";

const baseDefaults = (): DiagnosticReportFormValues => {
  const now = nowWallClock();
  return {
    diagnosticReportId: "",
    identifierValue: "",
    category: "CH",
    code: "2345-7",
    codeDisplay: "Glucose [Mass/volume] in Serum or Plasma",
    status: "final",
    results: [{ id: "" }],
    conclusion: "",
    patientId: "",
    patientDisplay: "",
    encounterId: "",
    serviceRequestId: "",
    specimenId: "",
    organizationId: ORG_ID,
    practitionerId: LAB_LEAD.id,
    practitionerDisplay: LAB_LEAD.display,
    effectiveAt: now,
    issuedSame: true,
    issuedAt: now,
  };
};

/** Urutan tampilan field (di atas & di bawah daftar hasil) untuk fokus galat. */
const FOCUS_ORDER_TOP = ["diagnosticReportId", "category", "code", "codeDisplay", "status"] as const;
const FOCUS_ORDER_BOTTOM = [
  "conclusion",
  "patientId",
  "patientDisplay",
  "encounterId",
  "serviceRequestId",
  "specimenId",
  "practitionerId",
  "practitionerDisplay",
  "organizationId",
  "identifierValue",
  "effectiveAt",
  "issuedAt",
] as const;

type Values = Partial<Omit<DiagnosticReportFormValues, "results">> & { results?: Partial<{ id: string }>[] };

/** Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai ringkasan langsung). */
function buildPayload(data: Values, method: HttpMethod): DiagnosticReportPayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.diagnosticReportId);
  const category = categoryMeta(data.category);
  const patient = t(data.patientId);
  const encounter = t(data.encounterId);
  const sr = t(data.serviceRequestId);
  const specimen = t(data.specimenId);
  const org = t(data.organizationId);
  const doctor = t(data.practitionerId);
  const doctorName = t(data.practitionerDisplay);
  const conclusion = t(data.conclusion);
  const effective = wallClockToIso(data.effectiveAt) ?? "";
  const issued = data.issuedSame === false ? (wallClockToIso(data.issuedAt) ?? "") : effective;
  const results = (data.results ?? []).map((r) => t(r?.id)).filter(Boolean);

  const performer: FhirReference[] = [];
  if (org) performer.push({ reference: `Organization/${org}` });
  if (doctor) performer.push({ reference: `Practitioner/${doctor}`, ...(doctorName ? { display: doctorName } : {}) });

  return {
    resourceType: "DiagnosticReport",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    identifier: [{ system: identifierSystem(), use: "official", value: t(data.identifierValue) }],
    ...(sr ? { basedOn: [{ reference: `ServiceRequest/${sr}` }] } : {}),
    status: (data.status ?? "final") as DiagnosticReportPayload["status"],
    ...(category ? { category: [{ coding: [{ system: CATEGORY_SYSTEM, code: category.value, display: category.display }] }] } : {}),
    code: { coding: [{ system: LOINC_SYSTEM, code: t(data.code), display: t(data.codeDisplay) }] },
    subject: {
      reference: patient ? `Patient/${patient}` : "",
      ...(t(data.patientDisplay) ? { display: t(data.patientDisplay) } : {}),
    },
    encounter: { reference: encounter ? `Encounter/${encounter}` : "" },
    effectiveDateTime: effective,
    issued,
    ...(performer.length ? { performer } : {}),
    ...(specimen ? { specimen: [{ reference: `Specimen/${specimen}` }] } : {}),
    ...(results.length ? { result: results.map((r) => ({ reference: `Observation/${r}` })) } : {}),
    ...(conclusion ? { conclusion } : {}),
  };
}

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: DiagnosticReportPayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_DR);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const [customCode, setCustomCode] = useState(false);
  const [customDoctor, setCustomDoctor] = useState(false);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);
  const addResultRef = useRef<HTMLButtonElement>(null);
  const resultsHeadId = useId();
  const issuedSwitchId = useId();

  const rawDigest = useDiagnosticReportDigest(mode === "raw" && !isPatch ? rawJson : "");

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

  const form = useForm<DiagnosticReportFormValues>({
    resolver: yupResolver(diagnosticReportFormSchema) as unknown as Resolver<DiagnosticReportFormValues>,
    defaultValues: baseDefaults(),
    // Fokus galat diatur sendiri menurut urutan TAMPILAN: baris hasil yang
    // ditambah belakangan terdaftar setelah kolom pasien, dan daftar hasil
    // kosong tak punya kolom untuk difokus.
    shouldFocusError: false,
  });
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
  } = form;
  const { fields: resultFields, append: appendResult, remove: removeResult } = useFieldArray({ control, name: "results" });

  const watched = useWatch({ control }) as Values;
  const formDigest = useMemo(
    () => (mode === "form" ? digestDiagnosticReport(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );

  const revalidate = (...names: FieldPath<DiagnosticReportFormValues>[]) => {
    if (submitCount > 0) void trigger(names);
  };

  // Templat pemeriksaan: LOINC kategori terpilih + isi sendiri.
  const category = watched.category;
  const active = templateByCode(watched.code);
  const templateChoices = useMemo<ChoiceOption[]>(
    () => [
      ...LOINC_TEMPLATES.filter((tp) => tp.category === category).map((tp) => ({ value: tp.key, label: tp.label })),
      { value: CUSTOM, label: "Isi sendiri" },
    ],
    [category],
  );
  const templateValue = active && !customCode ? active.key : customCode || (watched.code ?? "").trim() ? CUSTOM : "";

  const applyTemplate = (key: string) => {
    const opts = { shouldDirty: true } as const;
    if (key === CUSTOM) {
      setCustomCode(true);
      setValue("code", "", opts);
      setValue("codeDisplay", "", opts);
      revalidate("code", "codeDisplay");
      window.setTimeout(() => setFocus("code"), 0);
      return;
    }
    const tp = LOINC_TEMPLATES.find((x) => x.key === key);
    if (!tp) return;
    setCustomCode(false);
    setValue("category", tp.category, opts);
    setValue("code", tp.code, opts);
    setValue("codeDisplay", tp.display, opts);
    revalidate("category", "code", "codeDisplay");
  };

  // Ganti kategori → kode templat kategori lain dikosongkan.
  const applyCategory = (next: DrCategory) => {
    const opts = { shouldDirty: true } as const;
    const current = templateByCode(getValues("code"));
    setValue("category", next, opts);
    if (current && current.category !== next) {
      setValue("code", "", opts);
      setValue("codeDisplay", "", opts);
    }
    revalidate("category", "code", "codeDisplay");
  };

  // Dokter pelaksana: dr. PK penanggung jawab lab atau dokter lain.
  const doctorValue = !customDoctor && (watched.practitionerId ?? "").trim() === LAB_LEAD.id ? LEAD : CUSTOM;
  const applyDoctor = (key: string) => {
    const opts = { shouldDirty: true } as const;
    if (key === LEAD) {
      setCustomDoctor(false);
      setValue("practitionerId", LAB_LEAD.id, opts);
      setValue("practitionerDisplay", LAB_LEAD.display, opts);
      revalidate("practitionerId");
      return;
    }
    setCustomDoctor(true);
    setValue("practitionerId", "", opts);
    setValue("practitionerDisplay", "", opts);
    revalidate("practitionerId");
    window.setTimeout(() => setFocus("practitionerId"), 0);
  };
  const doctorChoices: ChoiceOption[] = [
    { value: LEAD, label: "dr. Iswanto Korompot, Sp.PK" },
    { value: CUSTOM, label: "Dokter lain" },
  ];

  const onValidForm = (data: DiagnosticReportFormValues) => {
    if (method === "PUT" && !data.diagnosticReportId) {
      setError("diagnosticReportId", { message: "ID DiagnosticReport wajib untuk PUT" });
      setFocus("diagnosticReportId");
      return;
    }
    onSubmit({
      payload: buildPayload(data, method),
      resourceId: method === "PUT" ? data.diagnosticReportId : undefined,
    });
  };

  // Fokus galat mengikuti urutan tampilan (shouldFocusError dimatikan di atas).
  const onInvalidForm = (errs: FieldErrors<DiagnosticReportFormValues>) => {
    // PUT tanpa ID ikut dilaporkan meski isian lain juga galat → fokus ke ID (kolom teratas).
    if (method === "PUT" && !getValues("diagnosticReportId").trim()) {
      setError("diagnosticReportId", { message: "ID DiagnosticReport wajib untuk PUT" });
      setFocus("diagnosticReportId");
      return;
    }
    for (const name of FOCUS_ORDER_TOP) {
      if (errs[name]) return setFocus(name);
    }
    if (errs.results) {
      if (!Array.isArray(errs.results)) return addResultRef.current?.focus();
      const index = errs.results.findIndex((e) => e?.id);
      if (index >= 0) return setFocus(`results.${index}.id`);
    }
    for (const name of FOCUS_ORDER_BOTTOM) {
      if (errs[name]) return setFocus(name);
    }
  };

  const handleRawSubmit = () => {
    const text = isPatch ? patchJson : rawJson;
    const parsed = safeJsonParse(text);
    let error: string | null = null;
    if (parsed === null || typeof parsed !== "object") {
      error = "JSON tidak valid. Periksa tanda kutip, koma, dan kurung.";
    } else if (isPatch) {
      error = patchError(parsed);
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "DiagnosticReport") {
      error = 'Payload harus berupa objek dengan "resourceType": "DiagnosticReport". Untuk JSON Patch, pilih metode PATCH.';
    }
    if (error) {
      setRawError(error);
      rawRef.current?.focus();
      return;
    }
    setRawError(null);
    // PUT/PATCH butuh ID di URL: dari isian, atau (PUT) dari `id` di payload.
    const fromBody = !isPatch && typeof (parsed as { id?: unknown }).id === "string" ? (parsed as { id: string }).id : "";
    const id = rawId.trim() || fromBody;
    if (needsId && !id) {
      setRawIdError(`ID DiagnosticReport wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as DiagnosticReportPayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;
  const resultsListError =
    errors.results && !Array.isArray(errors.results)
      ? (errors.results.root?.message ?? (errors.results as { message?: string }).message)
      : undefined;
  const issuedSame = watched.issuedSame !== false;
  const filledResults = (watched.results ?? []).filter((r) => (r?.id ?? "").trim()).length;

  const idField = (
    <FormField
      label="ID DiagnosticReport"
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
          placeholder="UUID DiagnosticReport"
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
          operasi yang hanya mengubah bagian tertentu. Contoh di bawah menandai laporan sebagai{" "}
          <code className="font-mono text-[11px]">amended</code> dan menambahkan{" "}
          <code className="font-mono text-[11px]">/conclusion</code>.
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
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status, /conclusion, atau /result/0."
        />
        <SubmitBar method={method} endpoint={endpoint} loading={loading} />
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <PayloadModeToggle value={mode} onChange={setMode} />

      {mode === "form" ? (
        <form onSubmit={handleSubmit(onValidForm, onInvalidForm)} noValidate className="@container/form space-y-5">
          {method === "PUT" && (
            <FormSection title="Identifikasi">
              <FormField label="ID DiagnosticReport" required hint={UUID_HINT} error={errors.diagnosticReportId?.message}>
                {(a) => (
                  <Input {...a} {...ID_INPUT} {...register("diagnosticReportId")} placeholder="UUID DiagnosticReport" className={MONO} />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection title="Pemeriksaan" description="Kategori v2-0074 dan kode LOINC — templat berisi kode yang sudah diterima Satu Sehat.">
            <Controller
              control={control}
              name="category"
              render={({ field }) => (
                <FormField label="Kategori" required hint={categoryMeta(field.value)?.hint} error={errors.category?.message}>
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={CATEGORY_CHOICES}
                      value={field.value}
                      onChange={applyCategory}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            <FormField label="Templat" hint="Mengisi kode & nama pemeriksaan">
              {(a) => <ChoiceField {...a} variant="pills" options={templateChoices} value={templateValue} onChange={applyTemplate} />}
            </FormField>
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
              <FormField label="Kode LOINC" required hint="mis. 2345-7" error={errors.code?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("code")} placeholder="Kode" className={MONO} />}
              </FormField>
              <FormField label="Nama pemeriksaan" required hint="display" error={errors.codeDisplay?.message}>
                {(a) => <Input {...a} {...register("codeDisplay")} autoComplete="off" placeholder="mis. Glucose [Mass/volume] in Serum or Plasma" />}
              </FormField>
            </div>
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
          </FormSection>

          <FormSection
            title="Hasil"
            description="Observation lab yang SUDAH terkirim — satu baris per parameter (darah lengkap bisa 11 hasil)."
          >
            <ol aria-label="Daftar hasil Observation" className="space-y-2">
              {resultFields.map((f, index) => {
                const err = Array.isArray(errors.results) ? errors.results[index] : undefined;
                return (
                  <li key={f.id} className="flex items-start gap-2">
                    <span
                      aria-hidden
                      className="mt-2 inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-primary/10 font-mono text-[11px] text-primary tabular-nums"
                    >
                      {index + 1}
                    </span>
                    <FormField label={`Hasil ${index + 1}`} srOnlyLabel error={err?.id?.message} className="min-w-0 flex-1">
                      {(a) => (
                        <RefInput {...a} prefix="Observation/" {...register(`results.${index}.id`)} placeholder="UUID Observation" />
                      )}
                    </FormField>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Hapus hasil ${index + 1}`}
                      onClick={() => {
                        removeResult(index);
                        window.setTimeout(() => {
                          if (index > 0) setFocus(`results.${index - 1}.id`);
                          else addResultRef.current?.focus();
                        }, 0);
                        revalidate("results");
                      }}
                      className="mt-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2Icon aria-hidden />
                    </Button>
                  </li>
                );
              })}
            </ol>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button
                ref={addResultRef}
                type="button"
                variant="secondary"
                size="sm"
                aria-describedby={resultsListError ? `${resultsHeadId}-error` : undefined}
                onClick={() => {
                  appendResult({ id: "" }, { shouldFocus: true, focusName: `results.${resultFields.length}.id` });
                  revalidate("results");
                }}
              >
                <PlusIcon aria-hidden data-icon="inline-start" />
                Tambah hasil
              </Button>
              <span className="text-xs text-muted-foreground tabular-nums">
                {resultFields.length === 0 ? "Belum ada hasil" : `${filledResults} dari ${resultFields.length} terisi`}
              </span>
            </div>
            {resultsListError && (
              <p id={`${resultsHeadId}-error`} className="text-xs text-destructive">
                {resultsListError}
              </p>
            )}
            <FormField label="Kesimpulan" hint="Opsional — conclusion, catatan dokter atas hasil" error={errors.conclusion?.message}>
              {(a) => <Textarea {...a} {...register("conclusion")} rows={2} placeholder="mis. Dalam batas normal" />}
            </FormField>
          </FormSection>

          <FormSection
            title="Pasien & rujukan"
            description="Pasien dan Encounter wajib. SIMGOS juga menautkan ServiceRequest (permintaan) dan Specimen."
          >
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Pasien" required hint="subject" error={errors.patientId?.message}>
                {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
              </FormField>
              <FormField label="Nama pasien" hint="Opsional" error={errors.patientDisplay?.message}>
                {(a) => <Input {...a} {...register("patientDisplay")} autoComplete="off" placeholder="Nama lengkap" />}
              </FormField>
              <FormField label="Encounter" required hint="encounter" error={errors.encounterId?.message}>
                {(a) => <RefInput {...a} prefix="Encounter/" {...register("encounterId")} placeholder="UUID Encounter" />}
              </FormField>
              <FormField label="ServiceRequest" hint="Opsional — basedOn" error={errors.serviceRequestId?.message}>
                {(a) => <RefInput {...a} prefix="ServiceRequest/" {...register("serviceRequestId")} placeholder="UUID ServiceRequest" />}
              </FormField>
              <FormField label="Specimen" hint="Opsional" error={errors.specimenId?.message}>
                {(a) => <RefInput {...a} prefix="Specimen/" {...register("specimenId")} placeholder="UUID Specimen" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection
            title="Pelaksana & waktu"
            description="Pelaksana wajib (Rule 10384): Organization RS + dokter yang menandatangani hasil. Jam dalam WITA."
          >
            <FormField label="Dokter" hint="Pelaksana ±69% laporan terkirim">
              {(a) => <ChoiceField {...a} variant="pills" options={doctorChoices} value={doctorValue} onChange={applyDoctor} />}
            </FormField>
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="ID dokter" required hint="performer Practitioner" error={errors.practitionerId?.message}>
                {(a) => <RefInput {...a} prefix="Practitioner/" {...register("practitionerId")} placeholder="ID IHS dokter" />}
              </FormField>
              <FormField label="Nama dokter" hint="Opsional" error={errors.practitionerDisplay?.message}>
                {(a) => <Input {...a} {...register("practitionerDisplay")} autoComplete="off" placeholder="Nama & gelar" />}
              </FormField>
              <FormField
                label="Organization"
                hint={ORG_ID ? "Terisi ID fasilitas — kosongkan bila tidak perlu" : "Opsional — ID fasilitas"}
                error={errors.organizationId?.message}
              >
                {(a) => <RefInput {...a} prefix="Organization/" {...register("organizationId")} placeholder="ID IHS fasilitas" />}
              </FormField>
              <FormField
                label="Nomor identifier"
                required
                hint={identifierSystem().replace("http://", "")}
                error={errors.identifierValue?.message}
              >
                {(a) => <RefInput {...a} prefix="diagnostic/…/lab/" {...register("identifierValue")} placeholder="ID tindakan lab" />}
              </FormField>
            </div>
            <Controller
              control={control}
              name="effectiveAt"
              render={({ field }) => (
                <FormField label="Waktu pemeriksaan" required hint="effectiveDateTime — saat hasil final" error={errors.effectiveAt?.message}>
                  {(a) => (
                    <DateTimeField
                      {...a}
                      ref={field.ref}
                      value={field.value}
                      onChange={(v) => {
                        field.onChange(v);
                        revalidate("issuedAt");
                      }}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            <Controller
              control={control}
              name="issuedSame"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch
                    id={issuedSwitchId}
                    ref={field.ref}
                    size="sm"
                    checked={field.value}
                    onBlur={field.onBlur}
                    onCheckedChange={(on) => {
                      field.onChange(on);
                      // Mulai dari waktu pemeriksaan agar tak perlu memilih dari kosong.
                      if (!on) setValue("issuedAt", getValues("effectiveAt") || nowWallClock());
                      revalidate("issuedAt");
                    }}
                  />
                  <Label htmlFor={issuedSwitchId} className="text-xs font-normal">
                    Waktu terbit sama dengan waktu pemeriksaan (seperti SIMGOS)
                  </Label>
                </div>
              )}
            />
            {/* Tetap dipasang (hanya disembunyikan) agar urutan fokus galat = urutan tampilan. */}
            <div hidden={issuedSame}>
              <Controller
                control={control}
                name="issuedAt"
                render={({ field }) => (
                  <FormField label="Waktu terbit" required hint="issued — saat laporan dirilis" error={errors.issuedAt?.message}>
                    {(a) => <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />}
                  </FormField>
                )}
              />
            </div>
          </FormSection>

          <DiagnosticReportDigest digest={formDigest} />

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
          <DiagnosticReportDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "DiagnosticReport", … }'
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

export default function DiagnosticReportForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: ResourceFormProps<DiagnosticReportPayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: DiagnosticReportPayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
