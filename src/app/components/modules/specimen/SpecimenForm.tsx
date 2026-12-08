"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { MinusIcon, PencilLineIcon, SyringeIcon, WandSparklesIcon } from "lucide-react";
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  NOTE_MAX,
  specimenFormSchema,
  specimenGetSchema,
  type FastingCode,
  type SpecimenFormValues,
  type SpecimenGetValues,
} from "@/app/lib/schemas/specimen.schema";
import type { SpecimenPayload } from "@/app/lib/types/fhir";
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
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { SpecimenDigest, digestSpecimen, useSpecimenDigest } from "./SpecimenDigest";
import {
  BLOOD_COLLECTION,
  COLLECTOR_ORG_URL,
  CUSTOM,
  FASTING_OPTIONS,
  FASTING_SYSTEM,
  ORG_ID,
  SNOMED_SYSTEM,
  STATUS_HINT,
  STATUS_OPTIONS,
  TYPE_TEMPLATES,
  fastingOf,
  specimenIdSystem,
  typeTemplateOf,
} from "./specimen-options";

const ENDPOINT = "/Specimen";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const MONO = "font-mono text-xs md:text-xs";

/** Nomor spesimen buatan form: "SPC" + jam dinding WITA (yyMMddHHmm) + 2 angka acak. */
function generateSpecimenNo(random = false): string {
  const digits = nowWallClock().replace(/\D/g, "").slice(2);
  return `SPC${digits}${random ? String(Math.floor(Math.random() * 100)).padStart(2, "0") : ""}`;
}

/**
 * Contoh payload — bentuk yang dikirim SIMGOS (sudah diterima Satu Sehat),
 * ditambah data pengambilan opsional. Ganti referensinya sebelum kirim.
 */
