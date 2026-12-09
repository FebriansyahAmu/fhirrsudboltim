"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Controller,
  useForm,
  useWatch,
  type FieldErrors,
  type FieldPath,
  type Resolver,
} from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  allergyIntoleranceFormSchema,
  allergyIntoleranceGetSchema,
  type AiCategory,
  type AiClinical,
  type AiCodeSystem,
  type AiVerification,
  type AllergyIntoleranceFormValues,
  type AllergyIntoleranceGetValues,
} from "@/app/lib/schemas/allergy-intolerance.schema";
import type { AllergyIntolerancePayload } from "@/app/lib/types/fhir";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AllergyIntoleranceDigest,
  digestAllergyIntolerance,
  useAllergyIntoleranceDigest,
} from "./AllergyIntoleranceDigest";
import {
  ALLERGEN_TEMPLATES,
  CATEGORY_OPTIONS,
  CLINICAL_OPTIONS,
  CLINICAL_SYSTEM,
  CODE_SYSTEM_OPTIONS,
  NO_KNOWN_ALLERGY,
  SNOMED_SYSTEM,
  VERIFICATION_OPTIONS,
  VERIFICATION_SYSTEM,
  categoryMeta,
  clinicalMeta,
  codeSystemUrl,
  identifierSystem,
  verificationMeta,
  type AllergenTemplate,
} from "./allergy-intolerance-options";

const ENDPOINT = "/AllergyIntolerance";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const MONO = "font-mono text-xs md:text-xs";

