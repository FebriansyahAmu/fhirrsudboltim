"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { CalculatorIcon, CircleSlashIcon, PencilLineIcon } from "lucide-react";
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type FieldErrors,
  type FieldPath,
  type Resolver,
  type UseFormRegisterReturn,
} from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  ROUTE_NONE,
  medicationRequestFormSchema,
  medicationRequestGetSchema,
  parseDecimal,
  parsePositiveInt,
  type MedicationRequestFormValues,
  type MedicationRequestGetValues,
  type MrCategory,
  type MrCourse,
  type MrIntent,
  type MrPriority,
  type MrStatus,
  type PeriodUnit,
} from "@/app/lib/schemas/medication-request.schema";
import type { MedicationRequestPayload } from "@/app/lib/types/fhir";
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
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  MedicationRequestDigest,
  digestMedicationRequest,
  useMedicationRequestDigest,
} from "./MedicationRequestDigest";
import {
  CATEGORY_OPTIONS,
  CATEGORY_SYSTEM,
  COURSE_OPTIONS,
  COURSE_SYSTEM,
  DOSAGE_TEMPLATES,
  DOSE_RATE_SYSTEM,
  ICD10_SYSTEM,
  INTENT_OPTIONS,
  ORG_ID,
  PERIOD_OPTIONS,
  PRIORITY_OPTIONS,
  QTY_UNITS,
  ROUTE_OPTIONS,
  ROUTE_SYSTEM,
  STATUS_OPTIONS,
  UCUM,
  categoryMeta,
  courseMeta,
  intentMeta,
  prescriptionItemSystem,
  prescriptionSystem,
  priorityMeta,
  quantityText,
  routeOf,
  statusMeta,
  timingText,
  unitOf,
  type DosageTemplate,
} from "./medication-request-options";

const ENDPOINT = "/MedicationRequest";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const MONO = "font-mono text-xs md:text-xs";
/** Isian di dalam panel bertint → latar kartu agar tetap terbaca. */
const ON_TINT = "bg-card dark:bg-input/30";
const TINT_PANEL = "rounded-lg bg-muted/40 p-3 dark:bg-input/15";

