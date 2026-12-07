"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LockIcon, PencilLineIcon, PlusIcon, Trash2Icon, WandSparklesIcon } from "lucide-react";
import { Controller, useFieldArray, useForm, useWatch, type FieldErrors, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  serviceRequestFormSchema,
  serviceRequestGetSchema,
  type EkgVariant,
  type PerformerType,
  type ServiceRequestFormValues,
  type ServiceRequestGetValues,
  type SrIntent,
  type SrKind,
  type SrModality,
  type SrPriority,
  type SrStatus,
} from "@/app/lib/schemas/service-request.schema";
import type { ServiceRequestPayload } from "@/app/lib/types/fhir";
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
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ServiceRequestDigest, digestServiceRequest, useServiceRequestDigest } from "./ServiceRequestDigest";
import {
  ACSN_TYPE,
  AE_TITLE_SYSTEM,
  CUSTOM_TEMPLATE,
  DEFAULT_PLAN,
  DICOM_SYSTEM,
  EKG_CODE,
  EKG_VARIANT_META,
  ICD10_SYSTEM,
  IDENTIFIER_TYPE_SYSTEM,
  INTENT_HINT,
  INTENT_OPTIONS,
  KPTL_SYSTEM,
  LOINC_SYSTEM,
  MODALITY_META,
  ORG_ID,
  PERFORMER_TYPE_OPTIONS,
  PRIORITY_OPTIONS,
  SNOMED_SYSTEM,
  SR_KIND_META,
  STATUS_HINT,
  STATUS_OPTIONS,
  acsnSystem,
  ekgVariantOf,
  kindMeta,
  modalityMeaning,
  requestIdSystem,
  systemLabel,
  templatesOf,
  type SrKindMeta,
} from "./service-request-options";

const ENDPOINT = "/ServiceRequest";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const NOTE_MAX = 1000;
const MAX_PERFORMERS = 4;
const MONO = "font-mono text-xs md:text-xs";

/** No. permintaan dari jam dinding WITA, mis. LAB2612071530 (+2 angka acak bila diminta). */
function generateRequestNo(prefix: string, random = false): string {
  const digits = nowWallClock().replace(/\D/g, "").slice(2);
  return `${prefix}${digits}${random ? String(Math.floor(Math.random() * 100)).padStart(2, "0") : ""}`;
}

/**
 * Contoh payload — order lab "Darah rutin" persis bentuk kiriman SIMGOS
 * (sudah diterima Satu Sehat). Ganti referensinya sebelum kirim.
 */
