"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  CircleCheckIcon,
  CircleDotIcon,
  CircleMinusIcon,
  ListTodoIcon,
  Repeat2Icon,
  RotateCcwIcon,
  StethoscopeIcon,
  TrendingDownIcon,
} from "lucide-react";
import { Controller, useForm, useWatch, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  conditionFormSchema,
  conditionGetSchema,
  type ConditionFormValues,
  type ConditionGetValues,
} from "@/app/lib/schemas/condition.schema";
import type { ConditionPayload } from "@/app/lib/types/fhir";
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

const ENDPOINT = "/Condition";

type ClinicalStatus = ConditionFormValues["clinicalStatusCode"];
type Category = ConditionFormValues["categoryCode"];
type CodeSystem = ConditionFormValues["codeSystem"];

const CLINICAL_OPTIONS: readonly ChoiceOption<ClinicalStatus>[] = [
  { value: "active", label: "Aktif", icon: CircleDotIcon },
  { value: "recurrence", label: "Kambuh", icon: RotateCcwIcon },
  { value: "relapse", label: "Relaps", icon: Repeat2Icon },
  { value: "inactive", label: "Tidak aktif", icon: CircleMinusIcon },
  { value: "remission", label: "Remisi", icon: TrendingDownIcon },
  { value: "resolved", label: "Sembuh", icon: CircleCheckIcon },
];

const CLINICAL_HINT: Record<ClinicalStatus, string> = {
  active: "active — kondisi sedang dialami",
  recurrence: "recurrence — muncul lagi setelah sebelumnya sembuh",
  relapse: "relapse — kembali memburuk setelah membaik/remisi",
  inactive: "inactive — tidak lagi aktif",
  remission: "remission — gejala mereda, belum dinyatakan sembuh",
  resolved: "resolved — kondisi sudah teratasi",
};

/** Display resmi CodeSystem condition-clinical (dikirim apa adanya ke Satu Sehat). */
const CLINICAL_DISPLAY: Record<ClinicalStatus, string> = {
  active: "Active",
  recurrence: "Recurrence",
  relapse: "Relapse",
  inactive: "Inactive",
  remission: "Remission",
  resolved: "Resolved",
};

const CATEGORY_OPTIONS: readonly ChoiceOption<Category>[] = [
  { value: "encounter-diagnosis", label: "Diagnosis kunjungan", icon: StethoscopeIcon },
  { value: "problem-list-item", label: "Daftar masalah", icon: ListTodoIcon },
];

const CATEGORY_HINT: Record<Category, string> = {
  "encounter-diagnosis": "encounter-diagnosis — diagnosis yang ditegakkan pada kunjungan ini",
  "problem-list-item": "problem-list-item — keluhan, riwayat penyakit, atau temuan yang dipantau",
};

const CATEGORY_DISPLAY: Record<Category, string> = {
  "encounter-diagnosis": "Encounter Diagnosis",
  "problem-list-item": "Problem List Item",
};

const CODE_SYSTEM_OPTIONS: readonly ChoiceOption<CodeSystem>[] = [
  { value: "icd-10", label: "ICD-10" },
  { value: "snomed", label: "SNOMED CT" },
];

const CODE_SYSTEM_URI: Record<CodeSystem, string> = {
  "icd-10": "http://hl7.org/fhir/sid/icd-10",
  snomed: "http://snomed.info/sct",
};

