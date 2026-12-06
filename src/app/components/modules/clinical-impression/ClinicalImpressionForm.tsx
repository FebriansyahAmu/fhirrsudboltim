"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CircleCheckIcon, CircleXIcon, ListIcon, LoaderCircleIcon } from "lucide-react";
import { Controller, useForm, useWatch, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  clinicalImpressionFormSchema,
  clinicalImpressionGetSchema,
  type ClinicalImpressionFormValues,
  type ClinicalImpressionGetValues,
} from "@/app/lib/schemas/clinical-impression.schema";
import type { ClinicalImpressionPayload } from "@/app/lib/types/fhir";
import type { HttpMethod } from "@/app/lib/types/api";
import { nowWallClock, wallClockToIso } from "@/app/lib/datetime-wita";
import { safeJsonParse, safeJsonStringify } from "@/app/lib/utils/security";
import { ChoiceField, type ChoiceOption } from "@/app/components/modules/form/ChoiceField";
import { DateTimeField } from "@/app/components/modules/form/DateTimeField";
import { FormField } from "@/app/components/modules/form/FormField";
import { FormSection } from "@/app/components/modules/form/FormSection";
import { PayloadModeToggle, type PayloadMode } from "@/app/components/modules/form/PayloadModeToggle";
import { RawJsonEditor } from "@/app/components/modules/form/RawJsonEditor";
import { RefInput } from "@/app/components/modules/form/RefInput";
import { SubmitBar } from "@/app/components/modules/form/SubmitBar";
import type { AutofillRaw, ResourceFormProps } from "@/app/components/modules/form/types";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const ENDPOINT = "/ClinicalImpression";
const SUMMARY_MAX = 5000;

type Status = ClinicalImpressionFormValues["status"];

const STATUS_OPTIONS: readonly ChoiceOption<Status>[] = [
  { value: "completed", label: "Selesai", icon: CircleCheckIcon },
  { value: "in-progress", label: "Berlangsung", icon: LoaderCircleIcon },
  { value: "entered-in-error", label: "Salah input", icon: CircleXIcon },
];

const STATUS_HINT: Record<Status, string> = {
  completed: "completed — penilaian sudah final",
  "in-progress": "in-progress — penilaian masih berjalan",
  "entered-in-error": "entered-in-error — data tercatat keliru",
};

const GET_STATUS_OPTIONS: readonly ChoiceOption<"" | Status>[] = [
  { value: "", label: "Semua", icon: ListIcon },
  ...STATUS_OPTIONS,
];

// Atribut untuk input ID/kode: jangan dikoreksi/dikapitalisasi otomatis.
const ID_INPUT = {
  autoComplete: "off",
  autoCorrect: "off",
  autoCapitalize: "off",
  spellCheck: false,
} as const;

const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";