const EXAMPLE_SERVICE_REQUEST = JSON.stringify(
  {
    resourceType: "ServiceRequest",
    identifier: [{ system: requestIdSystem(ORG_ID), value: "LAB2612071000", use: "official" }],
    status: "active",
    intent: "original-order",
    priority: "routine",
    category: [{ coding: [{ system: SNOMED_SYSTEM, code: "108252007", display: "Laboratory procedure" }] }],
    code: {
      coding: [{ system: LOINC_SYSTEM, code: "58410-2", display: "CBC panel - Blood by Automated count" }],
      text: "DARAH RUTIN (RS)",
    },
    subject: { reference: "Patient/PXXXXXXXXXX", display: "Nama pasien" },
    encounter: { reference: "Encounter/ENCOUNTER_UUID" },
    occurrenceDateTime: "2026-12-07T10:20:00+08:00",
    authoredOn: "2026-12-07T10:00:00+08:00",
    requester: { reference: "Practitioner/NXXXXXXXXX", display: "Nama dokter peminta" },
    performer: [{ reference: "Practitioner/NXXXXXXXXX", display: "Nama analis" }],
    reasonCode: [{ text: "Demam 3 hari" }],
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902), BUKAN resource ServiceRequest. */
const EXAMPLE_PATCH = JSON.stringify([{ op: "replace", path: "/status", value: "revoked" }], null, 2);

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
  } = useForm<ServiceRequestGetValues>({
    resolver: yupResolver(serviceRequestGetSchema) as unknown as Resolver<ServiceRequestGetValues>,
    defaultValues: { serviceRequestId: "", patientId: "", encounterId: "" },
  });

  const onValid = (data: ServiceRequestGetValues) => {
    if (!data.serviceRequestId && !data.patientId && !data.encounterId) {
      setError("serviceRequestId", { message: "Isi ID ServiceRequest, atau cari dengan pasien / kunjungan" });
      setFocus("serviceRequestId");
      return;
    }
    // ID diisi → ambil satu permintaan; parameter lain tidak berlaku.
    if (data.serviceRequestId) {
      onSubmit({ resourceId: data.serviceRequestId });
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
    <search aria-label="Cari ServiceRequest" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu permintaan, atau cari semua permintaan milik pasien atau kunjungan."
        >
          <FormField
            label="ID ServiceRequest"
            hint="Opsional — bila diisi, parameter lain diabaikan"
            error={errors.serviceRequestId?.message}
          >
            {(a) => (
              <Input
                {...a}
                {...ID_INPUT}
                {...register("serviceRequestId")}
                placeholder="UUID ServiceRequest"
                className={MONO}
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

const KIND_OPTIONS: readonly ChoiceOption<SrKind>[] = SR_KIND_META.map((k) => ({
  value: k.value,
  label: k.label,
  icon: k.icon,
}));
const STATUS_CHOICES: readonly ChoiceOption<SrStatus>[] = STATUS_OPTIONS;
const PRIORITY_CHOICES: readonly ChoiceOption<SrPriority>[] = PRIORITY_OPTIONS;
const INTENT_CHOICES: readonly ChoiceOption<SrIntent>[] = INTENT_OPTIONS;
const EKG_CHOICES: readonly ChoiceOption<EkgVariant>[] = EKG_VARIANT_META.map((v) => ({ value: v.value, label: v.label }));
const MODALITY_CHOICES: readonly ChoiceOption<SrModality>[] = MODALITY_META.map((m) => ({ value: m.value, label: m.value }));
const PERFORMER_CHOICES: readonly ChoiceOption<PerformerType>[] = PERFORMER_TYPE_OPTIONS;

type Values = Partial<ServiceRequestFormValues>;

const blankPerformer = (type: PerformerType = "Practitioner") => ({ type, id: "", display: "" });

/**
 * Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai juga
 * untuk ringkasan langsung) — validasi tetap di skema sebelum kirim.
 */
function buildPayload(data: Values, method: HttpMethod): ServiceRequestPayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const kind = data.kind ?? "lab";
  const meta = kindMeta(kind);
  const isRad = kind === "radiologi";
  const id = t(data.serviceRequestId);
  const requestNo = t(data.identifierValue);
  const acsn = isRad ? t(data.acsnValue) : "";
  const patient = t(data.subjectPatientId);
  const patientName = t(data.subjectDisplay);
  const encounter = t(data.encounterId);
  const requester = t(data.requesterId);
  const requesterName = t(data.requesterDisplay);
  const occurrence = wallClockToIso(data.occurrence);
  const authoredOn = wallClockToIso(data.authoredOn);
  const reasonCode = t(data.reasonCode);
  const reasonText = t(data.reasonText);
  const note = t(data.note);

  const identifier = [
    ...(requestNo ? [{ system: requestIdSystem(ORG_ID), value: requestNo, use: "official" as const }] : []),
    ...(acsn
      ? [
          {
            use: "usual" as const,
            type: { coding: [{ system: IDENTIFIER_TYPE_SYSTEM, code: ACSN_TYPE }] },
            system: acsnSystem(ORG_ID),
            value: acsn,
          },
        ]
      : []),
  ];

  let code: ServiceRequestPayload["code"];
  if (kind === "lab" || isRad) {
    const kptl = isRad ? t(data.kptlCode) : "";
    const text = t(data.codeText);
    code = {
      coding: [
        { system: LOINC_SYSTEM, code: t(data.codeValue), display: t(data.codeDisplay) },
        ...(kptl ? [{ system: KPTL_SYSTEM, code: kptl, display: t(data.kptlDisplay) }] : []),
      ],
      ...(text ? { text } : {}),
    };
  } else if (kind === "ekg") {
    const variant = ekgVariantOf(data.ekgVariant) ?? EKG_VARIANT_META[0];
    code = { coding: [EKG_CODE, variant.kptl] };
  } else {
    const fixed = meta.fixedCode ?? EKG_CODE;
    code = { coding: [fixed], ...(kind === "spri" ? { text: fixed.display } : {}) };
  }

  const modality = isRad ? t(data.modalityCode) : "";
  const aeTitle = isRad ? t(data.aeTitle) : "";
  const plan = kind === "spri" ? t(data.planText) : "";
  const orderDetail = [
    ...(modality ? [{ coding: [{ system: DICOM_SYSTEM, code: modality }], text: `Modality Code: ${modality}` }] : []),
    ...(aeTitle ? [{ coding: [{ system: AE_TITLE_SYSTEM, display: aeTitle }] }] : []),
    ...(plan ? [{ text: plan }] : []),
  ];

  const performer = (data.performers ?? [])
    .filter((p) => t(p?.id))
    .map((p) => ({ reference: `${p.type ?? "Practitioner"}/${t(p.id)}`, ...(t(p.display) ? { display: t(p.display) } : {}) }));
  const location = kind === "kontrol" ? t(data.locationId) : "";
  const locationName = t(data.locationDisplay);
  const instruction = kind === "kontrol" ? t(data.patientInstruction) : "";
  const condition = kind === "spri" ? t(data.conditionId) : "";
  const site = isRad ? t(data.bodySiteCode) : "";

  return {
    resourceType: "ServiceRequest",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    ...(identifier.length ? { identifier } : {}),
    status: data.status ?? "active",
    intent: data.intent ?? meta.intent,
    ...(data.priority ? { priority: data.priority } : {}),
    category: [{ coding: [meta.category] }],
    code,
    ...(orderDetail.length ? { orderDetail } : {}),
    subject: { reference: patient ? `Patient/${patient}` : "", ...(patientName ? { display: patientName } : {}) },
    ...(encounter ? { encounter: { reference: `Encounter/${encounter}` } } : {}),
    ...(occurrence ? (kind === "spri" ? { occurrencePeriod: { start: occurrence } } : { occurrenceDateTime: occurrence }) : {}),
    ...(authoredOn ? { authoredOn } : {}),
    ...(requester
      ? { requester: { reference: `Practitioner/${requester}`, ...(requesterName ? { display: requesterName } : {}) } }
      : {}),
    ...(performer.length ? { performer } : {}),
    ...(location
      ? { locationReference: [{ reference: `Location/${location}`, ...(locationName ? { display: locationName } : {}) }] }
      : {}),
    ...(reasonCode || reasonText
      ? {
          reasonCode: [
            {
              ...(reasonCode ? { coding: [{ system: ICD10_SYSTEM, code: reasonCode, display: t(data.reasonDisplay) }] } : {}),
              ...(reasonText ? { text: reasonText } : {}),
            },
          ],
        }
      : {}),
    ...(condition ? { reasonReference: [{ reference: `Condition/${condition}` }] } : {}),
    ...(site ? { bodySite: [{ coding: [{ system: SNOMED_SYSTEM, code: site, display: t(data.bodySiteDisplay) }] }] } : {}),
    ...(note ? { note: [{ text: note }] } : {}),
    ...(instruction ? { patientInstruction: instruction } : {}),
  };
}

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: ServiceRequestPayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_SERVICE_REQUEST);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  // "Isi sendiri" dipilih tanpa kode → tetap tampak terpilih.
  const [customMode, setCustomMode] = useState(false);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);
  const addPerformerRef = useRef<HTMLButtonElement>(null);

  const rawDigest = useServiceRequestDigest(mode === "raw" && !isPatch ? rawJson : "");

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

  const firstLab = templatesOf("lab")[0];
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
  } = useForm<ServiceRequestFormValues>({
    resolver: yupResolver(serviceRequestFormSchema) as unknown as Resolver<ServiceRequestFormValues>,
    defaultValues: {
      serviceRequestId: "",
      kind: "lab",
      identifierValue: generateRequestNo("LAB"),
      acsnValue: "",
      status: "active",
      intent: "original-order",
      priority: "routine",
      codeValue: firstLab.code,
      codeDisplay: firstLab.display,
      codeText: firstLab.text,
      kptlCode: "",
      kptlDisplay: "",
      ekgVariant: "dewasa",
      modalityCode: "",
      aeTitle: "",
      bodySiteCode: "",
      bodySiteDisplay: "",
      authoredOn: nowWallClock(),
      occurrence: nowWallClock(),
      subjectPatientId: "",
      subjectDisplay: "",
      encounterId: "",
      requesterId: "",
      requesterDisplay: "",
      performers: [blankPerformer()],
      locationId: "",
      locationDisplay: "",
      patientInstruction: "",
      planText: "",
      conditionId: "",
      reasonCode: "",
      reasonDisplay: "",
      reasonText: "",
      note: "",
    },
  });
  const {
    fields: performerFields,
    append: appendPerformer,
    remove: removePerformer,
    replace: replacePerformers,
  } = useFieldArray({ control, name: "performers" });

  const watched = useWatch({ control }) as Values;
  const { kind = "lab", codeValue, status, intent, modalityCode, ekgVariant, note } = watched;
  const meta = kindMeta(kind);
  const isRad = kind === "radiologi";
  const hasTemplates = kind === "lab" || isRad;
  const templates = templatesOf(kind);
  const activeTemplate = templates.find((tp) => tp.code === (codeValue ?? "").trim());
  const templateValue = activeTemplate?.key ?? (customMode || (codeValue ?? "").trim() ? CUSTOM_TEMPLATE : "");
  const templateOptions: readonly ChoiceOption[] = useMemo(
    () => [
      ...templatesOf(kind).map((tp) => ({ value: tp.key, label: tp.label })),
      { value: CUSTOM_TEMPLATE, label: "Isi sendiri", icon: PencilLineIcon },
    ],
    [kind],
  );
  const formDigest = useMemo(
    () =>
      mode === "form" ? digestServiceRequest(buildPayload(watched, method) as unknown as Record<string, unknown>) : null,
    [mode, watched, method],
  );

  const revalidate = (...names: (keyof ServiceRequestFormValues)[]) => {
    if (submitCount > 0) void trigger(names);
  };

  /**
   * Ganti jenis: hanya isian kode (+ intent bawaan) yang berganti; isian lain
   * tetap. SPRI memakai Organization RS sebagai pelaksana bila belum diisi.
   */
  const applyKind = (next: SrKind) => {
    const prev = getValues("kind");
    if (next === prev) return;
    const opts = { shouldDirty: true } as const;
    const nextMeta = kindMeta(next);
    const first = templatesOf(next)[0];
    setValue("kind", next, opts);
    setValue("intent", nextMeta.intent, opts);
    setCustomMode(false);
    setValue("codeValue", first?.code ?? "", opts);
    setValue("codeDisplay", first?.display ?? "", opts);
    setValue("codeText", first?.text ?? "", opts);
    setValue("kptlCode", "", opts);
    setValue("kptlDisplay", "", opts);
    setValue("modalityCode", next === "radiologi" ? (first?.modality ?? "US") : "", opts);
    if (next === "radiologi" && !getValues("acsnValue").trim()) setValue("acsnValue", generateRequestNo("", true), opts);
    if (next === "spri" && !getValues("planText").trim()) setValue("planText", DEFAULT_PLAN, opts);

    // No. permintaan buatan form ikut berganti awalan (LAB… → RAD…).
    const no = getValues("identifierValue").trim();
    const prevPrefix = kindMeta(prev).prefix;
    if (!no) setValue("identifierValue", generateRequestNo(nextMeta.prefix), opts);
    else if (no.startsWith(prevPrefix)) setValue("identifierValue", nextMeta.prefix + no.slice(prevPrefix.length), opts);

    const performers = getValues("performers");
    const blank = performers.every((p) => !p.id.trim());
    const isOrgDefault =
      performers.length === 1 && performers[0].type === "Organization" && performers[0].id.trim() === ORG_ID;
    if (next === "spri" && blank) replacePerformers([{ type: "Organization", id: ORG_ID, display: "" }]);
    else if (prev === "spri" && isOrgDefault) replacePerformers([blankPerformer()]);
    revalidate("codeValue", "codeDisplay", "acsnValue", "modalityCode", "planText", "occurrence", "performers");
  };

  const applyTemplate = (key: string) => {
    const opts = { shouldDirty: true } as const;
    if (key === CUSTOM_TEMPLATE) {
      setCustomMode(true);
      setValue("codeValue", "", opts);
      setValue("codeDisplay", "", opts);
      setValue("codeText", "", opts);
      revalidate("codeValue", "codeDisplay");
      return;
    }
    const tp = templatesOf(getValues("kind")).find((x) => x.key === key);
    if (!tp) return;
    setCustomMode(false);
    setValue("codeValue", tp.code, opts);
    setValue("codeDisplay", tp.display, opts);
    setValue("codeText", tp.text, opts);
    if (tp.modality) setValue("modalityCode", tp.modality, opts);
    revalidate("codeValue", "codeDisplay", "modalityCode");
  };

  const onValidForm = (data: ServiceRequestFormValues) => {
    if (method === "PUT" && !data.serviceRequestId) {
      setError("serviceRequestId", { message: "ID ServiceRequest wajib untuk PUT" });
      setFocus("serviceRequestId");
      return;
    }
    onSubmit({
      payload: buildPayload(data, method),
      resourceId: method === "PUT" ? data.serviceRequestId : undefined,
    });
  };

  // Galat daftar pelaksana tanpa kolom → fokus ke "Tambah pelaksana".
  const onInvalidForm = (errs: FieldErrors<ServiceRequestFormValues>) => {
    const keys = Object.keys(errs);
    if (keys.length === 1 && keys[0] === "performers" && !Array.isArray(errs.performers)) {
      addPerformerRef.current?.focus();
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
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "ServiceRequest") {
      error = 'Payload harus berupa objek dengan "resourceType": "ServiceRequest". Untuk JSON Patch, pilih metode PATCH.';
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
      setRawIdError(`ID ServiceRequest wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as ServiceRequestPayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;
  const noteLength = (note ?? "").length;
  const performerListError =
    errors.performers && !Array.isArray(errors.performers)
      ? (errors.performers.root?.message ?? (errors.performers as { message?: string }).message)
      : undefined;

  const idField = (
    <FormField
      label="ID ServiceRequest"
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
          placeholder="UUID ServiceRequest"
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
          menjadi <code className="font-mono text-[11px]">revoked</code> untuk membatalkan permintaan.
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
          placeholder='[{ "op": "replace", "path": "/status", "value": "revoked" }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status, /priority, atau /note/0/text."
        />
        <SubmitBar method={method} endpoint={endpoint} loading={loading} />
      </form>
    );
  }

  const numberButton = (onClick: () => void, label: string) => (
    <InputGroupAddon align="inline-end">
      <InputGroupButton size="xs" onClick={onClick} aria-label={label}>
        <WandSparklesIcon aria-hidden data-icon="inline-start" />
        Buat nomor
      </InputGroupButton>
    </InputGroupAddon>
  );

  return (
    <div className="space-y-4">
      <PayloadModeToggle value={mode} onChange={setMode} />

      {mode === "form" ? (
        <form onSubmit={handleSubmit(onValidForm, onInvalidForm)} noValidate className="@container/form space-y-5">
          {method === "PUT" && (
            <FormSection title="Identifikasi">
              <FormField label="ID ServiceRequest" required hint={UUID_HINT} error={errors.serviceRequestId?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("serviceRequestId")}
                    placeholder="UUID ServiceRequest"
                    className={MONO}
                  />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Jenis permintaan"
            description="Jenis menentukan kategori, kode, dan isian yang tampil — sama dengan yang dikirim SIMGOS. Ganti jenis hanya mengganti kode; isian lain tetap."
          >
            <Controller
              control={control}
              name="kind"
              render={({ field }) => (
                <FormField label="Jenis" required hint={meta.hint} error={errors.kind?.message}>
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={KIND_OPTIONS}
                      value={field.value}
                      onChange={applyKind}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
          </FormSection>

          <FormSection
            title="Permintaan"
            description={
              <>
                Kategori otomatis:{" "}
                <span className="font-mono text-[11px] text-foreground">
                  {systemLabel(meta.category.system)} {meta.category.code}
                </span>{" "}
                · {meta.category.display}
              </>
            }
          >
            {/* Tetap dipasang (hanya disembunyikan) → urutan fokus galat = urutan tampilan. */}
            <div hidden={!hasTemplates} className="space-y-3">
              <FormField label="Templat cepat" hint={isRad ? "Mengisi kode LOINC dan modalitas" : "Kode LOINC tersering di SIMGOS"}>
                {(a) => (
                  <ChoiceField {...a} variant="pills" options={templateOptions} value={templateValue} onChange={applyTemplate} />
                )}
              </FormField>
              <div className="grid gap-3 @md/form:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
                <FormField label="Kode LOINC" required hint="mis. 58410-2" error={errors.codeValue?.message}>
                  {(a) => <Input {...a} {...ID_INPUT} {...register("codeValue")} placeholder="Kode" className={MONO} />}
                </FormField>
                <FormField
                  label="Nama pemeriksaan"
                  required
                  hint="Display resmi LOINC, bahasa Inggris"
                  error={errors.codeDisplay?.message}
                >
                  {(a) => <Input {...a} {...register("codeDisplay")} autoComplete="off" placeholder="mis. CBC panel - Blood" />}
                </FormField>
              </div>
              <FormField label="Nama lokal" hint="Opsional · code.text, mis. DARAH RUTIN (RS)" error={errors.codeText?.message}>
                {(a) => <Input {...a} {...register("codeText")} autoComplete="off" placeholder="Nama di SIMGOS" />}
              </FormField>

              <div hidden={!isRad} className="space-y-3">
                <div className="grid gap-3 @md/form:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
                  <FormField label="KPTL" hint="Opsional, mis. 13396.PC002" error={errors.kptlCode?.message}>
                    {(a) => <Input {...a} {...ID_INPUT} {...register("kptlCode")} placeholder="Kode" className={MONO} />}
                  </FormField>
                  <FormField label="Nama KPTL" hint="Tarif tindakan Kemenkes" error={errors.kptlDisplay?.message}>
                    {(a) => <Input {...a} {...register("kptlDisplay")} autoComplete="off" placeholder="Nama tindakan KPTL" />}
                  </FormField>
                </div>
                <Controller
                  control={control}
                  name="modalityCode"
                  render={({ field }) => (
                    <FormField
                      label="Modalitas"
                      required
                      hint={modalityMeaning(modalityCode) ?? "Kode DICOM alat"}
                      error={errors.modalityCode?.message}
                    >
                      {(a) => (
                        <ChoiceField
                          {...a}
                          ref={field.ref}
                          variant="pills"
                          options={MODALITY_CHOICES}
                          value={field.value}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                        />
                      )}
                    </FormField>
                  )}
                />
                <div className="grid gap-3 @md/form:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_minmax(0,1fr)]">
                  <FormField label="AE title" hint="Opsional, mis. US0001" error={errors.aeTitle?.message}>
                    {(a) => <Input {...a} {...ID_INPUT} {...register("aeTitle")} placeholder="AE title" className={MONO} />}
                  </FormField>
                  <FormField label="Lokasi · SNOMED" hint="Opsional, 6–18 digit" error={errors.bodySiteCode?.message}>
                    {(a) => (
                      <Input {...a} {...ID_INPUT} {...register("bodySiteCode")} inputMode="numeric" placeholder="Kode" className={MONO} />
                    )}
                  </FormField>
                  <FormField label="Lokasi tubuh" hint="bodySite" error={errors.bodySiteDisplay?.message}>
                    {(a) => <Input {...a} {...register("bodySiteDisplay")} autoComplete="off" placeholder="mis. Abdomen" />}
                  </FormField>
                </div>
              </div>
            </div>

            {!hasTemplates && <FixedCode meta={meta} ekgVariant={ekgVariant} />}

            <div hidden={kind !== "ekg"}>
              <Controller
                control={control}
                name="ekgVariant"
                render={({ field }) => (
                  <FormField
                    label="Kelompok usia"
                    required
                    hint="Menentukan kode KPTL perekaman EKG"
                    error={errors.ekgVariant?.message}
                    className="@md/form:max-w-sm"
                  >
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        options={EKG_CHOICES}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
            </div>

            <div hidden={kind !== "spri"}>
              <FormField
                label="Rencana tindakan"
                required
                hint={`orderDetail — tersering di SIMGOS: “${DEFAULT_PLAN}”`}
                error={errors.planText?.message}
              >
                {(a) => <Input {...a} {...register("planText")} autoComplete="off" placeholder={DEFAULT_PLAN} />}
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Nomor & status">
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField
                label="No. permintaan"
                required
                hint="identifier — nomor unik di fasilitas"
                error={errors.identifierValue?.message}
              >
                {(a) => (
                  <InputGroup>
                    <InputGroupInput
                      {...a}
                      {...ID_INPUT}
                      {...register("identifierValue")}
                      placeholder={`mis. ${meta.prefix}2612071530`}
                      className={MONO}
                    />
                    {numberButton(() => {
                      setValue("identifierValue", generateRequestNo(meta.prefix, true), { shouldDirty: true });
                      revalidate("identifierValue");
                    }, "Buat No. permintaan")}
                  </InputGroup>
                )}
              </FormField>
              <div hidden={!isRad}>
                <FormField
                  label="ACSN"
                  required
                  hint="Nomor akses radiologi — dipakai DICOM router menautkan ImagingStudy"
                  error={errors.acsnValue?.message}
                >
                  {(a) => (
                    <InputGroup>
                      <InputGroupInput {...a} {...ID_INPUT} {...register("acsnValue")} placeholder="Nomor ACSN" className={MONO} />
                      {numberButton(() => {
                        setValue("acsnValue", generateRequestNo("", true), { shouldDirty: true });
                        revalidate("acsnValue");
                      }, "Buat nomor ACSN")}
                    </InputGroup>
                  )}
                </FormField>
              </div>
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
            <div className="grid gap-3 @2xl/form:grid-cols-2">
              <Controller
                control={control}
                name="priority"
                render={({ field }) => (
                  <FormField label="Prioritas" required error={errors.priority?.message}>
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        variant="pills"
                        options={PRIORITY_CHOICES}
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
                  <FormField
                    label="Intent"
                    required
                    hint={intent ? INTENT_HINT[intent] : undefined}
                    error={errors.intent?.message}
                  >
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        variant="pills"
                        options={INTENT_CHOICES}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
            </div>
          </FormSection>

          <FormSection title="Waktu" description="Jam dalam WITA — dikirim dengan zona +08:00.">
            <div className="grid gap-3 @md/form:grid-cols-2">
              <Controller
                control={control}
                name="authoredOn"
                render={({ field }) => (
                  <FormField label="Waktu order" required hint="authoredOn" error={errors.authoredOn?.message}>
                    {(a) => (
                      <DateTimeField
                        {...a}
                        ref={field.ref}
                        value={field.value}
                        onChange={(v) => {
                          field.onChange(v);
                          revalidate("occurrence");
                        }}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
              <Controller
                control={control}
                name="occurrence"
                render={({ field }) => (
                  <FormField
                    label={meta.occurrenceLabel}
                    required
                    hint={meta.occurrenceHint}
                    error={errors.occurrence?.message}
                  >
                    {(a) => (
                      <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                    )}
                  </FormField>
                )}
              />
            </div>
          </FormSection>

          <FormSection
            title="Referensi"
            description="Peminta dan pelaksana wajib — dua alasan penolakan terbanyak di log kiriman."
          >
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Pasien" required error={errors.subjectPatientId?.message}>
                {(a) => <RefInput {...a} prefix="Patient/" {...register("subjectPatientId")} placeholder="ID IHS pasien" />}
              </FormField>
              <FormField label="Nama pasien" hint="Opsional" error={errors.subjectDisplay?.message}>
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
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Peminta" required hint="requester — dokter yang meminta" error={errors.requesterId?.message}>
                {(a) => <RefInput {...a} prefix="Practitioner/" {...register("requesterId")} placeholder="ID IHS dokter" />}
              </FormField>
              <FormField label="Nama peminta" hint="Opsional" error={errors.requesterDisplay?.message}>
                {(a) => <Input {...a} {...register("requesterDisplay")} autoComplete="off" placeholder="Nama dokter" />}
              </FormField>
            </div>

            <fieldset className="space-y-2">
              <legend className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
                <span>
                  Pelaksana <span className="text-destructive">*</span>
                </span>
                <span className="text-xs font-normal text-muted-foreground">
                  performer — minimal satu, wajib di Satu Sehat (Rule 10377)
                </span>
              </legend>
              <ol aria-label="Daftar pelaksana" className="space-y-2">
                {performerFields.map((f, index) => {
                  const err = Array.isArray(errors.performers) ? errors.performers[index] : undefined;
                  const type = watched.performers?.[index]?.type ?? "Practitioner";
                  return (
                    <li
                      key={f.id}
                      role="group"
                      aria-label={`Pelaksana ${index + 1}`}
                      className="space-y-3 rounded-lg bg-muted/40 p-3 dark:bg-input/15"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-xs font-medium">
                          <span
                            aria-hidden
                            className="inline-flex size-5 items-center justify-center rounded-md bg-primary/10 font-mono text-[11px] text-primary tabular-nums"
                          >
                            {index + 1}
                          </span>
                          {index === 0 ? "Pelaksana utama" : `Pelaksana ${index + 1}`}
                        </span>
                        {performerFields.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Hapus pelaksana ${index + 1}`}
                            onClick={() => {
                              removePerformer(index);
                              window.setTimeout(() => setFocus(`performers.${Math.max(0, index - 1)}.id`), 0);
                              revalidate("performers");
                            }}
                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2Icon aria-hidden />
                          </Button>
                        )}
                      </div>
                      <div className="grid gap-3 @md/form:grid-cols-2 @3xl/form:grid-cols-[13rem_minmax(0,1fr)_minmax(0,1fr)]">
                        <Controller
                          control={control}
                          name={`performers.${index}.type`}
                          render={({ field }) => (
                            <FormField
                              label="Tipe"
                              required
                              error={err?.type?.message}
                              className="@md/form:col-span-2 @md/form:max-w-64 @3xl/form:col-span-1"
                            >
                              {(a) => (
                                <ChoiceField
                                  {...a}
                                  ref={field.ref}
                                  options={PERFORMER_CHOICES}
                                  value={field.value}
                                  onChange={field.onChange}
                                  onBlur={field.onBlur}
                                />
                              )}
                            </FormField>
                          )}
                        />
                        <FormField label="ID" required error={err?.id?.message}>
                          {(a) => (
                            <RefInput
                              {...a}
                              prefix={`${type}/`}
                              {...register(`performers.${index}.id`)}
                              placeholder={type === "Organization" ? "ID Organization" : "ID IHS nakes"}
                              className="bg-card dark:bg-input/30"
                            />
                          )}
                        </FormField>
                        <FormField label="Nama" hint="Opsional" error={err?.display?.message}>
                          {(a) => (
                            <Input
                              {...a}
                              {...register(`performers.${index}.display`)}
                              autoComplete="off"
                              placeholder={type === "Organization" ? "Nama fasilitas" : "Nama nakes"}
                              className="bg-card dark:bg-input/30"
                            />
                          )}
                        </FormField>
                      </div>
                    </li>
                  );
                })}
              </ol>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Button
                  ref={addPerformerRef}
                  type="button"
                  variant="secondary"
                  size="xs"
                  aria-disabled={performerFields.length >= MAX_PERFORMERS || undefined}
                  onClick={() => {
                    if (performerFields.length >= MAX_PERFORMERS) return;
                    appendPerformer(blankPerformer(), {
                      shouldFocus: true,
                      focusName: `performers.${performerFields.length}.id`,
                    });
                    revalidate("performers");
                  }}
                  className={cn(performerFields.length >= MAX_PERFORMERS && "cursor-not-allowed opacity-60")}
                >
                  <PlusIcon aria-hidden data-icon="inline-start" />
                  Tambah pelaksana
                </Button>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {performerFields.length}/{MAX_PERFORMERS} pelaksana
                  {kind === "lab" && " · lab: dokter penanggung jawab + analis"}
                </span>
              </div>
              {performerListError && <p className="text-xs text-destructive">{performerListError}</p>}
            </fieldset>

            <div hidden={kind !== "kontrol"} className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Lokasi kontrol" hint="Opsional · locationReference" error={errors.locationId?.message}>
                {(a) => <RefInput {...a} prefix="Location/" {...register("locationId")} placeholder="UUID Location" />}
              </FormField>
              <FormField label="Nama lokasi" hint="Opsional, mis. Poli Penyakit Dalam" error={errors.locationDisplay?.message}>
                {(a) => <Input {...a} {...register("locationDisplay")} autoComplete="off" placeholder="Nama poli / ruangan" />}
              </FormField>
            </div>
            <div hidden={kind !== "spri"}>
              <FormField
                label="Diagnosis dasar"
                hint="Opsional · reasonReference — Condition yang sudah terkirim"
                error={errors.conditionId?.message}
              >
                {(a) => <RefInput {...a} prefix="Condition/" {...register("conditionId")} placeholder="UUID Condition" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection
            title="Alasan & catatan"
            description="Opsional. Alasan boleh kode ICD-10 + nama, atau teks saja seperti order lab SIMGOS. Pakai ICD-10 WHO — kode ICD-10-CM seperti R11.9 ditolak."
          >
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,9rem)_minmax(0,1fr)]">
              <FormField label="Alasan · ICD-10" hint="mis. A01.0" error={errors.reasonCode?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("reasonCode")} placeholder="Kode" className={MONO} />}
              </FormField>
              <FormField label="Nama diagnosis" hint="reasonCode" error={errors.reasonDisplay?.message}>
                {(a) => <Input {...a} {...register("reasonDisplay")} autoComplete="off" placeholder="mis. Typhoid fever" />}
              </FormField>
            </div>
            <FormField label="Keterangan alasan" hint="Opsional · reasonCode.text" error={errors.reasonText?.message}>
              {(a) => <Input {...a} {...register("reasonText")} autoComplete="off" placeholder="mis. Demam 3 hari" />}
            </FormField>
            <div hidden={kind !== "kontrol"}>
              <FormField label="Instruksi pasien" hint="Opsional · patientInstruction" error={errors.patientInstruction?.message}>
                {(a) => (
                  <Textarea
                    {...a}
                    {...register("patientInstruction")}
                    placeholder="mis. Bawa hasil lab dan obat yang sedang diminum"
                    className="max-h-40 min-h-14"
                  />
                )}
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
                <Textarea {...a} {...register("note")} placeholder="Catatan untuk pelaksana" className="max-h-48 min-h-16" />
              )}
            </FormField>
          </FormSection>

          <ServiceRequestDigest digest={formDigest} />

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
          <ServiceRequestDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "ServiceRequest", … }'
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

