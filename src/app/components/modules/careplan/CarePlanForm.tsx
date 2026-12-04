"use client";

import { useEffect, useRef, useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import type { CarePlanFormValues, CarePlanGetValues } from "@/app/lib/schemas/careplan.schemas";
import { carePlanFormSchema, carePlanGetSchema } from "@/app/lib/schemas/careplan.schemas";
import type { CarePlanPayload } from "@/app/lib/types/fhir";
import type { HttpMethod } from "@/app/lib/types/api";
import { safeJsonParse, safeJsonStringify } from "@/app/lib/utils/security";
import { FormField } from "@/app/components/modules/form/FormField";
import { FormSection } from "@/app/components/modules/form/FormSection";
import { PayloadModeToggle, type PayloadMode } from "@/app/components/modules/form/PayloadModeToggle";
import { RawJsonEditor } from "@/app/components/modules/form/RawJsonEditor";
import { RefInput } from "@/app/components/modules/form/RefInput";
import { SubmitBar } from "@/app/components/modules/form/SubmitBar";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** Payload yang di-autofill dari panel SIMGOS (Raw JSON). */
type AutofillRaw = { json: string; nonce: number } | null;

interface CarePlanFormProps {
  method: HttpMethod;
  onSubmit: (params: {
    payload?: CarePlanPayload;
    resourceId?: string;
    queryParams?: Record<string, string | undefined>;
  }) => void;
  loading: boolean;
  /** Bila di-set (nonce berubah), form beralih ke JSON mentah & terisi payload. */
  autofillRaw?: AutofillRaw;
}

const ENDPOINT = "/CarePlan";

const STATUS_OPTIONS = [
  { value: "active", label: "Active — sedang berjalan" },
  { value: "draft", label: "Draft — rancangan" },
  { value: "on-hold", label: "On hold — ditunda" },
  { value: "completed", label: "Completed — selesai" },
  { value: "revoked", label: "Revoked — dibatalkan" },
] as const;

const INTENT_OPTIONS = [
  { value: "plan", label: "Plan" },
  { value: "proposal", label: "Proposal" },
  { value: "order", label: "Order" },
  { value: "option", label: "Option" },
] as const;

// Atribut untuk input ID/kode: jangan dikoreksi/dikapitalisasi otomatis.
const ID_INPUT = {
  autoComplete: "off",
  autoCorrect: "off",
  autoCapitalize: "off",
  spellCheck: false,
} as const;

const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────
function GetForm({
  onSubmit,
  loading,
}: {
  onSubmit: (params: { queryParams: Record<string, string | undefined>; resourceId?: string }) => void;
  loading: boolean;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CarePlanGetValues>({
    resolver: yupResolver(carePlanGetSchema) as unknown as Resolver<CarePlanGetValues>,
  });

  const onValid = (data: CarePlanGetValues) => {
    onSubmit({
      resourceId: data.carePlanId || undefined,
      queryParams: {
        status: data.status || undefined,
        subject: data.patientId ? `Patient/${data.patientId}` : undefined,
      },
    });
  };

  return (
    <form onSubmit={handleSubmit(onValid)} noValidate className="space-y-5">
      <FormSection title="Parameter pencarian" description="Isi ID untuk mengambil satu CarePlan, atau saring dengan status & pasien.">
        <FormField label="ID CarePlan" hint="Opsional — kosongkan untuk mencari" error={errors.carePlanId?.message}>
          {(a) => <Input {...a} {...ID_INPUT} {...register("carePlanId")} placeholder="UUID CarePlan" className="font-mono text-xs md:text-xs" />}
        </FormField>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Status" error={errors.status?.message}>
            {(a) => (
              <NativeSelect {...a} {...register("status")} className="w-full">
                <NativeSelectOption value="">Semua status</NativeSelectOption>
                {STATUS_OPTIONS.map((o) => (
                  <NativeSelectOption key={o.value} value={o.value}>
                    {o.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
          </FormField>
          <FormField label="Pasien" error={errors.patientId?.message}>
            {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="UUID" />}
          </FormField>
        </div>
      </FormSection>
      <SubmitBar method="GET" endpoint={ENDPOINT} loading={loading} />
    </form>
  );
}

// ─────────────────────────────────────────────
// POST / PUT / PATCH
// ─────────────────────────────────────────────
function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: CarePlanPayload; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState("");
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);
  const needsId = method === "PUT" || method === "PATCH";

  // Autofill dari panel SIMGOS → pindah ke JSON mentah & isi payload.
  useEffect(() => {
    if (!autofillRaw?.json) return;
    setMode("raw");
    setRawJson(autofillRaw.json);
    setRawError(null);
    setRawIdError(null);
    const parsed = safeJsonParse(autofillRaw.json) as { id?: unknown } | null;
    setRawId(parsed && typeof parsed.id === "string" ? parsed.id : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat nonce berganti
  }, [autofillRaw?.nonce]);

  const {
    register,
    control,
    handleSubmit,
    getValues,
    setError,
    setFocus,
    formState: { errors, submitCount },
  } = useForm<CarePlanFormValues>({
    resolver: yupResolver(carePlanFormSchema) as unknown as Resolver<CarePlanFormValues>,
    defaultValues: {
      title: "Perencanaan Pemulangan Pasien",
      status: "active",
      intent: "plan",
      description: "Pasien akan melakukan perawatan berkelanjutan. Rutin Cuci Darah setiap 1 bulan.",
      categoryCode: "736372004",
      categoryDisplay: "Discharge care plan",
      patientId: "",
      patientName: "",
      encounterId: "",
      practitionerId: "",
      created: new Date().toISOString().slice(0, 16),
      carePlanId: "",
    },
  });

  const buildPayload = (data: CarePlanFormValues): CarePlanPayload => ({
    resourceType: "CarePlan",
    title: data.title,
    status: data.status as CarePlanPayload["status"],
    intent: data.intent as CarePlanPayload["intent"],
    description: data.description,
    category: [
      {
        coding: [
          {
            system: "http://snomed.info/sct",
            code: data.categoryCode,
            display: data.categoryDisplay,
          },
        ],
      },
    ],
    subject: { reference: `Patient/${data.patientId}`, display: data.patientName },
    encounter: { reference: `Encounter/${data.encounterId}` },
    created: new Date(data.created).toISOString(),
    author: { reference: `Practitioner/${data.practitionerId}` },
  });

  const onValidForm = (data: CarePlanFormValues) => {
    if (needsId && !data.carePlanId) {
      setError("carePlanId", { message: `ID CarePlan wajib untuk ${method}` });
      setFocus("carePlanId");
      return;
    }
    onSubmit({
      payload: buildPayload(data),
      resourceId: needsId ? data.carePlanId || undefined : undefined,
    });
  };

  const handleRawSubmit = () => {
    const parsed = safeJsonParse(rawJson);
    if (parsed === null || typeof parsed !== "object") {
      setRawError("JSON tidak valid. Periksa tanda kutip, koma, dan kurung.");
      rawRef.current?.focus();
      return;
    }
    setRawError(null);
    // PUT/PATCH butuh ID di URL: dari isian, atau dari `id` di payload.
    const fromBody = !Array.isArray(parsed) && typeof (parsed as { id?: unknown }).id === "string"
      ? ((parsed as { id: string }).id)
      : "";
    const id = rawId.trim() || fromBody;
    if (needsId && !id) {
      setRawIdError(`ID CarePlan wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as CarePlanPayload, resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues())));
    setRawError(null);
  };

  const errorCount = Object.keys(errors).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PayloadModeToggle value={mode} onChange={setMode} />
        {mode === "raw" && method === "PATCH" && (
          <p className="text-xs text-muted-foreground">PATCH Satu Sehat memakai JSON Patch (array operasi).</p>
        )}
      </div>

      {mode === "form" ? (
        <form onSubmit={handleSubmit(onValidForm)} noValidate className="space-y-5">
          {needsId && (
            <FormSection title="Identifikasi">
              <FormField label="ID CarePlan" required hint={UUID_HINT} error={errors.carePlanId?.message}>
                {(a) => (
                  <Input {...a} {...ID_INPUT} {...register("carePlanId")} placeholder="UUID CarePlan" className="font-mono text-xs md:text-xs" />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection title="Informasi dasar">
            <FormField label="Judul" required error={errors.title?.message}>
              {(a) => <Input {...a} {...register("title")} placeholder="Mis. Perencanaan Pemulangan Pasien" />}
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Status" required error={errors.status?.message}>
                {(a) => (
                  <NativeSelect {...a} {...register("status")} className="w-full">
                    {STATUS_OPTIONS.map((o) => (
                      <NativeSelectOption key={o.value} value={o.value}>
                        {o.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                )}
              </FormField>
              <FormField label="Tanggal dibuat" required error={errors.created?.message}>
                {(a) => <Input {...a} type="datetime-local" {...register("created")} className="tabular-nums" />}
              </FormField>
            </div>
            <Controller
              control={control}
              name="intent"
              render={({ field }) => (
                <fieldset className="space-y-2" aria-describedby={errors.intent ? "intent-error" : undefined}>
                  <legend className="text-xs font-medium">
                    Intent <span aria-hidden className="text-destructive">*</span>
                    <span className="sr-only">(wajib)</span>
                  </legend>
                  <RadioGroup
                    ref={field.ref}
                    value={field.value}
                    onValueChange={field.onChange}
                    className="flex flex-wrap gap-x-4 gap-y-2"
                    aria-invalid={errors.intent ? true : undefined}
                  >
                    {INTENT_OPTIONS.map((o) => (
                      <div key={o.value} className="flex items-center gap-2">
                        <RadioGroupItem value={o.value} id={`intent-${o.value}`} />
                        <Label htmlFor={`intent-${o.value}`} className="text-sm font-normal">
                          {o.label}
                        </Label>
                      </div>
                    ))}
                  </RadioGroup>
                  {errors.intent && (
                    <p id="intent-error" role="alert" className="text-xs text-destructive">
                      {errors.intent.message}
                    </p>
                  )}
                </fieldset>
              )}
            />
            <FormField label="Deskripsi" hint="Maks. 2.000 karakter" error={errors.description?.message}>
              {(a) => (
                <Textarea {...a} {...register("description")} rows={3} maxLength={2000} placeholder="Uraikan rencana perawatan…" className="min-h-20 resize-y" />
              )}
            </FormField>
          </FormSection>

          <FormSection title="Kategori (SNOMED CT)">
            <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
              <FormField label="Kode" required hint="6–18 digit" error={errors.categoryCode?.message}>
                {(a) => (
                  <Input {...a} {...ID_INPUT} {...register("categoryCode")} inputMode="numeric" placeholder="736372004" className="font-mono text-xs md:text-xs" />
                )}
              </FormField>
              <FormField label="Tampilan" required error={errors.categoryDisplay?.message}>
                {(a) => <Input {...a} {...register("categoryDisplay")} placeholder="Discharge care plan" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Referensi">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Pasien" required error={errors.patientId?.message}>
                {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
              </FormField>
              <FormField label="Nama pasien" required error={errors.patientName?.message}>
                {(a) => <Input {...a} {...register("patientName")} autoComplete="off" placeholder="Nama lengkap" />}
              </FormField>
            </div>
            <FormField label="Kunjungan" required error={errors.encounterId?.message}>
              {(a) => <RefInput {...a} prefix="Encounter/" {...register("encounterId")} placeholder="UUID Encounter" />}
            </FormField>
            <FormField label="Penyusun (author)" required error={errors.practitionerId?.message}>
              {(a) => <RefInput {...a} prefix="Practitioner/" {...register("practitionerId")} placeholder="ID IHS tenaga kesehatan" />}
            </FormField>
          </FormSection>

          <SubmitBar method={method} endpoint={needsId ? `${ENDPOINT}/{id}` : ENDPOINT} loading={loading}>
            {submitCount > 0 && errorCount > 0 ? (
              <span className="text-destructive">{errorCount} isian perlu diperbaiki</span>
            ) : (
              <>Kolom bertanda <span className="text-destructive">*</span> wajib diisi</>
            )}
          </SubmitBar>
        </form>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            handleRawSubmit();
          }}
        >
          {needsId && (
            <FormField
              label="ID CarePlan"
              required
              hint="Diambil dari “id” di payload bila dikosongkan"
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
                  placeholder="UUID CarePlan"
                  className="font-mono text-xs md:text-xs"
                />
              )}
            </FormField>
          )}
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            onSyncFromForm={syncRaw}
          />
          <SubmitBar method={method} endpoint={needsId ? `${ENDPOINT}/{id}` : ENDPOINT} loading={loading} />
        </form>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// Komponen utama
// ─────────────────────────────────────────────
export default function CarePlanForm({ method, onSubmit, loading, autofillRaw }: CarePlanFormProps) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      onSubmit={(params) => onSubmit(params)}
      autofillRaw={autofillRaw}
    />
  );
}