const fmt = (n: number) => n.toLocaleString("id-ID");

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
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ClinicalImpressionGetValues>({
    resolver: yupResolver(clinicalImpressionGetSchema) as unknown as Resolver<ClinicalImpressionGetValues>,
    defaultValues: { clinicalImpressionId: "", status: "", patientId: "" },
  });

  const onValid = (data: ClinicalImpressionGetValues) => {
    onSubmit({
      resourceId: data.clinicalImpressionId || undefined,
      queryParams: {
        status: data.status || undefined,
        subject: data.patientId ? `Patient/${data.patientId}` : undefined,
      },
    });
  };

  return (
    <search aria-label="Cari ClinicalImpression" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu kesan klinis, atau saring dengan status & pasien."
        >
          <FormField label="ID ClinicalImpression" hint="Opsional — kosongkan untuk mencari" error={errors.clinicalImpressionId?.message}>
            {(a) => (
              <Input
                {...a}
                {...ID_INPUT}
                {...register("clinicalImpressionId")}
                placeholder="UUID ClinicalImpression"
                className="font-mono text-xs md:text-xs"
              />
            )}
          </FormField>
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <FormField label="Status" error={errors.status?.message}>
                {(a) => (
                  <ChoiceField
                    {...a}
                    ref={field.ref}
                    variant="pills"
                    options={GET_STATUS_OPTIONS}
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                )}
              </FormField>
            )}
          />
          <FormField label="Pasien" error={errors.patientId?.message}>
            {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="UUID" />}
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
function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: ClinicalImpressionPayload; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState("");
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  // Waktu dicatat mengikuti waktu efektif (kasus paling umum) sampai dimatikan.
  const [sameTime, setSameTime] = useState(true);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);
  const sameId = useId();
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
    setValue,
    setError,
    setFocus,
    formState: { errors, submitCount },
  } = useForm<ClinicalImpressionFormValues>({
    resolver: yupResolver(clinicalImpressionFormSchema) as unknown as Resolver<ClinicalImpressionFormValues>,
    defaultValues: {
      status: "completed",
      codeSnomed: "312850006",
      codeDisplay: "History of disorder",
      patientId: "",
      patientName: "",
      encounterId: "",
      practitionerId: "",
      // Jam dinding WITA (bukan UTC) — dikonversi di buildPayload.
      effectiveDateTime: nowWallClock(),
      date: nowWallClock(),
      summary:
        "Pasien datang dengan keluhan utama demam menggigil disertai sakit kepala. Pasien memiliki riwayat diabetes mellitus tipe 2 dan dahulu pasien pernah menderita asma.",
      clinicalImpressionId: "",
    },
  });

  const effective = useWatch({ control, name: "effectiveDateTime" });
  const summaryLength = (useWatch({ control, name: "summary" }) ?? "").length;

  const buildPayload = (data: ClinicalImpressionFormValues): ClinicalImpressionPayload => {
    const recorded = sameTime ? data.effectiveDateTime : data.date;
    return {
      resourceType: "ClinicalImpression",
      status: data.status,
      code: {
        coding: [{ system: "http://snomed.info/sct", code: data.codeSnomed, display: data.codeDisplay }],
      },
      subject: { reference: `Patient/${data.patientId}`, display: data.patientName },
      encounter: { reference: `Encounter/${data.encounterId}` },
      effectiveDateTime: wallClockToIso(data.effectiveDateTime) ?? data.effectiveDateTime,
      date: wallClockToIso(recorded) ?? recorded,
      assessor: { reference: `Practitioner/${data.practitionerId}` },
      summary: data.summary || undefined,
    };
  };

  const onValidForm = (data: ClinicalImpressionFormValues) => {
    if (needsId && !data.clinicalImpressionId) {
      setError("clinicalImpressionId", { message: `ID ClinicalImpression wajib untuk ${method}` });
      setFocus("clinicalImpressionId");
      return;
    }
    onSubmit({
      payload: buildPayload(data),
      resourceId: needsId ? data.clinicalImpressionId || undefined : undefined,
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
    const fromBody =
      !Array.isArray(parsed) && typeof (parsed as { id?: unknown }).id === "string"
        ? (parsed as { id: string }).id
        : "";
    const id = rawId.trim() || fromBody;
    if (needsId && !id) {
      setRawIdError(`ID ClinicalImpression wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as ClinicalImpressionPayload, resourceId: needsId ? id : undefined });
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
        <form onSubmit={handleSubmit(onValidForm)} noValidate className="@container/form space-y-5">
          {needsId && (
            <FormSection title="Identifikasi">
              <FormField label="ID ClinicalImpression" required hint={UUID_HINT} error={errors.clinicalImpressionId?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("clinicalImpressionId")}
                    placeholder="UUID ClinicalImpression"
                    className="font-mono text-xs md:text-xs"
                  />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection title="Status & penilaian">
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <FormField label="Status" required hint={STATUS_HINT[field.value]} error={errors.status?.message}>
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      options={STATUS_OPTIONS}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            <div className="grid gap-3 @md/form:grid-cols-[10rem_1fr]">
              <FormField label="Kode SNOMED CT" required hint="6–18 digit" error={errors.codeSnomed?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("codeSnomed")}
                    inputMode="numeric"
                    placeholder="312850006"
                    className="font-mono text-xs md:text-xs"
                  />
                )}
              </FormField>
              <FormField label="Tampilan kode" required error={errors.codeDisplay?.message}>
                {(a) => <Input {...a} {...register("codeDisplay")} placeholder="History of disorder" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection
            title="Waktu"
            description="Efektif = saat penilaian dilakukan; dicatat = saat ditulis ke rekam medis. Jam dalam WITA."
          >
            <div className="flex items-center gap-2">
              <Switch
                id={sameId}
                size="sm"
                checked={sameTime}
                onCheckedChange={(on) => {
                  setSameTime(on);
                  // Saat dilepas, mulai dari nilai efektif agar tidak melompat.
                  if (!on) setValue("date", getValues("effectiveDateTime"), { shouldValidate: submitCount > 0 });
                }}
              />
              <Label htmlFor={sameId} className="text-xs font-normal">
                Waktu dicatat sama dengan waktu efektif
              </Label>
            </div>
            <div className="grid gap-3 @md/form:grid-cols-2">
              <Controller
                control={control}
                name="effectiveDateTime"
                render={({ field }) => (
                  <FormField label="Waktu efektif" required error={errors.effectiveDateTime?.message}>
                    {(a) => (
                      <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                    )}
                  </FormField>
                )}
              />
              <Controller
                control={control}
                name="date"
                render={({ field }) => (
                  <FormField
                    label="Waktu dicatat"
                    required
                    hint={sameTime ? "Mengikuti waktu efektif" : undefined}
                    error={sameTime ? undefined : errors.date?.message}
                  >
                    {(a) => (
                      <DateTimeField
                        {...a}
                        ref={field.ref}
                        value={sameTime ? effective : field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        disabled={sameTime}
                      />
                    )}
                  </FormField>
                )}
              />
            </div>
          </FormSection>

          <FormSection title="Referensi">
            <div className="grid gap-3 @md/form:grid-cols-2">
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
            <FormField label="Penilai (assessor)" required error={errors.practitionerId?.message}>
              {(a) => <RefInput {...a} prefix="Practitioner/" {...register("practitionerId")} placeholder="ID IHS tenaga kesehatan" />}
            </FormField>
          </FormSection>

          <FormSection title="Ringkasan klinis">
            <FormField
              label="Ringkasan"
              hint={
                <span className={cn("tabular-nums", summaryLength > SUMMARY_MAX * 0.9 && "text-warning")}>
                  Opsional · {fmt(summaryLength)} / {fmt(SUMMARY_MAX)} karakter
                </span>
              }
              error={errors.summary?.message}
            >
              {(a) => (
                <Textarea
                  {...a}
                  {...register("summary")}
                  rows={4}
                  maxLength={SUMMARY_MAX}
                  placeholder="Keluhan utama, riwayat penyakit, dan kesan klinis…"
                  className="min-h-24 resize-y"
                />
              )}
            </FormField>
          </FormSection>

          <SubmitBar method={method} endpoint={needsId ? `${ENDPOINT}/{id}` : ENDPOINT} loading={loading}>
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
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            handleRawSubmit();
          }}
        >
          {needsId && (
            <FormField
              label="ID ClinicalImpression"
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
                  placeholder="UUID ClinicalImpression"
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
export default function ClinicalImpressionForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: ResourceFormProps<ClinicalImpressionPayload>) {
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
