"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { PencilLineIcon } from "lucide-react";
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  procedureFormSchema,
  procedureGetSchema,
  type ProcedureFormValues,
  type ProcedureGetValues,
} from "@/app/lib/schemas/procedure.schema";
import type { ProcedurePayload } from "@/app/lib/types/fhir";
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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ProcedureDigest, digestProcedure, useProcedureDigest } from "./ProcedureDigest";
import {
  CATEGORIES,
  CODE_SYSTEMS,
  CUSTOM_PRESET,
  ICD10_SYSTEM,
  PROCEDURE_PRESETS,
  SNOMED_SYSTEM,
  STATUS_HINT,
  STATUS_OPTIONS,
  categoryOf,
  presetOf,
} from "./procedure-options";

const ENDPOINT = "/Procedure";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const NOTE_MAX = 1000;
const MONO = "font-mono text-xs md:text-xs";

/**
 * Contoh payload — pola "Procedure" koleksi Postman resmi Satu Sehat
 * (rontgen dada). Ganti referensinya sebelum kirim.
 */
const EXAMPLE_PROCEDURE = JSON.stringify(
  {
    resourceType: "Procedure",
    status: "completed",
    category: {
      coding: [{ system: SNOMED_SYSTEM, code: "103693007", display: "Diagnostic procedure" }],
      text: "Diagnostic procedure",
    },
    code: {
      coding: [{ system: CODE_SYSTEMS["icd-9-cm"].uri, code: "87.44", display: "Routine chest x-ray, so described" }],
    },
    subject: { reference: "Patient/PXXXXXXXXXX", display: "Nama pasien" },
    encounter: { reference: "Encounter/ENCOUNTER_UUID" },
    performedPeriod: { start: "2026-12-07T10:20:00+08:00", end: "2026-12-07T10:45:00+08:00" },
    performer: [{ actor: { reference: "Practitioner/NXXXXXXXXX", display: "Nama dokter" } }],
    reasonCode: [
      {
        coding: [
          {
            system: ICD10_SYSTEM,
            code: "A15.0",
            display: "Tuberculosis of lung, confirmed by sputum microscopy with or without culture",
          },
        ],
      },
    ],
    bodySite: [{ coding: [{ system: SNOMED_SYSTEM, code: "302551006", display: "Entire thorax" }] }],
    note: [{ text: "Rontgen thorax melihat perluasan infiltrat dan kavitas." }],
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902), BUKAN resource Procedure. */
const EXAMPLE_PATCH = JSON.stringify([{ op: "replace", path: "/status", value: "completed" }], null, 2);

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
  } = useForm<ProcedureGetValues>({
    resolver: yupResolver(procedureGetSchema) as unknown as Resolver<ProcedureGetValues>,
    defaultValues: { procedureId: "", patientId: "", encounterId: "" },
  });

  const onValid = (data: ProcedureGetValues) => {
    if (!data.procedureId && !data.patientId && !data.encounterId) {
      setError("procedureId", { message: "Isi ID Procedure, atau cari dengan pasien / kunjungan" });
      setFocus("procedureId");
      return;
    }
    // ID diisi → ambil satu tindakan; parameter lain tidak berlaku.
    if (data.procedureId) {
      onSubmit({ resourceId: data.procedureId });
      return;
    }
    onSubmit({
      queryParams: {
        subject: data.patientId ? `Patient/${data.patientId}` : undefined,
        encounter: data.encounterId ? `Encounter/${data.encounterId}` : undefined,
      },
    });
  };

  return (
    <search aria-label="Cari Procedure" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu tindakan, atau cari semua tindakan milik pasien atau kunjungan."
        >
          <FormField
            label="ID Procedure"
            hint="Opsional — bila diisi, parameter lain diabaikan"
            error={errors.procedureId?.message}
          >
            {(a) => (
              <Input {...a} {...ID_INPUT} {...register("procedureId")} placeholder="UUID Procedure" className={MONO} />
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

const PRESET_OPTIONS: readonly ChoiceOption[] = [
  ...PROCEDURE_PRESETS.map((p) => ({ value: p.key, label: p.label })),
  { value: CUSTOM_PRESET, label: "Isi sendiri", icon: PencilLineIcon },
];

const CATEGORY_OPTIONS: readonly ChoiceOption<ProcedureFormValues["categoryCode"]>[] = CATEGORIES.map((c) => ({
  value: c.value,
  label: c.label,
  icon: c.icon,
}));

const SYSTEM_OPTIONS: readonly ChoiceOption<ProcedureFormValues["codeSystem"]>[] = [
  { value: "icd-9-cm", label: CODE_SYSTEMS["icd-9-cm"].label },
  { value: "snomed", label: CODE_SYSTEMS.snomed.label },
];

type Values = Partial<ProcedureFormValues>;

/**
 * Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai juga
 * untuk ringkasan langsung) — validasi tetap di skema sebelum kirim.
 */
function buildPayload(data: Values, method: HttpMethod): ProcedurePayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.procedureId);
  const cat = categoryOf(data.categoryCode);
  const patient = t(data.subjectPatientId);
  const patientName = t(data.subjectDisplay);
  const encounter = t(data.encounterId);
  const performer = t(data.performerId);
  const performerName = t(data.performerDisplay);
  const timed = data.performedSet !== false;
  const start = timed ? wallClockToIso(data.performedStart) : null;
  const end = timed && data.performedEndSet ? wallClockToIso(data.performedEnd) : null;
  const reason = t(data.reasonCode);
  const site = t(data.bodySiteCode);
  const note = t(data.note);

  return {
    resourceType: "Procedure",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    status: data.status ?? "completed",
    ...(cat
      ? { category: { coding: [{ system: SNOMED_SYSTEM, code: cat.value, display: cat.display }], text: cat.display } }
      : {}),
    code: {
      coding: [{ system: CODE_SYSTEMS[data.codeSystem ?? "icd-9-cm"].uri, code: t(data.codeValue), display: t(data.codeDisplay) }],
    },
    subject: { reference: patient ? `Patient/${patient}` : "", ...(patientName ? { display: patientName } : {}) },
    ...(encounter ? { encounter: { reference: `Encounter/${encounter}` } } : {}),
    ...(start ? { performedPeriod: { start, ...(end ? { end } : {}) } } : {}),
    ...(performer
      ? { performer: [{ actor: { reference: `Practitioner/${performer}`, ...(performerName ? { display: performerName } : {}) } }] }
      : {}),
    ...(reason ? { reasonCode: [{ coding: [{ system: ICD10_SYSTEM, code: reason, display: t(data.reasonDisplay) }] }] } : {}),
    ...(site ? { bodySite: [{ coding: [{ system: SNOMED_SYSTEM, code: site, display: t(data.bodySiteDisplay) }] }] } : {}),
    ...(note ? { note: [{ text: note }] } : {}),
  };
}

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: ProcedurePayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;
  const timedSwitchId = useId();
  const endSwitchId = useId();

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_PROCEDURE);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  // "Isi sendiri" dipilih tanpa kode → tetap tampak terpilih.
  const [customMode, setCustomMode] = useState(false);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);

  const rawDigest = useProcedureDigest(mode === "raw" && !isPatch ? rawJson : "");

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
  } = useForm<ProcedureFormValues>({
    resolver: yupResolver(procedureFormSchema) as unknown as Resolver<ProcedureFormValues>,
    defaultValues: {
      procedureId: "",
      status: "completed",
      categoryCode: "103693007",
      codeSystem: "icd-9-cm",
      codeValue: "87.44",
      codeDisplay: "Routine chest x-ray, so described",
      performedSet: true,
      performedStart: nowWallClock(),
      performedEndSet: false,
      performedEnd: "",
      reasonCode: "",
      reasonDisplay: "",
      bodySiteCode: "",
      bodySiteDisplay: "",
      subjectPatientId: "",
      subjectDisplay: "",
      encounterId: "",
      performerId: "",
      performerDisplay: "",
      note: "",
    },
  });

  const watched = useWatch({ control }) as Values;
  const { codeSystem, codeValue, performedSet, performedEndSet, status, note } = watched;
  const activePreset =
    codeSystem === "icd-9-cm" ? PROCEDURE_PRESETS.find((p) => p.code === (codeValue ?? "").trim()) : undefined;
  const presetValue = activePreset?.key ?? (customMode || (codeValue ?? "").trim() ? CUSTOM_PRESET : "");
  const formDigest = useMemo(
    () => (mode === "form" ? digestProcedure(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );

  const revalidate = (...names: (keyof ProcedureFormValues)[]) => {
    if (submitCount > 0) void trigger(names);
  };

  const applyPreset = (key: string) => {
    const opts = { shouldDirty: true } as const;
    if (key === CUSTOM_PRESET) {
      setCustomMode(true);
      setValue("codeValue", "", opts);
      setValue("codeDisplay", "", opts);
      revalidate("codeValue", "codeDisplay");
      return;
    }
    const p = presetOf(key);
    if (!p) return;
    setCustomMode(false);
    setValue("codeSystem", "icd-9-cm", opts);
    setValue("codeValue", p.code, opts);
    setValue("codeDisplay", p.display, opts);
    revalidate("codeValue", "codeDisplay");
  };

  const onValidForm = (data: ProcedureFormValues) => {
    if (method === "PUT" && !data.procedureId) {
      setError("procedureId", { message: "ID Procedure wajib untuk PUT" });
      setFocus("procedureId");
      return;
    }
    onSubmit({ payload: buildPayload(data, method), resourceId: method === "PUT" ? data.procedureId : undefined });
  };

  const handleRawSubmit = () => {
    const text = isPatch ? patchJson : rawJson;
    const parsed = safeJsonParse(text);
    let error: string | null = null;
    if (parsed === null || typeof parsed !== "object") {
      error = "JSON tidak valid. Periksa tanda kutip, koma, dan kurung.";
    } else if (isPatch) {
      error = patchError(parsed);
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "Procedure") {
      error = "Payload harus berupa objek dengan \"resourceType\": \"Procedure\". Untuk JSON Patch, pilih metode PATCH.";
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
      setRawIdError(`ID Procedure wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as ProcedurePayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;
  const noteLength = (note ?? "").length;

  const idField = (
    <FormField
      label="ID Procedure"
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
          placeholder="UUID Procedure"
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
          operasi yang hanya mengubah bagian tertentu, mis. <code className="font-mono text-[11px]">replace /status</code>.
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
          placeholder='[{ "op": "replace", "path": "/status", "value": "completed" }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status, /category, atau /note/0/text."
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
              <FormField label="ID Procedure" required hint={UUID_HINT} error={errors.procedureId?.message}>
                {(a) => (
                  <Input {...a} {...ID_INPUT} {...register("procedureId")} placeholder="UUID Procedure" className={MONO} />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Tindakan"
            description="Pilih templat tindakan yang sering dikirim untuk mengisi kode ICD-9-CM sekaligus, atau isi sendiri."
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
                <FormField
                  label="Kategori"
                  required
                  hint="SNOMED CT — data SIMGOS memakai Diagnostik"
                  error={errors.categoryCode?.message}
                >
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
                hint={codeSystem === "snomed" ? "6–18 digit" : "mis. 87.44"}
                error={errors.codeValue?.message}
              >
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("codeValue")}
                    inputMode={codeSystem === "snomed" ? "numeric" : "decimal"}
                    placeholder={codeSystem === "snomed" ? "Kode SNOMED CT" : "Kode ICD-9-CM"}
                    className={MONO}
                  />
                )}
              </FormField>
            </div>
            <FormField label="Nama tindakan" required hint="Display resmi kode, dalam bahasa Inggris" error={errors.codeDisplay?.message}>
              {(a) => <Input {...a} {...register("codeDisplay")} autoComplete="off" placeholder="mis. Electrocardiogram" />}
            </FormField>
          </FormSection>

          <FormSection title="Pelaksanaan" description="Jam dalam WITA. Waktu pelaksanaan opsional di Satu Sehat, tetapi membantu riwayat pasien.">
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <FormField label="Status" required hint={status ? STATUS_HINT[status] : undefined} error={errors.status?.message}>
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
              name="performedSet"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch
                    id={timedSwitchId}
                    ref={field.ref}
                    size="sm"
                    checked={field.value}
                    onBlur={field.onBlur}
                    onCheckedChange={(on) => {
                      field.onChange(on);
                      if (on && !getValues("performedStart")) setValue("performedStart", nowWallClock());
                      revalidate("performedStart", "performedEnd");
                    }}
                  />
                  <Label htmlFor={timedSwitchId} className="text-xs font-normal">
                    Catat waktu pelaksanaan <span className="text-muted-foreground">(performedPeriod)</span>
                  </Label>
                </div>
              )}
            />
            {/* Tetap dipasang (hanya disembunyikan) → urutan fokus galat = urutan tampilan. */}
            <div hidden={performedSet === false} className="space-y-3">
              <div className="grid gap-3 @md/form:grid-cols-2">
                <Controller
                  control={control}
                  name="performedStart"
                  render={({ field }) => (
                    <FormField label="Mulai" required hint="performedPeriod.start" error={errors.performedStart?.message}>
                      {(a) => (
                        <DateTimeField
                          {...a}
                          ref={field.ref}
                          value={field.value}
                          onChange={(v) => {
                            field.onChange(v);
                            revalidate("performedEnd");
                          }}
                          onBlur={field.onBlur}
                        />
                      )}
                    </FormField>
                  )}
                />
                <div hidden={!performedEndSet}>
                  <Controller
                    control={control}
                    name="performedEnd"
                    render={({ field }) => (
                      <FormField
                        label="Selesai"
                        required
                        hint="Tidak sebelum waktu mulai"
                        error={errors.performedEnd?.message}
                      >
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
                name="performedEndSet"
                render={({ field }) => (
                  <div className="flex items-center gap-2">
                    <Switch
                      id={endSwitchId}
                      ref={field.ref}
                      size="sm"
                      checked={field.value}
                      onBlur={field.onBlur}
                      onCheckedChange={(on) => {
                        field.onChange(on);
                        // Mulai dari waktu mulai agar tidak memilih dari kosong.
                        if (on && !getValues("performedEnd")) setValue("performedEnd", getValues("performedStart"));
                        revalidate("performedEnd");
                      }}
                    />
                    <Label htmlFor={endSwitchId} className="text-xs font-normal">
                      Ada waktu selesai
                    </Label>
                  </div>
                )}
              />
            </div>
          </FormSection>

          <FormSection title="Detail klinis" description="Opsional — kode dan nama diisi berpasangan.">
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,9rem)_minmax(0,1fr)]">
              <FormField label="Alasan · ICD-10" hint="mis. A15.0" error={errors.reasonCode?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("reasonCode")} placeholder="Kode" className={MONO} />}
              </FormField>
              <FormField label="Diagnosis alasan" hint="reasonCode" error={errors.reasonDisplay?.message}>
                {(a) => <Input {...a} {...register("reasonDisplay")} autoComplete="off" placeholder="Nama diagnosis" />}
              </FormField>
            </div>
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,9rem)_minmax(0,1fr)]">
              <FormField label="Lokasi · SNOMED" hint="6–18 digit" error={errors.bodySiteCode?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("bodySiteCode")}
                    inputMode="numeric"
                    placeholder="Kode"
                    className={MONO}
                  />
                )}
              </FormField>
              <FormField label="Lokasi tubuh" hint="bodySite, mis. Entire thorax" error={errors.bodySiteDisplay?.message}>
                {(a) => <Input {...a} {...register("bodySiteDisplay")} autoComplete="off" placeholder="Nama lokasi" />}
              </FormField>
            </div>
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
            <FormField label="Kunjungan" required hint="Kunjungan yang sudah terkirim ke Satu Sehat" error={errors.encounterId?.message}>
              {(a) => <RefInput {...a} prefix="Encounter/" {...register("encounterId")} placeholder="UUID Encounter" />}
            </FormField>
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Pelaksana" hint="Opsional — nakes yang mengerjakan" error={errors.performerId?.message}>
                {(a) => <RefInput {...a} prefix="Practitioner/" {...register("performerId")} placeholder="ID IHS nakes" />}
              </FormField>
              <FormField label="Nama pelaksana" hint="Opsional" error={errors.performerDisplay?.message}>
                {(a) => <Input {...a} {...register("performerDisplay")} autoComplete="off" placeholder="Nama nakes" />}
              </FormField>
            </div>
            <FormField
              label="Catatan"
              hint={
                <span className={cn("tabular-nums", noteLength > NOTE_MAX && "text-destructive")}>
                  Opsional · {noteLength.toLocaleString("id-ID")}/{NOTE_MAX.toLocaleString("id-ID")} karakter
                </span>
              }
              error={errors.note?.message}
            >
              {(a) => (
                <Textarea
                  {...a}
                  {...register("note")}
                  placeholder="mis. Rontgen thorax melihat perluasan infiltrat"
                  className="max-h-48 min-h-16"
                />
              )}
            </FormField>
          </FormSection>

          <ProcedureDigest digest={formDigest} />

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
          <ProcedureDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "Procedure", … }'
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

export default function ProcedureForm({ method, onSubmit, loading, autofillRaw }: ResourceFormProps<ProcedurePayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: ProcedurePayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