/** Isian kode per sistem: label, contoh, petunjuk format, keyboard. */
const CODE_INPUT: Record<CodeSystem, { label: string; placeholder: string; hint: string; inputMode: "text" | "numeric" }> = {
  "icd-10": { label: "Kode ICD-10", placeholder: "K35.8", hint: "Huruf + 2 angka, mis. K35.8", inputMode: "text" },
  snomed: { label: "Kode SNOMED CT", placeholder: "44054006", hint: "6–18 digit angka", inputMode: "numeric" },
};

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
    setError,
    setFocus,
    formState: { errors },
  } = useForm<ConditionGetValues>({
    resolver: yupResolver(conditionGetSchema) as unknown as Resolver<ConditionGetValues>,
    defaultValues: { conditionId: "", patientId: "", encounterId: "" },
  });

  const onValid = (data: ConditionGetValues) => {
    // Tanpa parameter sama sekali, Satu Sehat menolak pencarian.
    if (!data.conditionId && !data.patientId && !data.encounterId) {
      setError("conditionId", { message: "Isi ID Condition, atau cari dengan pasien / kunjungan" });
      setFocus("conditionId");
      return;
    }
    onSubmit({
      resourceId: data.conditionId || undefined,
      queryParams: {
        subject: data.patientId || undefined,
        encounter: data.encounterId || undefined,
      },
    });
  };

  return (
    <search aria-label="Cari Condition" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu kondisi, atau cari semua kondisi milik pasien / kunjungan."
        >
          <FormField label="ID Condition" hint="Opsional — kosongkan untuk mencari" error={errors.conditionId?.message}>
            {(a) => (
              <Input
                {...a}
                {...ID_INPUT}
                {...register("conditionId")}
                placeholder="UUID Condition"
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
  onSubmit: (params: { payload: ConditionPayload; resourceId?: string }) => void;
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
  const timeSwitchId = useId();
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
    trigger,
    formState: { errors, submitCount },
  } = useForm<ConditionFormValues>({
    resolver: yupResolver(conditionFormSchema) as unknown as Resolver<ConditionFormValues>,
    defaultValues: {
      conditionId: "",
      clinicalStatusCode: "active",
      categoryCode: "encounter-diagnosis",
      codeSystem: "icd-10",
      codeValue: "K35.8",
      codeDisplay: "Acute appendicitis, other and unspecified",
      subjectPatientId: "",
      subjectDisplay: "",
      encounterId: "",
      encounterDisplay: "",
      // Contoh Satu Sehat untuk diagnosis kunjungan tidak memakai waktu.
      withTime: false,
      onsetDateTime: "",
      recordedDate: "",
    },
  });

  const codeSystem = useWatch({ control, name: "codeSystem" });
  const withTime = useWatch({ control, name: "withTime" });
  const codeInput = CODE_INPUT[codeSystem];

  const buildPayload = (data: ConditionFormValues): ConditionPayload => {
    const onset = data.withTime ? wallClockToIso(data.onsetDateTime) : null;
    const recorded = data.withTime ? wallClockToIso(data.recordedDate) : null;
    return {
      resourceType: "Condition",
      clinicalStatus: {
        coding: [
          {
            system: "http://terminology.hl7.org/CodeSystem/condition-clinical",
            code: data.clinicalStatusCode,
            display: CLINICAL_DISPLAY[data.clinicalStatusCode],
          },
        ],
      },
      category: [
        {
          coding: [
            {
              system: "http://terminology.hl7.org/CodeSystem/condition-category",
              code: data.categoryCode,
              display: CATEGORY_DISPLAY[data.categoryCode],
            },
          ],
        },
      ],
      code: {
        coding: [{ system: CODE_SYSTEM_URI[data.codeSystem], code: data.codeValue, display: data.codeDisplay }],
      },
      subject: { reference: `Patient/${data.subjectPatientId}`, display: data.subjectDisplay },
      encounter: {
        reference: `Encounter/${data.encounterId}`,
        display: data.encounterDisplay || undefined,
      },
      onsetDateTime: onset ?? undefined,
      recordedDate: recorded ?? undefined,
    };
  };

  const onValidForm = (data: ConditionFormValues) => {
    if (needsId && !data.conditionId) {
      setError("conditionId", { message: `ID Condition wajib untuk ${method}` });
      setFocus("conditionId");
      return;
    }
    onSubmit({
      payload: buildPayload(data),
      resourceId: needsId ? data.conditionId || undefined : undefined,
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
      setRawIdError(`ID Condition wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as ConditionPayload, resourceId: needsId ? id : undefined });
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
              <FormField label="ID Condition" required hint={UUID_HINT} error={errors.conditionId?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("conditionId")}
                    placeholder="UUID Condition"
                    className="font-mono text-xs md:text-xs"
                  />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection title="Diagnosis">
            <div className="grid gap-3 @lg/form:grid-cols-[3fr_2fr]">
              <Controller
                control={control}
                name="categoryCode"
                render={({ field }) => (
                  <FormField label="Kategori" required hint={CATEGORY_HINT[field.value]} error={errors.categoryCode?.message}>
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        options={CATEGORY_OPTIONS}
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
                name="codeSystem"
                render={({ field }) => (
                  <FormField
                    label="Sistem kode"
                    required
                    hint={<span className="font-mono text-[11px] break-all">{CODE_SYSTEM_URI[field.value]}</span>}
                    error={errors.codeSystem?.message}
                  >
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        options={CODE_SYSTEM_OPTIONS}
                        value={field.value}
                        onChange={(v) => {
                          field.onChange(v);
                          // Format kode bergantung sistem → periksa ulang kode yang sudah terisi.
                          if (getValues("codeValue")) void trigger("codeValue");
                        }}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
            </div>
            <div className="grid gap-3 @md/form:grid-cols-[10rem_1fr]">
              <FormField label={codeInput.label} required hint={codeInput.hint} error={errors.codeValue?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("codeValue", {
                      // ICD-10 huruf kapital (k35.8 → K35.8); SNOMED angka tidak terpengaruh.
                      setValueAs: (v: unknown) => (typeof v === "string" ? v.trim().toUpperCase() : v),
                    })}
                    inputMode={codeInput.inputMode}
                    placeholder={codeInput.placeholder}
                    className="font-mono text-xs md:text-xs"
                  />
                )}
              </FormField>
              <FormField label="Nama diagnosis" required error={errors.codeDisplay?.message}>
                {(a) => (
                  <Input {...a} {...register("codeDisplay")} autoComplete="off" placeholder="Acute appendicitis, other and unspecified" />
                )}
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Status klinis">
            <Controller
              control={control}
              name="clinicalStatusCode"
              render={({ field }) => (
                <FormField
                  label="Status klinis"
                  required
                  hint={CLINICAL_HINT[field.value]}
                  error={errors.clinicalStatusCode?.message}
                >
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={CLINICAL_OPTIONS}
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
            description="Opsional. Mulai = kapan kondisi mulai dialami; dicatat = kapan ditulis ke rekam medis. Jam dalam WITA."
          >
            <Controller
              control={control}
              name="withTime"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch
                    id={timeSwitchId}
                    ref={field.ref}
                    size="sm"
                    checked={field.value}
                    onBlur={field.onBlur}
                    onCheckedChange={(on) => {
                      field.onChange(on);
                      // Mulai dari "sekarang" agar tidak perlu memilih dari kosong.
                      if (on && !getValues("onsetDateTime")) setValue("onsetDateTime", nowWallClock());
                      if (on && !getValues("recordedDate")) setValue("recordedDate", nowWallClock());
                    }}
                  />
                  <Label htmlFor={timeSwitchId} className="text-xs font-normal">
                    Sertakan waktu mulai & waktu dicatat
                  </Label>
                </div>
              )}
            />
            {/* Tetap dipasang (hanya disembunyikan) agar urutan fokus galat = urutan tampilan. */}
            <div hidden={!withTime} className="grid gap-3 @md/form:grid-cols-2">
              <Controller
                control={control}
                name="onsetDateTime"
                render={({ field }) => (
                  <FormField label="Mulai (onset)" required error={errors.onsetDateTime?.message}>
                    {(a) => (
                      <DateTimeField
                        {...a}
                        ref={field.ref}
                        value={field.value}
                        onChange={(v) => {
                          field.onChange(v);
                          // Aturan "dicatat ≥ mulai" ikut berubah.
                          if (submitCount > 0) void trigger("recordedDate");
                        }}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
              <Controller
                control={control}
                name="recordedDate"
                render={({ field }) => (
                  <FormField label="Dicatat" required error={errors.recordedDate?.message}>
                    {(a) => (
                      <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                    )}
                  </FormField>
                )}
              />
            </div>
          </FormSection>

          <FormSection title="Referensi">
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Pasien" required error={errors.subjectPatientId?.message}>
                {(a) => <RefInput {...a} prefix="Patient/" {...register("subjectPatientId")} placeholder="ID IHS pasien" />}
              </FormField>
              <FormField label="Nama pasien" required error={errors.subjectDisplay?.message}>
                {(a) => <Input {...a} {...register("subjectDisplay")} autoComplete="off" placeholder="Nama lengkap" />}
              </FormField>
            </div>
            <FormField
              label="Kunjungan"
              required
              hint="Kunjungan yang sudah terkirim ke Satu Sehat"
              error={errors.encounterId?.message}
            >
              {(a) => <RefInput {...a} prefix="Encounter/" {...register("encounterId")} placeholder="UUID Encounter" />}
            </FormField>
            <FormField label="Keterangan kunjungan" hint="Opsional" error={errors.encounterDisplay?.message}>
              {(a) => (
                <Input
                  {...a}
                  {...register("encounterDisplay")}
                  autoComplete="off"
                  placeholder="mis. Kunjungan Budi Santoso, 14 Juni 2022"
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
              label="ID Condition"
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
                  placeholder="UUID Condition"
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
export default function ConditionForm({ method, onSubmit, loading, autofillRaw }: ResourceFormProps<ConditionPayload>) {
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