/** Contoh payload — bentuk alergi SIMGOS yang diterima. Ganti referensinya sebelum kirim. */
const EXAMPLE_AI = JSON.stringify(
  {
    resourceType: "AllergyIntolerance",
    identifier: [{ system: identifierSystem(), use: "official", value: "123456" }],
    clinicalStatus: { coding: [{ system: CLINICAL_SYSTEM, code: "active", display: "Active" }] },
    verificationStatus: { coding: [{ system: VERIFICATION_SYSTEM, code: "confirmed", display: "Confirmed" }] },
    category: ["food"],
    code: { coding: [{ system: SNOMED_SYSTEM, code: "44027008", display: "Seafood" }], text: "Gatal setelah makan udang" },
    patient: { reference: "Patient/PXXXXXXXXXX", display: "Nama pasien" },
    encounter: { reference: "Encounter/00000000-0000-0000-0000-000000000000" },
    recordedDate: "2026-12-09T10:20:00+08:00",
    recorder: { reference: "Practitioner/10000000000", display: "Nama tenaga kesehatan" },
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902): alergi tidak lagi aktif. */
const EXAMPLE_PATCH = JSON.stringify(
  [
    {
      op: "replace",
      path: "/clinicalStatus",
      value: { coding: [{ system: CLINICAL_SYSTEM, code: "inactive", display: "Inactive" }] },
    },
  ],
  null,
  2,
);

const choicesOf = <V extends string>(opts: readonly { value: V; label: string; icon?: ChoiceOption["icon"] }[]) =>
  opts.map((o) => ({ value: o.value, label: o.label, ...(o.icon ? { icon: o.icon } : {}) })) as ChoiceOption<V>[];

const CATEGORY_CHOICES = choicesOf<AiCategory>(CATEGORY_OPTIONS);
const CLINICAL_CHOICES = choicesOf<AiClinical>(CLINICAL_OPTIONS);
const VERIFICATION_CHOICES = choicesOf<AiVerification>(VERIFICATION_OPTIONS);
const SYSTEM_CHOICES = choicesOf<AiCodeSystem>(CODE_SYSTEM_OPTIONS);

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

const ALL = { value: "", label: "Semua" } as const;
const GET_CLINICAL_CHOICES = [ALL, ...CLINICAL_CHOICES] as ChoiceOption<"" | AiClinical>[];
const GET_CATEGORY_CHOICES = [ALL, ...CATEGORY_CHOICES] as ChoiceOption<"" | AiCategory>[];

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
  } = useForm<AllergyIntoleranceGetValues>({
    resolver: yupResolver(allergyIntoleranceGetSchema) as unknown as Resolver<AllergyIntoleranceGetValues>,
    defaultValues: { allergyIntoleranceId: "", patientId: "", clinicalStatus: "", category: "" },
  });

  const onValid = (data: AllergyIntoleranceGetValues) => {
    if (data.allergyIntoleranceId) {
      onSubmit({ resourceId: data.allergyIntoleranceId });
      return;
    }
    // Satu Sehat butuh pasien untuk pencarian — status & kategori hanya penyaring.
    if (!data.patientId) {
      setError("allergyIntoleranceId", { message: "Isi ID, atau cari dengan pasien" });
      setFocus("allergyIntoleranceId");
      return;
    }
    onSubmit({
      queryParams: {
        patient: data.patientId,
        "clinical-status": data.clinicalStatus || undefined,
        category: data.category || undefined,
      },
    });
  };

  return (
    <search aria-label="Cari AllergyIntolerance" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu alergi, atau cari semua alergi milik pasien — bisa disaring status klinis & kategori."
        >
          <FormField
            label="ID AllergyIntolerance"
            hint="Opsional — bila diisi, parameter lain diabaikan"
            error={errors.allergyIntoleranceId?.message}
          >
            {(a) => (
              <Input {...a} {...ID_INPUT} {...register("allergyIntoleranceId")} placeholder="UUID AllergyIntolerance" className={MONO} />
            )}
          </FormField>
          <FormField label="Pasien" hint="patient" error={errors.patientId?.message}>
            {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
          </FormField>
          <Controller
            control={control}
            name="clinicalStatus"
            render={({ field }) => (
              <FormField label="Status klinis" hint="clinical-status">
                {(a) => (
                  <ChoiceField {...a} ref={field.ref} variant="pills" options={GET_CLINICAL_CHOICES} value={field.value} onChange={field.onChange} />
                )}
              </FormField>
            )}
          />
          <Controller
            control={control}
            name="category"
            render={({ field }) => (
              <FormField label="Kategori" hint="category">
                {(a) => (
                  <ChoiceField {...a} ref={field.ref} variant="pills" options={GET_CATEGORY_CHOICES} value={field.value} onChange={field.onChange} />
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
// POST / PUT / PATCH
// ─────────────────────────────────────────────

const CUSTOM = "__custom";

const templateFor = (code: string | undefined, system: AiCodeSystem | undefined) =>
  [NO_KNOWN_ALLERGY, ...ALLERGEN_TEMPLATES].find((t) => t.code === (code ?? "").trim() && t.system === system);

const baseDefaults = (): AllergyIntoleranceFormValues => ({
  allergyIntoleranceId: "",
  identifierValue: "",
  category: "food",
  codeSystem: "snomed",
  code: "44027008",
  codeDisplay: "Seafood",
  codeText: "",
  clinicalStatus: "active",
  verificationStatus: "confirmed",
  patientId: "",
  patientDisplay: "",
  encounterId: "",
  recordedAt: nowWallClock(),
  recorderId: "",
});

type Values = Partial<AllergyIntoleranceFormValues>;

/** Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai ringkasan langsung). */
function buildPayload(data: Values, method: HttpMethod): AllergyIntolerancePayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.allergyIntoleranceId);
  const clinical = clinicalMeta(data.clinicalStatus);
  const verification = verificationMeta(data.verificationStatus);
  const category = categoryMeta(data.category);
  const patient = t(data.patientId);
  const encounter = t(data.encounterId);
  const recorder = t(data.recorderId);
  const text = t(data.codeText);

  return {
    resourceType: "AllergyIntolerance",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    // Satu Sehat menolak identifier berbentuk objek ("expected array").
    identifier: [{ system: identifierSystem(), use: "official", value: t(data.identifierValue) }],
    // ait-2: status klinis DILARANG bila verifikasi salah input.
    ...(clinical && data.verificationStatus !== "entered-in-error"
      ? { clinicalStatus: { coding: [{ system: CLINICAL_SYSTEM, code: clinical.value, display: clinical.display }] } }
      : {}),
    verificationStatus: {
      coding: verification ? [{ system: VERIFICATION_SYSTEM, code: verification.value, display: verification.display }] : [],
    },
    ...(category ? { category: [category.value] } : {}),
    code: {
      coding: [{ system: codeSystemUrl(data.codeSystem), code: t(data.code), display: t(data.codeDisplay) }],
      ...(text ? { text } : {}),
    },
    patient: {
      reference: patient ? `Patient/${patient}` : "",
      ...(t(data.patientDisplay) ? { display: t(data.patientDisplay) } : {}),
    },
    encounter: { reference: encounter ? `Encounter/${encounter}` : "" },
    recordedDate: wallClockToIso(data.recordedAt) ?? "",
    recorder: { reference: recorder ? `Practitioner/${recorder}` : "" },
  };
}

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: AllergyIntolerancePayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_AI);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const [customMode, setCustomMode] = useState(false);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);

  const rawDigest = useAllergyIntoleranceDigest(mode === "raw" && !isPatch ? rawJson : "");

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

  const form = useForm<AllergyIntoleranceFormValues>({
    resolver: yupResolver(allergyIntoleranceFormSchema) as unknown as Resolver<AllergyIntoleranceFormValues>,
    defaultValues: baseDefaults(),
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

  const watched = useWatch({ control }) as Values;
  const formDigest = useMemo(
    () => (mode === "form" ? digestAllergyIntolerance(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );

  const revalidate = (...names: FieldPath<AllergyIntoleranceFormValues>[]) => {
    if (submitCount > 0) void trigger(names);
  };

  // Templat: alergen kategori terpilih + "Tidak ada alergi" + isi sendiri.
  const category = watched.category;
  const active = templateFor(watched.code, watched.codeSystem);
  const templateChoices = useMemo<ChoiceOption[]>(
    () => [
      ...ALLERGEN_TEMPLATES.filter((tp) => tp.category === category).map((tp) => ({ value: tp.key, label: tp.label })),
      { value: NO_KNOWN_ALLERGY.key, label: NO_KNOWN_ALLERGY.label },
      { value: CUSTOM, label: "Isi sendiri" },
    ],
    [category],
  );
  const templateValue = active && !customMode ? active.key : customMode || (watched.code ?? "").trim() ? CUSTOM : "";

  const applyTemplate = (key: string) => {
    const opts = { shouldDirty: true } as const;
    if (key === CUSTOM) {
      setCustomMode(true);
      setValue("code", "", opts);
      setValue("codeDisplay", "", opts);
      revalidate("code", "codeDisplay");
      window.setTimeout(() => setFocus("code"), 0);
      return;
    }
    const tp: AllergenTemplate | undefined = [NO_KNOWN_ALLERGY, ...ALLERGEN_TEMPLATES].find((x) => x.key === key);
    if (!tp) return;
    setCustomMode(false);
    setValue("category", tp.category, opts);
    setValue("codeSystem", tp.system, opts);
    setValue("code", tp.code, opts);
    setValue("codeDisplay", tp.display, opts);
    revalidate("category", "codeSystem", "code", "codeDisplay");
  };

  // Ganti kategori → sistem kode ikut (Obat = KFA); alergen templat kategori lain dikosongkan.
  const applyCategory = (next: AiCategory) => {
    const opts = { shouldDirty: true } as const;
    const current = templateFor(getValues("code"), getValues("codeSystem"));
    setValue("category", next, opts);
    const meta = categoryMeta(next);
    if (meta && getValues("codeSystem") !== meta.system) setValue("codeSystem", meta.system, opts);
    if (current && current !== NO_KNOWN_ALLERGY && current.category !== next) {
      setValue("code", "", opts);
      setValue("codeDisplay", "", opts);
    }
    revalidate("category", "codeSystem", "code", "codeDisplay");
  };

  const onValidForm = (data: AllergyIntoleranceFormValues) => {
    if (method === "PUT" && !data.allergyIntoleranceId) {
      setError("allergyIntoleranceId", { message: "ID AllergyIntolerance wajib untuk PUT" });
      setFocus("allergyIntoleranceId");
      return;
    }
    onSubmit({
      payload: buildPayload(data, method),
      resourceId: method === "PUT" ? data.allergyIntoleranceId : undefined,
    });
  };

  // PUT tanpa ID ikut dilaporkan meski isian lain juga galat → fokus ke ID (kolom teratas).
  const onInvalidForm = () => {
    if (method === "PUT" && !getValues("allergyIntoleranceId").trim()) {
      setError("allergyIntoleranceId", { message: "ID AllergyIntolerance wajib untuk PUT" });
      // Kolom ID didaftarkan belakangan (muncul saat pindah ke PUT) → RHF memfokuskan
      // galat lain lebih dulu; pindahkan fokus setelahnya.
      window.setTimeout(() => setFocus("allergyIntoleranceId"), 0);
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
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "AllergyIntolerance") {
      error = 'Payload harus berupa objek dengan "resourceType": "AllergyIntolerance". Untuk JSON Patch, pilih metode PATCH.';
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
      setRawIdError(`ID AllergyIntolerance wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as AllergyIntolerancePayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;
  const enteredInError = watched.verificationStatus === "entered-in-error";

  const idField = (
    <FormField
      label="ID AllergyIntolerance"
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
          placeholder="UUID AllergyIntolerance"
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
          operasi yang hanya mengubah bagian tertentu. Contoh di bawah menandai alergi tidak lagi aktif —{" "}
          <code className="font-mono text-[11px]">replace /clinicalStatus</code> menjadi{" "}
          <code className="font-mono text-[11px]">inactive</code>.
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
          placeholder='[{ "op": "replace", "path": "/clinicalStatus", "value": { … } }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /clinicalStatus, /verificationStatus, atau /code/text."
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
              <FormField label="ID AllergyIntolerance" required hint={UUID_HINT} error={errors.allergyIntoleranceId?.message}>
                {(a) => (
                  <Input {...a} {...ID_INPUT} {...register("allergyIntoleranceId")} placeholder="UUID AllergyIntolerance" className={MONO} />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Alergen"
            description="Kategori wajib (tanpa kategori ditolak, Rule 10075). Obat memakai kode KFA, selain itu SNOMED CT — seperti SIMGOS."
          >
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
            <FormField label="Templat" hint="Alergen yang pernah diterima Satu Sehat — mengisi kode & nama">
              {(a) => <ChoiceField {...a} variant="pills" options={templateChoices} value={templateValue} onChange={applyTemplate} />}
            </FormField>
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
              <Controller
                control={control}
                name="codeSystem"
                render={({ field }) => (
                  <FormField label="Sistem kode" required error={errors.codeSystem?.message}>
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        options={SYSTEM_CHOICES}
                        value={field.value}
                        onChange={(v) => {
                          field.onChange(v);
                          revalidate("code");
                        }}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
              <FormField
                label="Kode alergen"
                required
                hint={watched.codeSystem === "kfa" ? "KFA bahan aktif, mis. 91000237" : "SNOMED CT, mis. 44027008"}
                error={errors.code?.message}
              >
                {(a) => <Input {...a} {...ID_INPUT} inputMode="numeric" {...register("code")} placeholder="Kode" className={MONO} />}
              </FormField>
            </div>
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Nama alergen" required hint="display" error={errors.codeDisplay?.message}>
                {(a) => <Input {...a} {...register("codeDisplay")} autoComplete="off" placeholder="mis. Seafood" />}
              </FormField>
              <FormField label="Keterangan" hint="Opsional — code.text, mis. reaksi yang muncul" error={errors.codeText?.message}>
                {(a) => <Textarea {...a} {...register("codeText")} rows={1} placeholder="mis. Gatal setelah makan udang" className="min-h-9" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Status" description="SIMGOS selalu mengirim Aktif + Terkonfirmasi.">
            <Controller
              control={control}
              name="verificationStatus"
              render={({ field }) => (
                <FormField
                  label="Verifikasi"
                  required
                  hint={verificationMeta(field.value)?.hint}
                  error={errors.verificationStatus?.message}
                >
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={VERIFICATION_CHOICES}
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
              name="clinicalStatus"
              render={({ field }) => (
                <FormField
                  label="Status klinis"
                  required={!enteredInError}
                  hint={enteredInError ? "Tidak dikirim saat verifikasi Salah input (ait-2)" : clinicalMeta(field.value)?.hint}
                  error={errors.clinicalStatus?.message}
                >
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={CLINICAL_CHOICES}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      disabled={enteredInError}
                    />
                  )}
                </FormField>
              )}
            />
          </FormSection>

          <FormSection
            title="Pasien & kunjungan"
            description="Encounter wajib (Rule 10374) — alergi dicatat pada satu kunjungan yang sudah terkirim."
          >
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Pasien" required hint="patient" error={errors.patientId?.message}>
                {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
              </FormField>
              <FormField label="Nama pasien" hint="Opsional" error={errors.patientDisplay?.message}>
                {(a) => <Input {...a} {...register("patientDisplay")} autoComplete="off" placeholder="Nama lengkap" />}
              </FormField>
              <FormField label="Encounter" required hint="encounter" error={errors.encounterId?.message}>
                {(a) => <RefInput {...a} prefix="Encounter/" {...register("encounterId")} placeholder="UUID Encounter" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Pencatatan" description="Waktu dicatat dalam WITA. SIMGOS memakai nomor riwayat alergi sebagai identifier.">
            <div className="grid gap-3 @md/form:grid-cols-2">
              <Controller
                control={control}
                name="recordedAt"
                render={({ field }) => (
                  <FormField label="Waktu dicatat" required hint="recordedDate" error={errors.recordedAt?.message}>
                    {(a) => <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />}
                  </FormField>
                )}
              />
              <FormField label="Pencatat" required hint="recorder" error={errors.recorderId?.message}>
                {(a) => <RefInput {...a} prefix="Practitioner/" {...register("recorderId")} placeholder="ID IHS tenaga kesehatan" />}
              </FormField>
              <FormField
                label="Nomor identifier"
                required
                hint={identifierSystem().replace("http://", "")}
                error={errors.identifierValue?.message}
              >
                {(a) => <RefInput {...a} prefix="allergy/…/" {...register("identifierValue")} placeholder="mis. 123456" />}
              </FormField>
            </div>
          </FormSection>

          <AllergyIntoleranceDigest digest={formDigest} />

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
          <AllergyIntoleranceDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "AllergyIntolerance", … }'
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

export default function AllergyIntoleranceForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: ResourceFormProps<AllergyIntolerancePayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: AllergyIntolerancePayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