/** Kode tetap untuk Kontrol, EKG, dan SPRI — ditampilkan, tidak diisi. */
function FixedCode({ meta, ekgVariant }: { meta: SrKindMeta; ekgVariant: EkgVariant | undefined }) {
  const main = meta.fixedCode ?? EKG_CODE;
  const kptl = meta.value === "ekg" ? (ekgVariantOf(ekgVariant) ?? EKG_VARIANT_META[0]).kptl : null;
  const rows = [
    ["Kode", main],
    ...(kptl ? ([["KPTL", kptl]] as const) : []),
  ] as const;
  return (
    <div role="group" aria-label="Kode permintaan" className="rounded-lg bg-muted/40 p-3 dark:bg-input/15">
      <p className="flex items-center gap-1.5 text-xs font-medium">
        <LockIcon aria-hidden className="size-3.5 text-muted-foreground" />
        Kode mengikuti SIMGOS — tidak perlu diisi
      </p>
      <dl className="mt-2 space-y-1 text-xs">
        {rows.map(([label, c]) => (
          <div key={label} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <dt className="w-10 shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0">
              <span className="font-mono text-[11px]">
                {systemLabel(c.system)} {c.code}
              </span>
              <span className="text-muted-foreground"> · {c.display}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// ─────────────────────────────────────────────
// Komponen utama
// ─────────────────────────────────────────────

export default function ServiceRequestForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: ResourceFormProps<ServiceRequestPayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: ServiceRequestPayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
