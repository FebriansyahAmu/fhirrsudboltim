"use client";

import { useEffect, useRef, useState } from "react";
import {
  BanIcon,
  CircleCheckIcon,
  CircleDotIcon,
  CirclePauseIcon,
  FilePenLineIcon,
  ListIcon,
} from "lucide-react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import type { CarePlanFormValues, CarePlanGetValues } from "@/app/lib/schemas/careplan.schemas";
import { carePlanFormSchema, carePlanGetSchema } from "@/app/lib/schemas/careplan.schemas";
import type { CarePlanPayload } from "@/app/lib/types/fhir";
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
import { Textarea } from "@/components/ui/textarea";

const ENDPOINT = "/CarePlan";

type Status = CarePlanFormValues["status"];
type Intent = CarePlanFormValues["intent"];

const STATUS_OPTIONS: readonly ChoiceOption<Status>[] = [
  { value: "active", label: "Aktif", icon: CircleDotIcon },
  { value: "draft", label: "Rancangan", icon: FilePenLineIcon },
  { value: "on-hold", label: "Ditunda", icon: CirclePauseIcon },
  { value: "completed", label: "Selesai", icon: CircleCheckIcon },
  { value: "revoked", label: "Dibatalkan", icon: BanIcon },
];

const STATUS_HINT: Record<Status, string> = {
  active: "active — rencana sedang berjalan",
  draft: "draft — masih rancangan, belum berlaku",
  "on-hold": "on-hold — ditunda sementara",
  completed: "completed — rencana sudah tuntas",
  revoked: "revoked — dibatalkan sebelum tuntas",
};

const INTENT_OPTIONS: readonly ChoiceOption<Intent>[] = [
  { value: "plan", label: "Rencana" },
  { value: "proposal", label: "Usulan" },
  { value: "order", label: "Perintah" },
  { value: "option", label: "Opsi" },
];

const INTENT_HINT: Record<Intent, string> = {
  plan: "plan — rencana yang akan dijalankan",
  proposal: "proposal — usulan, belum diputuskan",
  order: "order — perintah yang harus dijalankan",
  option: "option — salah satu pilihan rencana",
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
  } = useForm<CarePlanGetValues>({
    resolver: yupResolver(carePlanGetSchema) as unknown as Resolver<CarePlanGetValues>,
    defaultValues: { carePlanId: "", status: "", patientId: "" },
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
    <search aria-label="Cari CarePlan" className="block">
    <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
      <FormSection title="Parameter pencarian" description="Isi ID untuk mengambil satu CarePlan, atau saring dengan status & pasien.">
        <FormField label="ID CarePlan" hint="Opsional — kosongkan untuk mencari" error={errors.carePlanId?.message}>
          {(a) => <Input {...a} {...ID_INPUT} {...register("carePlanId")} placeholder="UUID CarePlan" className="font-mono text-xs md:text-xs" />}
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
      // Jam dinding WITA (bukan UTC) — dikonversi di buildPayload.
      created: nowWallClock(),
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
    created: wallClockToIso(data.created) ?? data.created,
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
        <form onSubmit={handleSubmit(onValidForm)} noValidate className="@container/form space-y-5">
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
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <FormField label="Status" required hint={STATUS_HINT[field.value]} error={errors.status?.message}>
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
            <Controller
              control={control}
              name="intent"
              render={({ field }) => (
                <FormField label="Intent" required hint={INTENT_HINT[field.value]} error={errors.intent?.message}>
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      options={INTENT_OPTIONS}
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
              name="created"
              render={({ field }) => (
                <FormField label="Tanggal dibuat" required error={errors.created?.message} className="@md/form:max-w-72">
                  {(a) => (
                    <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                  )}
                </FormField>
              )}
            />
            <FormField label="Deskripsi" hint="Maks. 2.000 karakter" error={errors.description?.message}>
              {(a) => (
                <Textarea {...a} {...register("description")} rows={3} maxLength={2000} placeholder="Uraikan rencana perawatan…" className="min-h-20 resize-y" />
              )}
            </FormField>
          </FormSection>

          <FormSection title="Kategori (SNOMED CT)">
            <div className="grid gap-3 @md/form:grid-cols-[10rem_1fr]">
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
export default function CarePlanForm({ method, onSubmit, loading, autofillRaw }: ResourceFormProps<CarePlanPayload>) {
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