/** Contoh payload — bentuk resep SIMGOS yang diterima + jadwal/dosis/jumlah. Ganti referensinya sebelum kirim. */
const EXAMPLE_MR = JSON.stringify(
  {
    resourceType: "MedicationRequest",
    identifier: [
      { system: prescriptionSystem(ORG_ID), use: "official", value: "141010301122612080001" },
      { system: prescriptionItemSystem(ORG_ID), use: "official", value: "141010301122612080001-1" },
    ],
    status: "completed",
    intent: "order",
    category: [{ coding: [{ system: CATEGORY_SYSTEM, code: "outpatient", display: "Outpatient" }] }],
    priority: "routine",
    medicationReference: {
      reference: "Medication/00000000-0000-0000-0000-000000000000",
      display: "Paracetamol 500 mg Tablet (TRIFA RAYA LABORATORIES)",
    },
    subject: { reference: "Patient/PXXXXXXXXXX", display: "Nama pasien" },
    encounter: { reference: "Encounter/00000000-0000-0000-0000-000000000000" },
    authoredOn: "2026-12-08T10:20:00+08:00",
    requester: { reference: "Practitioner/10000000000", display: "Nama dokter" },
    dosageInstruction: [
      {
        sequence: 1,
        text: "3 x 1 tablet sesudah makan",
        patientInstruction: "Diminum 3 kali sehari, 1 tablet, sesudah makan",
        timing: { repeat: { frequency: 3, period: 1, periodUnit: "d" } },
        route: { coding: [{ system: ROUTE_SYSTEM, code: "O", display: "Oral" }] },
        doseAndRate: [
          {
            type: { coding: [{ system: DOSE_RATE_SYSTEM, code: "ordered", display: "Ordered" }] },
            doseQuantity: { value: 1, unit: "TAB", system: QTY_UNITS[0].system, code: "TAB" },
          },
        ],
      },
    ],
    dispenseRequest: {
      quantity: { value: 15, unit: "TAB", system: QTY_UNITS[0].system, code: "TAB" },
      expectedSupplyDuration: { value: 5, unit: "days", system: UCUM, code: "d" },
      performer: { reference: `Organization/${ORG_ID || "ORG_ID_NOT_SET"}` },
    },
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902): batalkan resep. */
const EXAMPLE_PATCH = JSON.stringify([{ op: "replace", path: "/status", value: "cancelled" }], null, 2);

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
  } = useForm<MedicationRequestGetValues>({
    resolver: yupResolver(medicationRequestGetSchema) as unknown as Resolver<MedicationRequestGetValues>,
    defaultValues: { medicationRequestId: "", patientId: "", encounterId: "" },
  });

  const onValid = (data: MedicationRequestGetValues) => {
    if (data.medicationRequestId) {
      onSubmit({ resourceId: data.medicationRequestId });
      return;
    }
    if (!data.patientId && !data.encounterId) {
      setError("medicationRequestId", { message: "Isi ID, atau cari dengan pasien / Encounter" });
      setFocus("medicationRequestId");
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
    <search aria-label="Cari MedicationRequest" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu resep, atau cari semua resep milik pasien / kunjungan."
        >
          <FormField
            label="ID MedicationRequest"
            hint="Opsional — bila diisi, parameter lain diabaikan"
            error={errors.medicationRequestId?.message}
          >
            {(a) => (
              <Input {...a} {...ID_INPUT} {...register("medicationRequestId")} placeholder="UUID MedicationRequest" className={MONO} />
            )}
          </FormField>
          <div className="grid gap-3 @md/form:grid-cols-2">
            <FormField label="Pasien" hint="subject" error={errors.patientId?.message}>
              {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
            </FormField>
            <FormField label="Encounter" hint="encounter" error={errors.encounterId?.message}>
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

const CUSTOM_TEMPLATE = "__custom";

const TEMPLATE_CHOICES: readonly ChoiceOption[] = [
  ...DOSAGE_TEMPLATES.map((t) => ({ value: t.key, label: t.label })),
  { value: CUSTOM_TEMPLATE, label: "Isi sendiri", icon: PencilLineIcon },
];

const NO_ROUTE = "__none";
const ROUTE_CHOICES: readonly ChoiceOption[] = [
  ...ROUTE_OPTIONS.map((r) => ({ value: r.code, label: r.label })),
  { value: NO_ROUTE, label: "Tanpa rute", icon: CircleSlashIcon },
];

const NO_COURSE = "__none";
const COURSE_CHOICES: readonly ChoiceOption[] = COURSE_OPTIONS.map((c) => ({
  value: c.value || NO_COURSE,
  label: c.label,
  ...(c.value ? {} : { icon: CircleSlashIcon }),
}));

const choicesOf = <V extends string>(opts: readonly { value: V; label: string; icon?: ChoiceOption["icon"] }[]) =>
  opts.map((o) => ({ value: o.value, label: o.label, ...(o.icon ? { icon: o.icon } : {}) })) as ChoiceOption<V>[];

const STATUS_CHOICES = choicesOf<MrStatus>(STATUS_OPTIONS);
const INTENT_CHOICES = choicesOf<MrIntent>(INTENT_OPTIONS);
const CATEGORY_CHOICES = choicesOf<MrCategory>(CATEGORY_OPTIONS);
const PRIORITY_CHOICES = choicesOf<MrPriority>(PRIORITY_OPTIONS);
const PERIOD_CHOICES: readonly ChoiceOption<PeriodUnit>[] = PERIOD_OPTIONS.map((p) => ({ value: p.value, label: p.label }));
const UNIT_CHOICES: readonly ChoiceOption[] = QTY_UNITS.map((u) => ({ value: u.code, label: u.label }));

/** Nilai isian dari templat aturan pakai. */
function templateValues(t: DosageTemplate): Partial<MedicationRequestFormValues> {
  return {
    route: t.route,
    dosageText: t.text,
    patientInstruction: t.patientInstruction,
    timingSet: !!t.timing,
    frequency: t.timing ? String(t.timing.frequency) : "",
    period: t.timing ? String(t.timing.period) : "",
    periodUnit: t.timing?.unit ?? "d",
    doseSet: !!t.dose,
    doseValue: t.dose ? String(t.dose.value) : "",
    doseUnit: t.dose?.unit ?? "TAB",
    dispenseSet: !!t.dispense,
    quantityValue: t.dispense ? String(t.dispense.value) : "",
    quantityUnit: t.dispense?.unit ?? t.dose?.unit ?? "TAB",
    supplyDays: t.dispense ? String(t.dispense.days) : "",
  };
}

const FIRST = DOSAGE_TEMPLATES[0];

const baseDefaults = (): MedicationRequestFormValues => ({
  medicationRequestId: "",
  prescriptionNo: "",
  itemNo: "",
  status: "completed",
  intent: "order",
  category: "outpatient",
  priority: "routine",
  course: "",
  medicationId: "",
  medicationDisplay: "",
  patientId: "",
  patientDisplay: "",
  encounterId: "",
  requesterId: "",
  requesterDisplay: "",
  authoredOn: nowWallClock(),
  route: ROUTE_NONE,
  dosageText: "",
  patientInstruction: "",
  timingSet: false,
  frequency: "",
  period: "",
  periodUnit: "d",
  doseSet: false,
  doseValue: "",
  doseUnit: "TAB",
  dispenseSet: false,
  quantityValue: "",
  quantityUnit: "TAB",
  supplyDays: "",
  reasonSet: false,
  reasonCode: "",
  reasonDisplay: "",
  ...templateValues(FIRST),
});

type Values = Partial<MedicationRequestFormValues>;

function quantityPayload(value: number | null, code: string | undefined) {
  const u = unitOf(code);
  return { ...(value !== null ? { value } : {}), unit: u?.code ?? code ?? "", system: u?.system ?? "", code: u?.code ?? code ?? "" };
}

/** Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai ringkasan langsung). */
function buildPayload(data: Values, method: HttpMethod): MedicationRequestPayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.medicationRequestId);
  const rx = t(data.prescriptionNo);
  const item = t(data.itemNo);
  const med = t(data.medicationId);
  const patient = t(data.patientId);
  const requester = t(data.requesterId);
  const encounter = t(data.encounterId);
  const category = categoryMeta(data.category);
  const course = courseMeta(data.course);
  const route = routeOf(data.route);
  const text = t(data.dosageText);
  const instruction = t(data.patientInstruction);
  const frequency = parsePositiveInt(data.frequency);
  const period = parsePositiveInt(data.period);
  const dose = parseDecimal(data.doseValue);
  const qty = parseDecimal(data.quantityValue);
  const days = parsePositiveInt(data.supplyDays);
  const reasonCode = t(data.reasonCode).toUpperCase();

  const identifier = [
    rx && { system: prescriptionSystem(ORG_ID), use: "official", value: rx },
    item && { system: prescriptionItemSystem(ORG_ID), use: "official", value: item },
  ].filter(Boolean) as { system: string; use: string; value: string }[];

  return {
    resourceType: "MedicationRequest",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    ...(identifier.length > 0 ? { identifier } : {}),
    status: data.status ?? "completed",
    intent: data.intent ?? "order",
    ...(category ? { category: [{ coding: [{ system: CATEGORY_SYSTEM, code: category.value, display: category.display }] }] } : {}),
    priority: data.priority ?? "routine",
    medicationReference: {
      reference: med ? `Medication/${med}` : "",
      ...(t(data.medicationDisplay) ? { display: t(data.medicationDisplay) } : {}),
    },
    subject: { reference: patient ? `Patient/${patient}` : "", ...(t(data.patientDisplay) ? { display: t(data.patientDisplay) } : {}) },
    encounter: { reference: encounter ? `Encounter/${encounter}` : "" },
    authoredOn: wallClockToIso(data.authoredOn) ?? "",
    requester: {
      reference: requester ? `Practitioner/${requester}` : "",
      ...(t(data.requesterDisplay) ? { display: t(data.requesterDisplay) } : {}),
    },
    ...(data.reasonSet && (reasonCode || t(data.reasonDisplay))
      ? { reasonCode: [{ coding: [{ system: ICD10_SYSTEM, code: reasonCode, display: t(data.reasonDisplay) }] }] }
      : {}),
    ...(course?.value ? { courseOfTherapyType: { coding: [{ system: COURSE_SYSTEM, code: course.value, display: course.display }] } } : {}),
    dosageInstruction: [
      {
        sequence: 1,
        ...(text ? { text } : {}),
        ...(instruction ? { patientInstruction: instruction } : {}),
        ...(data.timingSet
          ? {
              timing: {
                repeat: {
                  ...(frequency !== null ? { frequency } : {}),
                  ...(period !== null ? { period } : {}),
                  periodUnit: data.periodUnit ?? "d",
                },
              },
            }
          : {}),
        ...(route ? { route: { coding: [{ system: ROUTE_SYSTEM, code: route.code, display: route.display }] } } : {}),
        doseAndRate: [
          {
            type: { coding: [{ system: DOSE_RATE_SYSTEM, code: "ordered", display: "Ordered" }] },
            ...(data.doseSet ? { doseQuantity: quantityPayload(dose, data.doseUnit) } : {}),
          },
        ],
      },
    ],
    dispenseRequest: {
      ...(data.dispenseSet ? { quantity: quantityPayload(qty, data.quantityUnit) } : {}),
      ...(data.dispenseSet && days !== null
        ? { expectedSupplyDuration: { value: days, unit: "days", system: UCUM, code: "d" } }
        : {}),
      performer: { reference: `Organization/${ORG_ID || "ORG_ID_NOT_SET"}` },
    },
  };
}

/**
 * Saran jumlah diserahkan = frekuensi/periode (per hari) × dosis × lama hari.
 * Hanya bila satuan dosis = satuan jumlah dan jadwal per hari/jam/minggu lengkap.
 */
function suggestQuantity(v: Values): number | null {
  if (!v.timingSet || !v.doseSet || !v.dispenseSet) return null;
  const f = parsePositiveInt(v.frequency);
  const p = parsePositiveInt(v.period);
  const dose = parseDecimal(v.doseValue);
  const days = parsePositiveInt(v.supplyDays);
  if (!f || !p || !dose || !days || v.doseUnit !== v.quantityUnit) return null;
  const perDay = v.periodUnit === "h" ? (24 / p) * f : v.periodUnit === "wk" ? f / (7 * p) : f / p;
  const total = Math.ceil(perDay * dose * days * 1000) / 1000;
  return Number.isFinite(total) && total > 0 ? total : null;
}

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: MedicationRequestPayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;
  const ids = useId();

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_MR);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const [customMode, setCustomMode] = useState(false);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);

  const rawDigest = useMedicationRequestDigest(mode === "raw" && !isPatch ? rawJson : "");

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
  } = useForm<MedicationRequestFormValues>({
    resolver: yupResolver(medicationRequestFormSchema) as unknown as Resolver<MedicationRequestFormValues>,
    defaultValues: baseDefaults(),
  });

  const watched = useWatch({ control }) as Values;
  const formDigest = useMemo(
    () => (mode === "form" ? digestMedicationRequest(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );

  const dosageText = (watched.dosageText ?? "").trim();
  const activeTemplate = DOSAGE_TEMPLATES.find((tp) => tp.text === dosageText);
  const templateValue = activeTemplate?.key ?? (customMode || dosageText ? CUSTOM_TEMPLATE : "");
  const suggested = suggestQuantity(watched);
  const currentQty = parseDecimal(watched.quantityValue);
  const timingPreview = (() => {
    const f = parsePositiveInt(watched.frequency);
    const p = parsePositiveInt(watched.period);
    return f && p ? timingText(f, p, watched.periodUnit) : null;
  })();

  const revalidate = (...names: FieldPath<MedicationRequestFormValues>[]) => {
    if (submitCount > 0) void trigger(names);
  };

  const applyTemplate = (key: string) => {
    const opts = { shouldDirty: true } as const;
    if (key === CUSTOM_TEMPLATE) {
      setCustomMode(true);
      setValue("dosageText", "", opts);
      setValue("patientInstruction", "", opts);
      revalidate("dosageText");
      window.setTimeout(() => setFocus("dosageText"), 0);
      return;
    }
    const tp = DOSAGE_TEMPLATES.find((x) => x.key === key);
    if (!tp) return;
    setCustomMode(false);
    for (const [k, v] of Object.entries(templateValues(tp))) {
      setValue(k as keyof MedicationRequestFormValues, v as never, opts);
    }
    revalidate("frequency", "period", "doseValue", "quantityValue", "supplyDays");
  };

  const onValidForm = (data: MedicationRequestFormValues) => {
    if (method === "PUT" && !data.medicationRequestId) {
      setError("medicationRequestId", { message: "ID MedicationRequest wajib untuk PUT" });
      setFocus("medicationRequestId");
      return;
    }
    onSubmit({
      payload: buildPayload(data, method),
      resourceId: method === "PUT" ? data.medicationRequestId : undefined,
    });
  };

  // PUT tanpa ID ikut dilaporkan meski isian lain juga galat → fokus ke ID (kolom teratas).
  const onInvalidForm = () => {
    if (method === "PUT" && !getValues("medicationRequestId").trim()) {
      setError("medicationRequestId", { message: "ID MedicationRequest wajib untuk PUT" });
      // Kolom ID didaftarkan belakangan (muncul saat pindah ke PUT) → RHF memfokuskan
      // galat lain lebih dulu; pindahkan fokus setelahnya.
      window.setTimeout(() => setFocus("medicationRequestId"), 0);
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
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "MedicationRequest") {
      error = 'Payload harus berupa objek dengan "resourceType": "MedicationRequest". Untuk JSON Patch, pilih metode PATCH.';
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
      setRawIdError(`ID MedicationRequest wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as MedicationRequestPayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;

  const idField = (
    <FormField
      label="ID MedicationRequest"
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
          placeholder="UUID MedicationRequest"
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
          operasi yang hanya mengubah bagian tertentu. Contoh di bawah membatalkan resep —{" "}
          <code className="font-mono text-[11px]">replace /status</code> menjadi{" "}
          <code className="font-mono text-[11px]">cancelled</code>.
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
          placeholder='[{ "op": "replace", "path": "/status", "value": "cancelled" }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status, /priority, atau /dosageInstruction/0/text."
        />
        <SubmitBar method={method} endpoint={endpoint} loading={loading} />
      </form>
    );
  }

  /** Switch + label kecil yang membuka panel isian opsional. */
  const toggle = (
    name: "timingSet" | "doseSet" | "dispenseSet" | "reasonSet",
    label: ReactNode,
    deps: FieldPath<MedicationRequestFormValues>[],
  ) => (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <div className="flex items-center gap-2">
          <Switch
            id={`${ids}-${name}`}
            ref={field.ref}
            size="sm"
            checked={field.value}
            onBlur={field.onBlur}
            onCheckedChange={(on) => {
              field.onChange(on);
              revalidate(...deps);
            }}
          />
          <Label htmlFor={`${ids}-${name}`} className="text-xs font-normal">
            {label}
          </Label>
        </div>
      )}
    />
  );

  return (
    <div className="space-y-4">
      <PayloadModeToggle value={mode} onChange={setMode} />

      {mode === "form" ? (
        <form onSubmit={handleSubmit(onValidForm, onInvalidForm)} noValidate className="@container/form space-y-5">
          {method === "PUT" && (
            <FormSection title="Identifikasi">
              <FormField label="ID MedicationRequest" required hint={UUID_HINT} error={errors.medicationRequestId?.message}>
                {(a) => (
                  <Input {...a} {...ID_INPUT} {...register("medicationRequestId")} placeholder="UUID MedicationRequest" className={MONO} />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Obat & pasien"
            description="Obat (Medication) dan Encounter harus sudah terkirim — resep merujuk ID Satu Sehat keduanya."
          >
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <FormField label="Obat" required hint="medicationReference" error={errors.medicationId?.message}>
                {(a) => <RefInput {...a} prefix="Medication/" {...register("medicationId")} placeholder="UUID Medication" />}
              </FormField>
              <FormField label="Nama obat" hint="Opsional — display" error={errors.medicationDisplay?.message}>
                {(a) => <Input {...a} {...register("medicationDisplay")} autoComplete="off" placeholder="mis. Paracetamol 500 mg Tablet" />}
              </FormField>
              <FormField label="Pasien" required hint="subject — Rule 10136" error={errors.patientId?.message}>
                {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
              </FormField>
              <FormField label="Nama pasien" hint="Opsional" error={errors.patientDisplay?.message}>
                {(a) => <Input {...a} {...register("patientDisplay")} autoComplete="off" placeholder="Nama lengkap" />}
              </FormField>
              <FormField label="Encounter" required hint="kunjungan saat resep ditulis" error={errors.encounterId?.message}>
                {(a) => <RefInput {...a} prefix="Encounter/" {...register("encounterId")} placeholder="UUID Encounter" />}
              </FormField>
              <Controller
                control={control}
                name="authoredOn"
                render={({ field }) => (
                  <FormField label="Waktu resep" required hint="authoredOn" error={errors.authoredOn?.message}>
                    {(a) => <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />}
                  </FormField>
                )}
              />
              <FormField label="Dokter peresep" required hint="requester" error={errors.requesterId?.message}>
                {(a) => <RefInput {...a} prefix="Practitioner/" {...register("requesterId")} placeholder="ID IHS dokter" />}
              </FormField>
              <FormField label="Nama dokter" hint="Opsional" error={errors.requesterDisplay?.message}>
                {(a) => <Input {...a} {...register("requesterDisplay")} autoComplete="off" placeholder="Nama dokter" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection
            title="Aturan pakai"
            description="SIMGOS hanya mengirim teks aturan pakai + rute. Jadwal dan dosis terstruktur membuat resep terbaca mesin."
          >
            <FormField label="Templat" hint="Mengisi rute, teks, jadwal, dosis, dan jumlah serah — bisa diubah setelahnya">
              {(a) => <ChoiceField {...a} variant="pills" options={TEMPLATE_CHOICES} value={templateValue} onChange={applyTemplate} />}
            </FormField>
            <Controller
              control={control}
              name="route"
              render={({ field }) => (
                <FormField label="Rute" hint="route — kode ATC seperti data SIMGOS">
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={ROUTE_CHOICES}
                      value={field.value || NO_ROUTE}
                      onChange={(v) => field.onChange(v === NO_ROUTE ? ROUTE_NONE : v)}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            <div className="grid gap-3 @lg/form:grid-cols-2">
              <FormField label="Teks aturan pakai" hint="text — mis. 3 x 1 tablet sesudah makan" error={errors.dosageText?.message}>
                {(a) => <Input {...a} {...register("dosageText")} autoComplete="off" placeholder="mis. 3 x 1 tablet sesudah makan" />}
              </FormField>
              <FormField label="Petunjuk untuk pasien" hint="patientInstruction" error={errors.patientInstruction?.message}>
                {(a) => <Input {...a} {...register("patientInstruction")} autoComplete="off" placeholder="mis. Diminum sampai habis" />}
              </FormField>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {toggle(
                "timingSet",
                <>
                  Jadwal <span className="text-muted-foreground">(timing)</span>
                </>,
                ["frequency", "period"],
              )}
              {toggle(
                "doseSet",
                <>
                  Dosis per pemberian <span className="text-muted-foreground">(doseQuantity)</span>
                </>,
                ["doseValue"],
              )}
            </div>

            {/* Tetap dipasang (hanya disembunyikan) → urutan fokus galat = urutan tampilan. */}
            <div hidden={!watched.timingSet} className={cn(TINT_PANEL, "space-y-3")}>
              <div className="grid gap-3 @md/form:grid-cols-2">
                <FormField label="Frekuensi" required hint="kali per periode" error={errors.frequency?.message}>
                  {(a) => (
                    <InputGroup className={ON_TINT}>
                      <InputGroupInput {...a} {...register("frequency")} inputMode="numeric" autoComplete="off" placeholder="mis. 3" className="tabular-nums" />
                      <InputGroupAddon align="inline-end">
                        <InputGroupText>kali</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                  )}
                </FormField>
                <FormField label="Periode" required hint="setiap … satuan" error={errors.period?.message}>
                  {(a) => (
                    <InputGroup className={ON_TINT}>
                      <InputGroupAddon align="inline-start">
                        <InputGroupText>tiap</InputGroupText>
                      </InputGroupAddon>
                      <InputGroupInput {...a} {...register("period")} inputMode="numeric" autoComplete="off" placeholder="mis. 1" className="tabular-nums" />
                    </InputGroup>
                  )}
                </FormField>
              </div>
              <Controller
                control={control}
                name="periodUnit"
                render={({ field }) => (
                  <FormField
                    label="Satuan periode"
                    required
                    hint={timingPreview ? `Terbaca: ${timingPreview}` : "periodUnit"}
                    error={errors.periodUnit?.message}
                  >
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        variant="segmented"
                        options={PERIOD_CHOICES}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        className="max-w-72"
                      />
                    )}
                  </FormField>
                )}
              />
            </div>

            <div hidden={!watched.doseSet} className={TINT_PANEL}>
              <QuantityPart
                label="Dosis"
                hint="doseQuantity — per sekali pemberian"
                valueProps={register("doseValue")}
                valueError={errors.doseValue?.message}
                unitName="doseUnit"
                unitLabel={unitOf(watched.doseUnit)?.label}
                control={control}
                placeholder="mis. 1"
              />
            </div>
          </FormSection>

          <FormSection title="Resep" description="Status & kategori SIMGOS selalu Selesai · Order · Rawat jalan; prioritas mengikuti CITO.">
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField
                label="No. resep"
                hint={`identifier — sistem prescription/${ORG_ID || "{ORG_ID}"}`}
                error={errors.prescriptionNo?.message}
              >
                {(a) => <Input {...a} {...ID_INPUT} {...register("prescriptionNo")} placeholder="mis. nomor order resep" className={MONO} />}
              </FormField>
              <FormField label="No. item resep" hint="identifier — sistem prescription-item" error={errors.itemNo?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("itemNo")} placeholder="mis. nomor resep-1" className={MONO} />}
              </FormField>
            </div>
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <FormField label="Status" required hint={statusMeta(field.value)?.hint} error={errors.status?.message}>
                  {(a) => (
                    <ChoiceField {...a} ref={field.ref} variant="pills" options={STATUS_CHOICES} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                  )}
                </FormField>
              )}
            />
            <div className="grid gap-3 @lg/form:grid-cols-2">
              <Controller
                control={control}
                name="intent"
                render={({ field }) => (
                  <FormField label="Intent" required hint={intentMeta(field.value)?.hint ?? field.value} error={errors.intent?.message}>
                    {(a) => (
                      <ChoiceField {...a} ref={field.ref} variant="pills" options={INTENT_CHOICES} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                    )}
                  </FormField>
                )}
              />
              <Controller
                control={control}
                name="category"
                render={({ field }) => (
                  <FormField label="Kategori" required hint={categoryMeta(field.value)?.hint} error={errors.category?.message}>
                    {(a) => (
                      <ChoiceField {...a} ref={field.ref} variant="pills" options={CATEGORY_CHOICES} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                    )}
                  </FormField>
                )}
              />
              <Controller
                control={control}
                name="priority"
                render={({ field }) => (
                  <FormField label="Prioritas" required hint={priorityMeta(field.value)?.hint} error={errors.priority?.message}>
                    {(a) => (
                      <ChoiceField {...a} ref={field.ref} variant="pills" options={PRIORITY_CHOICES} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                    )}
                  </FormField>
                )}
              />
              <Controller
                control={control}
                name="course"
                render={({ field }) => (
                  <FormField label="Jenis terapi" hint={courseMeta(field.value)?.hint ?? "courseOfTherapyType"} error={errors.course?.message}>
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        variant="pills"
                        options={COURSE_CHOICES}
                        value={field.value || NO_COURSE}
                        onChange={(v) => field.onChange((v === NO_COURSE ? "" : v) as MrCourse)}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
            </div>
          </FormSection>

          <FormSection
            title="Penyerahan & alasan"
            description={`Farmasi penyerah = organisasi RS (Organization/${ORG_ID || "{ORG_ID}"}), diisi otomatis seperti SIMGOS.`}
          >
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {toggle(
                "dispenseSet",
                <>
                  Jumlah diserahkan <span className="text-muted-foreground">(dispenseRequest)</span>
                </>,
                ["quantityValue", "supplyDays"],
              )}
              {toggle(
                "reasonSet",
                <>
                  Alasan / diagnosis <span className="text-muted-foreground">(reasonCode ICD-10)</span>
                </>,
                ["reasonCode", "reasonDisplay"],
              )}
            </div>

            <div hidden={!watched.dispenseSet} className={cn(TINT_PANEL, "space-y-3")}>
              <QuantityPart
                label="Jumlah"
                hint="quantity — total yang diserahkan"
                valueProps={register("quantityValue")}
                valueError={errors.quantityValue?.message}
                unitName="quantityUnit"
                unitLabel={unitOf(watched.quantityUnit)?.label}
                control={control}
                placeholder="mis. 15"
                action={
                  suggested !== null && suggested !== currentQty ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        setValue("quantityValue", String(suggested).replace(".", ","), { shouldDirty: true });
                        revalidate("quantityValue");
                      }}
                    >
                      <CalculatorIcon aria-hidden data-icon="inline-start" />
                      Pakai hitungan: {quantityText(suggested, watched.quantityUnit)}
                    </Button>
                  ) : null
                }
              />
              <FormField label="Lama pemakaian" hint="expectedSupplyDuration — opsional" error={errors.supplyDays?.message}>
                {(a) => (
                  <InputGroup className={cn(ON_TINT, "max-w-48")}>
                    <InputGroupInput {...a} {...register("supplyDays")} inputMode="numeric" autoComplete="off" placeholder="mis. 5" className="tabular-nums" />
                    <InputGroupAddon align="inline-end">
                      <InputGroupText>hari</InputGroupText>
                    </InputGroupAddon>
                  </InputGroup>
                )}
              </FormField>
            </div>

            <div hidden={!watched.reasonSet} className={cn(TINT_PANEL, "grid gap-3 @md/form:grid-cols-[9rem_minmax(0,1fr)]")}>
              <FormField label="Kode ICD-10" required error={errors.reasonCode?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("reasonCode")} placeholder="mis. I10" className={cn(MONO, ON_TINT, "uppercase placeholder:normal-case")} />}
              </FormField>
              <FormField label="Diagnosis" required error={errors.reasonDisplay?.message}>
                {(a) => <Input {...a} {...register("reasonDisplay")} autoComplete="off" placeholder="mis. Essential (primary) hypertension" className={ON_TINT} />}
              </FormField>
            </div>
          </FormSection>

          <MedicationRequestDigest digest={formDigest} />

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
          <MedicationRequestDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "MedicationRequest", … }'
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

/** Nilai (dengan satuan terpilih sebagai addon) + pilihan satuan. */
function QuantityPart({
  label,
  hint,
  valueProps,
  valueError,
  unitName,
  unitLabel,
  control,
  placeholder,
  action,
}: {
  label: string;
  hint: string;
  valueProps: UseFormRegisterReturn;
  valueError?: string;
  unitName: "doseUnit" | "quantityUnit";
  unitLabel?: string;
  control: Control<MedicationRequestFormValues>;
  placeholder: string;
  /** Aksi di bawah isian, mis. "Pakai hitungan". */
  action?: ReactNode;
}) {
  return (
    <div className="grid gap-3 @md/form:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
      <div className="space-y-1.5">
        <FormField label={label} required hint={hint} error={valueError}>
          {(a) => (
            <InputGroup className={ON_TINT}>
              <InputGroupInput {...a} {...valueProps} inputMode="decimal" autoComplete="off" placeholder={placeholder} className="tabular-nums" />
              {unitLabel && (
                <InputGroupAddon align="inline-end">
                  <InputGroupText className="font-mono text-[11px]">{unitLabel}</InputGroupText>
                </InputGroupAddon>
              )}
            </InputGroup>
          )}
        </FormField>
        {action}
      </div>
      <Controller
        control={control}
        name={unitName}
        render={({ field }) => (
          <FormField label="Satuan" required hint="Tablet/Kapsul: bentuk sediaan · mL/mg/g: UCUM">
            {(a) => (
              <ChoiceField
                {...a}
                ref={field.ref}
                variant="pills"
                options={UNIT_CHOICES}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
              />
            )}
          </FormField>
        )}
      />
    </div>
  );
}

// ─────────────────────────────────────────────
// Komponen utama
// ─────────────────────────────────────────────

export default function MedicationRequestForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: ResourceFormProps<MedicationRequestPayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: MedicationRequestPayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
