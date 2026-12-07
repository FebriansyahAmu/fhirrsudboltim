"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { GaugeIcon, HashIcon, PencilLineIcon, TypeIcon } from "lucide-react";
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  observationFormSchema,
  observationGetSchema,
  type ObservationFormValues,
  type ObservationGetValues,
} from "@/app/lib/schemas/observation.schema";
import type { ObservationPayload } from "@/app/lib/types/fhir";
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
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ObservationDigest, digestObservation, useObservationDigest } from "./ObservationDigest";
import {
  CATEGORIES,
  CATEGORY_SYSTEM,
  CODE_SYSTEMS,
  CUSTOM_PRESET,
  STATUS_HINT,
  STATUS_OPTIONS,
  UCUM_SYSTEM,
  VITAL_PRESETS,
  categoryOf,
  fmtNumber,
  parseDecimal,
  presetOf,
} from "./observation-options";

const ENDPOINT = "/Observation";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";

/**
 * Contoh payload — pola "Observation - TTV" koleksi Postman resmi Satu Sehat,
 * ditambah `issued` (wajib, Rule 10296). Ganti referensinya sebelum kirim.
 */
const EXAMPLE_OBSERVATION = JSON.stringify(
  {
    resourceType: "Observation",
    status: "final",
    category: [{ coding: [{ system: CATEGORY_SYSTEM, code: "vital-signs", display: "Vital Signs" }] }],
    code: { coding: [{ system: CODE_SYSTEMS.loinc.uri, code: "8867-4", display: "Heart rate" }] },
    subject: { reference: "Patient/PXXXXXXXXXX" },
    performer: [{ reference: "Practitioner/NXXXXXXXXX" }],
    encounter: { reference: "Encounter/ENCOUNTER_UUID", display: "Pemeriksaan fisik nadi pasien" },
    effectiveDateTime: "2026-12-07T10:20:00+08:00",
    issued: "2026-12-07T10:20:00+08:00",
    valueQuantity: { value: 80, unit: "beats/minute", system: UCUM_SYSTEM, code: "/min" },
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902), BUKAN resource Observation. */
const EXAMPLE_PATCH = JSON.stringify([{ op: "replace", path: "/valueQuantity/value", value: 82 }], null, 2);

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
  } = useForm<ObservationGetValues>({
    resolver: yupResolver(observationGetSchema) as unknown as Resolver<ObservationGetValues>,
    defaultValues: { observationId: "", patientId: "", encounterId: "", basedOnId: "" },
  });

  const onValid = (data: ObservationGetValues) => {
    if (!data.observationId && !data.patientId && !data.encounterId && !data.basedOnId) {
      setError("observationId", { message: "Isi ID Observation, atau cari dengan pasien / kunjungan / ServiceRequest" });
      setFocus("observationId");
      return;
    }
    // ID diisi → ambil satu observasi; parameter lain tidak berlaku.
    if (data.observationId) {
      onSubmit({ resourceId: data.observationId });
      return;
    }
    onSubmit({
      queryParams: {
        subject: data.patientId ? `Patient/${data.patientId}` : undefined,
        encounter: data.encounterId ? `Encounter/${data.encounterId}` : undefined,
        "based-on": data.basedOnId ? `ServiceRequest/${data.basedOnId}` : undefined,
      },
    });
  };

  return (
    <search aria-label="Cari Observation" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu observasi, atau cari berdasarkan pasien, kunjungan, atau permintaan lab."
        >
          <FormField
            label="ID Observation"
            hint="Opsional — bila diisi, parameter lain diabaikan"
            error={errors.observationId?.message}
          >
            {(a) => (
              <Input
                {...a}
                {...ID_INPUT}
                {...register("observationId")}
                placeholder="UUID Observation"
                className="font-mono text-xs md:text-xs"
              />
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
          <FormField
            label="Permintaan pemeriksaan"
            hint="based-on — hasil lab dari ServiceRequest ini"
            error={errors.basedOnId?.message}
          >
            {(a) => (
              <RefInput {...a} prefix="ServiceRequest/" {...register("basedOnId")} placeholder="UUID ServiceRequest" />
            )}
          </FormField>
        </FormSection>
        <SubmitBar method="GET" endpoint={ENDPOINT} loading={loading} />
      </form>
    </search>
  );
}

// ─────────────────────────────────────────────
// POST / PUT / PATCH
// ─────────────────────────────────────────────

const PRESET_OPTIONS: readonly ChoiceOption[] = [
  ...VITAL_PRESETS.map((p) => ({ value: p.key, label: p.label })),
  { value: CUSTOM_PRESET, label: "Isi sendiri", icon: PencilLineIcon },
];

const CATEGORY_OPTIONS: readonly ChoiceOption<ObservationFormValues["categoryCode"]>[] = CATEGORIES.map((c) => ({
  value: c.value,
  label: c.label,
  icon: c.icon,
}));

const SYSTEM_OPTIONS: readonly ChoiceOption<ObservationFormValues["codeSystem"]>[] = [
  { value: "loinc", label: CODE_SYSTEMS.loinc.label },
  { value: "snomed", label: CODE_SYSTEMS.snomed.label },
];

const VALUE_TYPE_OPTIONS: readonly ChoiceOption<ObservationFormValues["valueType"]>[] = [
  { value: "quantity", label: "Angka", icon: HashIcon },
  { value: "string", label: "Teks", icon: TypeIcon },
];

type Values = Partial<ObservationFormValues>;

/**
 * Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai juga
 * untuk ringkasan langsung) — validasi tetap di skema sebelum kirim.
 */
function buildPayload(data: Values, method: HttpMethod): ObservationPayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.observationId);
  const cat = categoryOf(data.categoryCode ?? "");
  const code = t(data.codeValue);
  const patient = t(data.subjectPatientId);
  const patientName = t(data.subjectDisplay);
  const encounter = t(data.encounterId);
  const performer = t(data.performerId);
  const effective = wallClockToIso(data.effectiveDateTime);
  const issued = data.issuedSame === false ? wallClockToIso(data.issued) : effective;
  const number = parseDecimal(data.valueNumber);
  const unit = t(data.valueUnit);
  const ucum = t(data.valueUcumCode);
  const text = t(data.valueString);

  return {
    resourceType: "Observation",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    status: data.status ?? "final",
    ...(cat ? { category: [{ coding: [{ system: CATEGORY_SYSTEM, code: cat.value, display: cat.display }] }] } : {}),
    code: {
      coding: [
        {
          system: CODE_SYSTEMS[data.codeSystem ?? "loinc"].uri,
          code,
          display: t(data.codeDisplay),
        },
      ],
    },
    subject: { reference: patient ? `Patient/${patient}` : "", ...(patientName ? { display: patientName } : {}) },
    ...(performer ? { performer: [{ reference: `Practitioner/${performer}` }] } : {}),
    ...(encounter ? { encounter: { reference: `Encounter/${encounter}` } } : {}),
    ...(effective ? { effectiveDateTime: effective } : {}),
    // Satu Sehat mewajibkan issued (Rule 10296).
    ...(issued ? { issued } : {}),
    ...(data.valueType === "string"
      ? text
        ? { valueString: text }
        : {}
      : number !== null
        ? {
            valueQuantity: {
              value: number,
              ...(unit ? { unit } : {}),
              system: UCUM_SYSTEM,
              ...(ucum ? { code: ucum } : {}),
            },
          }
        : {}),
  };
}

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: ObservationPayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;
  const issuedSwitchId = useId();

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_OBSERVATION);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  // "Isi sendiri" dipilih tanpa kode → tetap tampak terpilih.
  const [customMode, setCustomMode] = useState(false);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);

  const rawDigest = useObservationDigest(mode === "raw" && !isPatch ? rawJson : "");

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
  } = useForm<ObservationFormValues>({
    resolver: yupResolver(observationFormSchema) as unknown as Resolver<ObservationFormValues>,
    defaultValues: {
      observationId: "",
      status: "final",
      categoryCode: "vital-signs",
      codeSystem: "loinc",
      codeValue: "8867-4",
      codeDisplay: "Heart rate",
      valueType: "quantity",
      valueNumber: "",
      valueUnit: "beats/minute",
      valueUcumCode: "/min",
      valueString: "",
      effectiveDateTime: nowWallClock(),
      issuedSame: true,
      issued: "",
      subjectPatientId: "",
      subjectDisplay: "",
      encounterId: "",
      performerId: "",
    },
  });

  const watched = useWatch({ control }) as Values;
  const { codeSystem, codeValue, valueType, valueNumber, valueUnit, valueUcumCode, issuedSame, status } = watched;
  const activePreset =
    codeSystem === "loinc" ? VITAL_PRESETS.find((p) => p.code === (codeValue ?? "").trim()) : undefined;
  const presetValue = activePreset?.key ?? (customMode || (codeValue ?? "").trim() ? CUSTOM_PRESET : "");
  const formDigest = useMemo(
    () => (mode === "form" ? digestObservation(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );

  const revalidate = (...names: (keyof ObservationFormValues)[]) => {
    if (submitCount > 0) void trigger(names);
  };

  const applyPreset = (key: string) => {
    const opts = { shouldDirty: true } as const;
    if (key === CUSTOM_PRESET) {
      setCustomMode(true);
      for (const f of ["codeValue", "codeDisplay", "valueUnit", "valueUcumCode"] as const) setValue(f, "", opts);
      revalidate("codeValue", "codeDisplay", "valueUnit", "valueUcumCode");
      return;
    }
    const p = presetOf(key);
    if (!p) return;
    setCustomMode(false);
    setValue("categoryCode", "vital-signs", opts);
    setValue("codeSystem", "loinc", opts);
    setValue("codeValue", p.code, opts);
    setValue("codeDisplay", p.display, opts);
    setValue("valueType", "quantity", opts);
    setValue("valueUnit", p.unit, opts);
    setValue("valueUcumCode", p.ucum, opts);
    revalidate("categoryCode", "codeValue", "codeDisplay", "valueNumber", "valueUnit", "valueUcumCode");
  };

  const onValidForm = (data: ObservationFormValues) => {
    if (method === "PUT" && !data.observationId) {
      setError("observationId", { message: "ID Observation wajib untuk PUT" });
      setFocus("observationId");
      return;
    }
    onSubmit({ payload: buildPayload(data, method), resourceId: method === "PUT" ? data.observationId : undefined });
  };

  const handleRawSubmit = () => {
    const text = isPatch ? patchJson : rawJson;
    const parsed = safeJsonParse(text);
    let error: string | null = null;
    if (parsed === null || typeof parsed !== "object") {
      error = "JSON tidak valid. Periksa tanda kutip, koma, dan kurung.";
    } else if (isPatch) {
      error = patchError(parsed);
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "Observation") {
      error = "Payload harus berupa objek dengan \"resourceType\": \"Observation\". Untuk JSON Patch, pilih metode PATCH.";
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
      setRawIdError(`ID Observation wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as ObservationPayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;
  const unitLabel = (valueUcumCode ?? "").trim() || (valueUnit ?? "").trim();
  const numeric = parseDecimal(valueNumber);
  const range = activePreset?.range;
  const outOfRange = range && numeric !== null && (numeric < range[0] || numeric > range[1]);

  const idField = (
    <FormField
      label="ID Observation"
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
          placeholder="UUID Observation"
          className="font-mono text-xs md:text-xs"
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
          operasi yang hanya mengubah bagian tertentu, mis.{" "}
          <code className="font-mono text-[11px]">replace /valueQuantity/value</code>.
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
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status, /issued, atau /valueQuantity/value."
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
              <FormField label="ID Observation" required hint={UUID_HINT} error={errors.observationId?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("observationId")}
                    placeholder="UUID Observation"
                    className="font-mono text-xs md:text-xs"
                  />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Jenis pemeriksaan"
            description="Pilih templat tanda vital untuk mengisi kode LOINC & satuan sekaligus, atau isi sendiri."
          >
            <FormField label="Templat cepat">
              {(a) => (
                <ChoiceField {...a} variant="pills" options={PRESET_OPTIONS} value={presetValue} onChange={applyPreset} />
              )}
            </FormField>
            <Controller
              control={control}
              name="categoryCode"
              render={({ field }) => (
                <FormField label="Kategori" required error={errors.categoryCode?.message}>
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={CATEGORY_OPTIONS}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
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
                        options={SYSTEM_OPTIONS}
                        value={field.value}
                        onChange={(v) => {
                          field.onChange(v);
                          revalidate("codeValue");
                        }}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
              <FormField
                label="Kode"
                required
                hint={codeSystem === "snomed" ? "6–18 digit" : "mis. 8867-4"}
                error={errors.codeValue?.message}
              >
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("codeValue")}
                    placeholder={codeSystem === "snomed" ? "Kode SNOMED CT" : "Kode LOINC"}
                    className="font-mono text-xs md:text-xs"
                  />
                )}
              </FormField>
            </div>
            <FormField label="Nama observasi" required hint="Display resmi kode, dalam bahasa Inggris" error={errors.codeDisplay?.message}>
              {(a) => <Input {...a} {...register("codeDisplay")} autoComplete="off" placeholder="mis. Heart rate" />}
            </FormField>
          </FormSection>

          <FormSection title="Hasil">
            <Controller
              control={control}
              name="valueType"
              render={({ field }) => (
                <FormField label="Jenis nilai" className="max-w-56">
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      options={VALUE_TYPE_OPTIONS}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            {/* Keduanya tetap dipasang (hanya disembunyikan) → urutan fokus galat = urutan tampilan. */}
            <div hidden={valueType !== "quantity"} className="grid gap-3 @md/form:grid-cols-3">
              <FormField
                label="Nilai"
                required
                hint={
                  range ? (
                    <span className={cn("inline-flex items-center gap-1", outOfRange && "text-warning")}>
                      <GaugeIcon aria-hidden className="size-3.5 shrink-0" />
                      {outOfRange ? "Di luar rentang umum dewasa" : "Rentang umum dewasa"} {fmtNumber(range[0])}–
                      {fmtNumber(range[1])}
                      {outOfRange ? " — periksa nilai & satuan" : ""}
                    </span>
                  ) : (
                    "Desimal boleh dengan koma"
                  )
                }
                error={errors.valueNumber?.message}
              >
                {(a) => (
                  <InputGroup>
                    <InputGroupInput
                      {...a}
                      {...register("valueNumber")}
                      inputMode="decimal"
                      autoComplete="off"
                      enterKeyHint="next"
                      placeholder="mis. 80"
                      className="tabular-nums"
                    />
                    {unitLabel && (
                      <InputGroupAddon align="inline-end">
                        <InputGroupText className="font-mono text-[11px]">{unitLabel}</InputGroupText>
                      </InputGroupAddon>
                    )}
                  </InputGroup>
                )}
              </FormField>
              <FormField label="Satuan" required hint="Teks satuan" error={errors.valueUnit?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("valueUnit")} placeholder="mis. beats/minute" />}
              </FormField>
              <FormField label="Kode UCUM" required hint="mis. /min, Cel, mm[Hg]" error={errors.valueUcumCode?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("valueUcumCode")}
                    placeholder="/min"
                    className="font-mono text-xs md:text-xs"
                  />
                )}
              </FormField>
            </div>
            <div hidden={valueType !== "string"}>
              <FormField label="Teks hasil" required hint="Untuk hasil yang bukan angka" error={errors.valueString?.message}>
                {(a) => (
                  <Textarea
                    {...a}
                    {...register("valueString")}
                    placeholder="mis. Tidak ada kelainan"
                    className="max-h-48 min-h-16"
                  />
                )}
              </FormField>
            </div>
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <FormField
                  label="Status"
                  required
                  hint={status ? STATUS_HINT[status] : undefined}
                  error={errors.status?.message}
                >
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={STATUS_OPTIONS}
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
            title="Waktu"
            description="Jam dalam WITA. Waktu hasil (issued) wajib menurut Satu Sehat — biasanya sama dengan waktu periksa."
          >
            <div className="grid gap-3 @md/form:grid-cols-2">
              <Controller
                control={control}
                name="effectiveDateTime"
                render={({ field }) => (
                  <FormField label="Waktu periksa" required hint="effectiveDateTime" error={errors.effectiveDateTime?.message}>
                    {(a) => (
                      <DateTimeField
                        {...a}
                        ref={field.ref}
                        value={field.value}
                        onChange={(v) => {
                          field.onChange(v);
                          revalidate("issued");
                        }}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
              <div hidden={issuedSame !== false}>
                <Controller
                  control={control}
                  name="issued"
                  render={({ field }) => (
                    <FormField label="Waktu hasil" required hint="issued — tidak sebelum waktu periksa" error={errors.issued?.message}>
                      {(a) => (
                        <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                      )}
                    </FormField>
                  )}
                />
              </div>
            </div>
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
                      // Mulai dari waktu periksa agar tidak memilih dari kosong.
                      if (!on && !getValues("issued")) setValue("issued", getValues("effectiveDateTime"));
                    }}
                  />
                  <Label htmlFor={issuedSwitchId} className="text-xs font-normal">
                    Waktu hasil sama dengan waktu periksa
                  </Label>
                </div>
              )}
            />
          </FormSection>

          <FormSection title="Referensi">
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Pasien" required error={errors.subjectPatientId?.message}>
                {(a) => <RefInput {...a} prefix="Patient/" {...register("subjectPatientId")} placeholder="ID IHS pasien" />}
              </FormField>
              <FormField label="Nama pasien" hint="Opsional" error={errors.subjectDisplay?.message}>
                {(a) => <Input {...a} {...register("subjectDisplay")} autoComplete="off" placeholder="Nama lengkap" />}
              </FormField>
            </div>
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField
                label="Kunjungan"
                required
                hint="Kunjungan yang sudah terkirim ke Satu Sehat"
                error={errors.encounterId?.message}
              >
                {(a) => <RefInput {...a} prefix="Encounter/" {...register("encounterId")} placeholder="UUID Encounter" />}
              </FormField>
              <FormField label="Pelaksana" hint="Opsional — nakes yang memeriksa" error={errors.performerId?.message}>
                {(a) => <RefInput {...a} prefix="Practitioner/" {...register("performerId")} placeholder="ID IHS nakes" />}
              </FormField>
            </div>
          </FormSection>

          <ObservationDigest digest={formDigest} />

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
          <ObservationDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "Observation", … }'
            onSyncFromForm={syncRaw}
          />
          <SubmitBar method={method} endpoint={endpoint} loading={loading}>
            {rawDigest.digest && rawDigest.digest.warnings.length > 0 && (
              <span className="text-warning">
                {rawDigest.digest.warnings.length} peringatan — lihat ringkasan di atas
              </span>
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

export default function ObservationForm({ method, onSubmit, loading, autofillRaw }: ResourceFormProps<ObservationPayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: ObservationPayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