const EXAMPLE_SPECIMEN = JSON.stringify(
  {
    resourceType: "Specimen",
    identifier: [
      {
        system: specimenIdSystem(ORG_ID),
        value: "SPC2612071020",
        assigner: { reference: `Organization/${ORG_ID || "ORG_ID"}` },
      },
    ],
    status: "available",
    type: { coding: [{ system: SNOMED_SYSTEM, code: "119297000", display: "Blood specimen" }] },
    collection: {
      collectedDateTime: "2026-12-07T10:20:00+08:00",
      method: { coding: [{ system: SNOMED_SYSTEM, ...BLOOD_COLLECTION }] },
      fastingStatusCodeableConcept: {
        coding: [{ system: FASTING_SYSTEM, code: "F", display: "Patient was fasting prior to the procedure." }],
      },
      extension: [{ url: COLLECTOR_ORG_URL, valueReference: { reference: `Organization/${ORG_ID || "ORG_ID"}` } }],
    },
    subject: { reference: "Patient/PXXXXXXXXXX", display: "Nama pasien" },
    request: [{ reference: "ServiceRequest/SERVICEREQUEST_UUID" }],
    receivedTime: "2026-12-07T10:35:00+08:00",
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902), BUKAN resource Specimen. */
const EXAMPLE_PATCH = JSON.stringify([{ op: "replace", path: "/status", value: "unavailable" }], null, 2);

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
  } = useForm<SpecimenGetValues>({
    resolver: yupResolver(specimenGetSchema) as unknown as Resolver<SpecimenGetValues>,
    defaultValues: { specimenId: "", patientId: "", requestId: "" },
  });

  const onValid = (data: SpecimenGetValues) => {
    if (!data.specimenId && !data.patientId && !data.requestId) {
      setError("specimenId", { message: "Isi ID Specimen, atau cari dengan pasien / ServiceRequest" });
      setFocus("specimenId");
      return;
    }
    // ID diisi → ambil satu spesimen; parameter lain tidak berlaku.
    if (data.specimenId) {
      onSubmit({ resourceId: data.specimenId });
      return;
    }
    onSubmit({
      queryParams: {
        subject: data.patientId ? `Patient/${data.patientId}` : undefined,
        request: data.requestId ? `ServiceRequest/${data.requestId}` : undefined,
      },
    });
  };

  return (
    <search aria-label="Cari Specimen" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu spesimen, atau cari semua spesimen milik pasien atau permintaan lab."
        >
          <FormField
            label="ID Specimen"
            hint="Opsional — bila diisi, parameter lain diabaikan"
            error={errors.specimenId?.message}
          >
            {(a) => (
              <Input {...a} {...ID_INPUT} {...register("specimenId")} placeholder="UUID Specimen" className={MONO} />
            )}
          </FormField>
          <div className="grid gap-3 @md/form:grid-cols-2">
            <FormField label="Pasien" hint="subject" error={errors.patientId?.message}>
              {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
            </FormField>
            <FormField label="ServiceRequest" hint="request" error={errors.requestId?.message}>
              {(a) => (
                <RefInput {...a} prefix="ServiceRequest/" {...register("requestId")} placeholder="UUID ServiceRequest" />
              )}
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

const TYPE_OPTIONS: readonly ChoiceOption[] = [
  ...TYPE_TEMPLATES.map((t) => ({ value: t.key, label: t.label })),
  { value: CUSTOM, label: "Isi sendiri", icon: PencilLineIcon },
];

const STATUS_CHOICES: readonly ChoiceOption<SpecimenFormValues["status"]>[] = STATUS_OPTIONS;

const NONE = "none";
const BLOOD = "blood";

const METHOD_OPTIONS: readonly ChoiceOption[] = [
  { value: NONE, label: "Tidak dicatat", icon: MinusIcon },
  { value: BLOOD, label: "Pengambilan darah", icon: SyringeIcon },
  { value: CUSTOM, label: "Isi sendiri", icon: PencilLineIcon },
];

const FASTING_CHOICES: readonly ChoiceOption<FastingCode | typeof NONE>[] = [
  { value: NONE, label: "Tidak dicatat", icon: MinusIcon },
  ...FASTING_OPTIONS.map((f) => ({ value: f.value, label: f.label })),
];

type Values = Partial<SpecimenFormValues>;

/**
 * Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai juga
 * untuk ringkasan langsung) — validasi tetap di skema sebelum kirim.
 */
function buildPayload(data: Values, method: HttpMethod): SpecimenPayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.specimenId);
  const no = t(data.identifierValue);
  const patient = t(data.subjectPatientId);
  const patientName = t(data.subjectDisplay);
  const request = t(data.requestId);
  const received = wallClockToIso(data.receivedTime);
  const note = t(data.note);

  let collection: SpecimenPayload["collection"];
  if (data.collectionSet) {
    const collected = wallClockToIso(data.collectedTime);
    const methodCode = t(data.methodCode);
    const fasting = fastingOf(data.fasting);
    const collector = t(data.collectorId);
    const collectorName = t(data.collectorDisplay);
    collection = {
      ...(collected ? { collectedDateTime: collected } : {}),
      ...(collector
        ? { collector: { reference: `Practitioner/${collector}`, ...(collectorName ? { display: collectorName } : {}) } }
        : {}),
      ...(methodCode
        ? { method: { coding: [{ system: SNOMED_SYSTEM, code: methodCode, display: t(data.methodDisplay) }] } }
        : {}),
      ...(fasting
        ? { fastingStatusCodeableConcept: { coding: [{ system: FASTING_SYSTEM, code: fasting.value, display: fasting.display }] } }
        : {}),
      // Organisasi pengambil = RS sendiri (ekstensi Satu Sehat).
      ...(ORG_ID ? { extension: [{ url: COLLECTOR_ORG_URL, valueReference: { reference: `Organization/${ORG_ID}` } }] } : {}),
    };
  }

  return {
    resourceType: "Specimen",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    ...(no
      ? {
          identifier: [
            {
              system: specimenIdSystem(ORG_ID),
              value: no,
              ...(ORG_ID ? { assigner: { reference: `Organization/${ORG_ID}` } } : {}),
            },
          ],
        }
      : {}),
    status: data.status ?? "available",
    type: { coding: [{ system: SNOMED_SYSTEM, code: t(data.typeCode), display: t(data.typeDisplay) }] },
    ...(collection ? { collection } : {}),
    subject: { reference: patient ? `Patient/${patient}` : "", ...(patientName ? { display: patientName } : {}) },
    ...(request ? { request: [{ reference: `ServiceRequest/${request}` }] } : {}),
    ...(received ? { receivedTime: received } : {}),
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
  onSubmit: (params: { payload: SpecimenPayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;
  const collectionSwitchId = useId();

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_SPECIMEN);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  // "Isi sendiri" dipilih tanpa kode → tetap tampak terpilih.
  const [customType, setCustomType] = useState(false);
  const [customMethod, setCustomMethod] = useState(false);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);

  const rawDigest = useSpecimenDigest(mode === "raw" && !isPatch ? rawJson : "");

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
  } = useForm<SpecimenFormValues>({
    resolver: yupResolver(specimenFormSchema) as unknown as Resolver<SpecimenFormValues>,
    defaultValues: {
      specimenId: "",
      identifierValue: generateSpecimenNo(),
      status: "available",
      typeCode: "119297000",
      typeDisplay: "Blood specimen",
      receivedTime: nowWallClock(),
      collectionSet: false,
      collectedTime: "",
      methodCode: "",
      methodDisplay: "",
      fasting: "",
      collectorId: "",
      collectorDisplay: "",
      subjectPatientId: "",
      subjectDisplay: "",
      requestId: "",
      note: "",
    },
  });

  const watched = useWatch({ control }) as Values;
  const { typeCode, methodCode, collectionSet, status, note, fasting } = watched;
  const activeType = typeTemplateOf(typeCode);
  const typeValue = activeType?.key ?? (customType || (typeCode ?? "").trim() ? CUSTOM : "");
  const methodValue =
    (methodCode ?? "").trim() === BLOOD_COLLECTION.code && !customMethod
      ? BLOOD
      : customMethod || (methodCode ?? "").trim()
        ? CUSTOM
        : NONE;
  const formDigest = useMemo(
    () => (mode === "form" ? digestSpecimen(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );

  const revalidate = (...names: (keyof SpecimenFormValues)[]) => {
    if (submitCount > 0) void trigger(names);
  };
  const opts = { shouldDirty: true } as const;

  const applyType = (key: string) => {
    if (key === CUSTOM) {
      setCustomType(true);
      setValue("typeCode", "", opts);
      setValue("typeDisplay", "", opts);
    } else {
      const tpl = TYPE_TEMPLATES.find((x) => x.key === key);
      if (!tpl) return;
      setCustomType(false);
      setValue("typeCode", tpl.code, opts);
      setValue("typeDisplay", tpl.display, opts);
    }
    revalidate("typeCode", "typeDisplay");
  };

  const applyMethod = (key: string) => {
    setCustomMethod(key === CUSTOM);
    if (key === BLOOD) {
      setValue("methodCode", BLOOD_COLLECTION.code, opts);
      setValue("methodDisplay", BLOOD_COLLECTION.display, opts);
    } else {
      setValue("methodCode", "", opts);
      setValue("methodDisplay", "", opts);
    }
    revalidate("methodCode", "methodDisplay");
  };

  const onValidForm = (data: SpecimenFormValues) => {
    if (method === "PUT" && !data.specimenId) {
      setError("specimenId", { message: "ID Specimen wajib untuk PUT" });
      setFocus("specimenId");
      return;
    }
    onSubmit({ payload: buildPayload(data, method), resourceId: method === "PUT" ? data.specimenId : undefined });
  };

  const handleRawSubmit = () => {
    const text = isPatch ? patchJson : rawJson;
    const parsed = safeJsonParse(text);
    let error: string | null = null;
    if (parsed === null || typeof parsed !== "object") {
      error = "JSON tidak valid. Periksa tanda kutip, koma, dan kurung.";
    } else if (isPatch) {
      error = patchError(parsed);
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "Specimen") {
      error = "Payload harus berupa objek dengan \"resourceType\": \"Specimen\". Untuk JSON Patch, pilih metode PATCH.";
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
      setRawIdError(`ID Specimen wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as SpecimenPayload | unknown[], resourceId: needsId ? id : undefined });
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
      label="ID Specimen"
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
          placeholder="UUID Specimen"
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
          operasi yang hanya mengubah bagian tertentu, mis. <code className="font-mono text-[11px]">replace /status</code>{" "}
          menjadi Tidak tersedia.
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
          placeholder='[{ "op": "replace", "path": "/status", "value": "unavailable" }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status, /receivedTime, atau /note/0/text."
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
              <FormField label="ID Specimen" required hint={UUID_HINT} error={errors.specimenId?.message}>
                {(a) => (
                  <Input {...a} {...ID_INPUT} {...register("specimenId")} placeholder="UUID Specimen" className={MONO} />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Spesimen"
            description="SIMGOS mengirim semua spesimen sebagai Darah dengan status Tersedia. Jenis lain memakai kode SNOMED CT standar."
          >
            <FormField
              label="No. spesimen"
              required
              hint="identifier — nomor lokal RS, mis. nomor tindakan lab"
              error={errors.identifierValue?.message}
            >
              {(a) => (
                <InputGroup>
                  <InputGroupInput
                    {...a}
                    {...ID_INPUT}
                    {...register("identifierValue")}
                    placeholder="No. spesimen"
                    className={MONO}
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="xs"
                      aria-label="Buat No. spesimen"
                      onClick={() => {
                        setValue("identifierValue", generateSpecimenNo(true), opts);
                        revalidate("identifierValue");
                      }}
                    >
                      <WandSparklesIcon aria-hidden data-icon="inline-start" />
                      Buat nomor
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
              )}
            </FormField>
            <FormField label="Jenis spesimen" hint={activeType?.hint}>
              {(a) => <ChoiceField {...a} variant="pills" options={TYPE_OPTIONS} value={typeValue} onChange={applyType} />}
            </FormField>
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]">
              <FormField label="Kode · SNOMED" required hint="6–18 digit" error={errors.typeCode?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("typeCode")}
                    inputMode="numeric"
                    placeholder="Kode SNOMED CT"
                    className={MONO}
                  />
                )}
              </FormField>
              <FormField label="Nama jenis" required hint="Display resmi, bahasa Inggris" error={errors.typeDisplay?.message}>
                {(a) => <Input {...a} {...register("typeDisplay")} autoComplete="off" placeholder="mis. Blood specimen" />}
              </FormField>
            </div>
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
            title="Waktu & pengambilan"
            description="Jam dalam WITA. Data pengambilan opsional — SIMGOS tidak mengisinya dan Satu Sehat tetap menerima."
          >
            <Controller
              control={control}
              name="receivedTime"
              render={({ field }) => (
                <FormField label="Diterima lab" required hint="receivedTime" error={errors.receivedTime?.message}>
                  {(a) => (
                    <DateTimeField
                      {...a}
                      ref={field.ref}
                      value={field.value}
                      onChange={(v) => {
                        field.onChange(v);
                        revalidate("collectedTime");
                      }}
                      onBlur={field.onBlur}
                      className="@md/form:max-w-80"
                    />
                  )}
                </FormField>
              )}
            />
            <Controller
              control={control}
              name="collectionSet"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch
                    id={collectionSwitchId}
                    ref={field.ref}
                    size="sm"
                    checked={field.value}
                    onBlur={field.onBlur}
                    onCheckedChange={(on) => {
                      field.onChange(on);
                      // Mulai dari waktu diterima agar tidak memilih dari kosong.
                      if (on && !getValues("collectedTime")) setValue("collectedTime", getValues("receivedTime"));
                      revalidate("collectedTime", "methodCode", "methodDisplay");
                    }}
                  />
                  <Label htmlFor={collectionSwitchId} className="text-xs font-normal">
                    Catat data pengambilan <span className="text-muted-foreground">(collection)</span>
                  </Label>
                </div>
              )}
            />
            {/* Tetap dipasang (hanya disembunyikan) → urutan fokus galat = urutan tampilan. */}
            <div hidden={!collectionSet} className="space-y-3 rounded-lg bg-muted/40 p-3 dark:bg-input/20">
              <Controller
                control={control}
                name="collectedTime"
                render={({ field }) => (
                  <FormField
                    label="Waktu ambil"
                    required
                    hint="collectedDateTime — tidak setelah waktu diterima"
                    error={errors.collectedTime?.message}
                  >
                    {(a) => (
                      <DateTimeField
                        {...a}
                        ref={field.ref}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        className="@md/form:max-w-80"
                      />
                    )}
                  </FormField>
                )}
              />
              <FormField label="Metode" hint="method · SNOMED CT">
                {(a) => (
                  <ChoiceField {...a} variant="pills" options={METHOD_OPTIONS} value={methodValue} onChange={applyMethod} />
                )}
              </FormField>
              <div hidden={methodValue !== CUSTOM} className="grid gap-3 @md/form:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]">
                <FormField label="Kode metode" hint="6–18 digit" error={errors.methodCode?.message}>
                  {(a) => (
                    <Input
                      {...a}
                      {...ID_INPUT}
                      {...register("methodCode")}
                      inputMode="numeric"
                      placeholder="Kode SNOMED CT"
                      className={MONO}
                    />
                  )}
                </FormField>
                <FormField label="Nama metode" error={errors.methodDisplay?.message}>
                  {(a) => <Input {...a} {...register("methodDisplay")} autoComplete="off" placeholder="mis. Urine specimen collection" />}
                </FormField>
              </div>
              <Controller
                control={control}
                name="fasting"
                render={({ field }) => (
                  <FormField
                    label="Status puasa"
                    hint={fasting ? `HL7 v2-0916 ${fasting}` : "Penting untuk gula darah & lipid"}
                    error={errors.fasting?.message}
                  >
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        variant="pills"
                        options={FASTING_CHOICES}
                        value={field.value || NONE}
                        onChange={(v) => field.onChange(v === NONE ? "" : v)}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
              <div className="grid gap-3 @md/form:grid-cols-2">
                <FormField label="Pengambil" hint="Opsional — nakes" error={errors.collectorId?.message}>
                  {(a) => <RefInput {...a} prefix="Practitioner/" {...register("collectorId")} placeholder="ID IHS nakes" />}
                </FormField>
                <FormField label="Nama pengambil" hint="Opsional" error={errors.collectorDisplay?.message}>
                  {(a) => <Input {...a} {...register("collectorDisplay")} autoComplete="off" placeholder="Nama nakes" />}
                </FormField>
              </div>
              <p className="text-xs text-muted-foreground">
                Organisasi pengambil (ekstensi CollectorOrganization) diisi otomatis dengan RS ini
                {ORG_ID ? (
                  <>
                    {" "}
                    — <code className="font-mono text-[11px]">Organization/{ORG_ID}</code>.
                  </>
                ) : (
                  " bila ID organisasi sudah diatur."
                )}
              </p>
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
            <FormField
              label="ServiceRequest"
              required
              hint="Permintaan lab yang sudah terkirim — UUID dari Satu Sehat"
              error={errors.requestId?.message}
            >
              {(a) => (
                <RefInput {...a} prefix="ServiceRequest/" {...register("requestId")} placeholder="UUID ServiceRequest" />
              )}
            </FormField>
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
                  placeholder="mis. Sampel sedikit hemolisis"
                  className="max-h-48 min-h-16"
                />
              )}
            </FormField>
          </FormSection>

          <SpecimenDigest digest={formDigest} />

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
          <SpecimenDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "Specimen", … }'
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

export default function SpecimenForm({ method, onSubmit, loading, autofillRaw }: ResourceFormProps<SpecimenPayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: SpecimenPayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
