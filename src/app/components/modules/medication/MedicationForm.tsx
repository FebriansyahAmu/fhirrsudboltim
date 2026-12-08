"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CircleSlashIcon, PencilLineIcon, PlusIcon, Trash2Icon } from "lucide-react";
import {
  Controller,
  useFieldArray,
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
  FORM_CUSTOM,
  FORM_NONE,
  medicationFormSchema,
  medicationGetSchema,
  parseDecimal,
  type MedicationFormValues,
  type MedicationGetValues,
  type MedicationIngredientValues,
  type MedStatus,
  type MedType,
} from "@/app/lib/schemas/medication.schema";
import type { MedicationIngredient, MedicationPayload } from "@/app/lib/types/fhir";
import type { HttpMethod } from "@/app/lib/types/api";
import { safeJsonParse, safeJsonStringify } from "@/app/lib/utils/security";
import { ChoiceField, type ChoiceOption } from "@/app/components/modules/form/ChoiceField";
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
import { MedicationDigest, digestMedication, useMedicationDigest } from "./MedicationDigest";
import {
  DEN_UNITS,
  FORM_OPTIONS,
  FORM_SYSTEM,
  KFA_SYSTEM,
  MAX_INGREDIENTS,
  MED_PROFILE,
  NUM_UNITS,
  ORG_ID,
  STATUS_OPTIONS,
  TEMPLATES,
  TYPE_OPTIONS,
  TYPE_SYSTEM,
  TYPE_URL,
  formByCode,
  identifierSystem,
  statusMeta,
  typeMeta,
  unitOf,
  type MedicationTemplate,
} from "./medication-options";

const ENDPOINT = "/Medication";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const MONO = "font-mono text-xs md:text-xs";
/** Isian di dalam kartu bahan (latar sudah redup) → latar kartu agar tetap terbaca. */
const ON_TINT = "bg-card dark:bg-input/30";

/** Contoh payload — Paracetamol 500 mg (kode dari data SIMGOS yang diterima). */
const EXAMPLE_MEDICATION = JSON.stringify(
  {
    resourceType: "Medication",
    meta: { profile: [MED_PROFILE] },
    identifier: [{ system: identifierSystem(ORG_ID), use: "official", value: "OBAT-0001" }],
    code: { coding: [{ system: KFA_SYSTEM, code: "93007093", display: "Paracetamol 500 mg Tablet (TRIFA RAYA LABORATORIES)" }] },
    status: "active",
    form: { coding: [{ system: FORM_SYSTEM, code: "BS066", display: "Tablet" }] },
    ingredient: [
      {
        itemCodeableConcept: { coding: [{ system: KFA_SYSTEM, code: "91000101", display: "Paracetamol" }] },
        isActive: true,
        strength: {
          numerator: { value: 500, system: "http://unitsofmeasure.org", code: "mg" },
          denominator: { value: 1, system: "http://terminology.hl7.org/CodeSystem/v3-orderableDrugForm", code: "TAB" },
        },
      },
    ],
    extension: [
      {
        url: TYPE_URL,
        valueCodeableConcept: { coding: [{ system: TYPE_SYSTEM, code: "NC", display: "Non-compound" }] },
      },
    ],
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902): nonaktifkan obat. */
const EXAMPLE_PATCH = JSON.stringify([{ op: "replace", path: "/status", value: "inactive" }], null, 2);

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

function GetForm({ onSubmit, loading }: { onSubmit: (params: { resourceId?: string }) => void; loading: boolean }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<MedicationGetValues>({
    resolver: yupResolver(medicationGetSchema) as unknown as Resolver<MedicationGetValues>,
    defaultValues: { medicationId: "" },
  });

  return (
    <search aria-label="Ambil Medication" className="block">
      <form onSubmit={handleSubmit((d) => onSubmit({ resourceId: d.medicationId }))} noValidate className="space-y-5">
        <FormSection
          title="Parameter"
          description="Medication diambil berdasarkan ID Satu Sehat — lihat kolom Status kirim di panel SIMGOS untuk ID baris yang sudah terkirim."
        >
          <FormField label="ID Medication" required hint={UUID_HINT} error={errors.medicationId?.message}>
            {(a) => <Input {...a} {...ID_INPUT} {...register("medicationId")} placeholder="UUID Medication" className={MONO} />}
          </FormField>
        </FormSection>
        <SubmitBar method="GET" endpoint={`${ENDPOINT}/{id}`} loading={loading} />
      </form>
    </search>
  );
}

// ─────────────────────────────────────────────
// POST / PUT / PATCH
// ─────────────────────────────────────────────

const CUSTOM_TEMPLATE = "__custom";

const TEMPLATE_OPTIONS: readonly ChoiceOption[] = [
  ...TEMPLATES.map((t) => ({ value: t.key, label: t.label })),
  { value: CUSTOM_TEMPLATE, label: "Isi sendiri", icon: PencilLineIcon },
];

const FORM_CHOICES: readonly ChoiceOption[] = [
  ...FORM_OPTIONS.map((f) => ({ value: f.code, label: f.display })),
  { value: FORM_CUSTOM, label: "Lainnya", icon: PencilLineIcon },
  { value: FORM_NONE, label: "Tanpa bentuk", icon: CircleSlashIcon },
];

const STATUS_CHOICES: readonly ChoiceOption<MedStatus>[] = STATUS_OPTIONS.map((s) => ({
  value: s.value,
  label: s.label,
  icon: s.icon,
}));

const TYPE_CHOICES: readonly ChoiceOption<MedType>[] = TYPE_OPTIONS.map((t) => ({
  value: t.value,
  label: t.label,
  icon: t.icon,
}));

const NUM_CHOICES: readonly ChoiceOption[] = NUM_UNITS.map((u) => ({ value: u.code, label: u.label }));
const DEN_CHOICES: readonly ChoiceOption[] = DEN_UNITS.map((u) => ({ value: u.code, label: u.label }));

const blankIngredient = (): MedicationIngredientValues => ({
  kfaCode: "",
  kfaDisplay: "",
  isActive: true,
  strengthSet: true,
  numValue: "",
  numUnit: "mg",
  denValue: "1",
  denUnit: "TAB",
});

const ingredientsOf = (t: MedicationTemplate): MedicationIngredientValues[] =>
  t.ingredients.map((i) => ({
    kfaCode: i.code,
    kfaDisplay: i.display,
    isActive: true,
    strengthSet: true,
    numValue: String(i.num),
    numUnit: i.numUnit,
    denValue: String(i.den),
    denUnit: i.denUnit,
  }));

const FIRST = TEMPLATES[0];

const DEFAULTS: MedicationFormValues = {
  medicationId: "",
  status: "active",
  kfaCode: FIRST.code,
  kfaDisplay: FIRST.display,
  formChoice: FIRST.form,
  formCode: FIRST.form,
  formDisplay: formByCode(FIRST.form)?.display ?? "",
  medType: "NC",
  identifierValue: "",
  manufacturerSet: false,
  manufacturerId: "",
  ingredients: ingredientsOf(FIRST),
};

type Values = Partial<MedicationFormValues>;

function ingredientPayload(i: Partial<MedicationIngredientValues>): MedicationIngredient {
  const t = (v: string | undefined) => (v ?? "").trim();
  const num = parseDecimal(i.numValue);
  const den = parseDecimal(i.denValue);
  const numUnit = unitOf(NUM_UNITS, i.numUnit);
  const denUnit = unitOf(DEN_UNITS, i.denUnit);
  return {
    itemCodeableConcept: { coding: [{ system: KFA_SYSTEM, code: t(i.kfaCode), display: t(i.kfaDisplay) }] },
    isActive: i.isActive !== false,
    ...(i.strengthSet
      ? {
          strength: {
            numerator: { ...(num !== null ? { value: num } : {}), system: numUnit?.system, code: numUnit?.code },
            denominator: { ...(den !== null ? { value: den } : {}), system: denUnit?.system, code: denUnit?.code },
          },
        }
      : {}),
  };
}

/** Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai ringkasan langsung). */
function buildPayload(data: Values, method: HttpMethod): MedicationPayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.medicationId);
  const formCode = data.formChoice === FORM_NONE ? "" : t(data.formCode);
  const identifier = t(data.identifierValue);
  const manufacturer = data.manufacturerSet ? t(data.manufacturerId) : "";
  const type = typeMeta(data.medType);
  const ingredients = data.ingredients ?? [];

  return {
    resourceType: "Medication",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    meta: { profile: [MED_PROFILE] },
    ...(identifier ? { identifier: [{ system: identifierSystem(ORG_ID), use: "official", value: identifier }] } : {}),
    code: { coding: [{ system: KFA_SYSTEM, code: t(data.kfaCode), display: t(data.kfaDisplay) }] },
    status: data.status ?? "active",
    ...(manufacturer ? { manufacturer: { reference: `Organization/${manufacturer}` } } : {}),
    ...(formCode ? { form: { coding: [{ system: FORM_SYSTEM, code: formCode, display: t(data.formDisplay) }] } } : {}),
    ...(ingredients.length > 0 ? { ingredient: ingredients.map(ingredientPayload) } : {}),
    ...(type
      ? {
          extension: [
            {
              url: TYPE_URL,
              valueCodeableConcept: { coding: [{ system: TYPE_SYSTEM, code: type.value, display: type.display }] },
            },
          ],
        }
      : {}),
  };
}

/** Kekuatan dalam kalimat → "500 mg per 1 Tablet" (untuk ringkasan kartu bahan). */
function strengthText(i: Partial<MedicationIngredientValues> | undefined) {
  if (!i?.strengthSet) return "tanpa kekuatan";
  const num = parseDecimal(i.numValue);
  const den = parseDecimal(i.denValue);
  if (num === null || den === null) return "kekuatan belum lengkap";
  const f = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 4 });
  return `${f(num)} ${unitOf(NUM_UNITS, i.numUnit)?.label ?? ""} per ${f(den)} ${unitOf(DEN_UNITS, i.denUnit)?.label ?? ""}`;
}

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: MedicationPayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;
  const manufacturerSwitchId = useId();
  const switchIdBase = useId();

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_MEDICATION);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const [customMode, setCustomMode] = useState(false);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);
  const addIngredientRef = useRef<HTMLButtonElement>(null);

  const rawDigest = useMedicationDigest(mode === "raw" && !isPatch ? rawJson : "");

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
  } = useForm<MedicationFormValues>({
    resolver: yupResolver(medicationFormSchema) as unknown as Resolver<MedicationFormValues>,
    defaultValues: DEFAULTS,
  });
  const {
    fields: ingredientFields,
    append: appendIngredient,
    remove: removeIngredient,
    replace: replaceIngredients,
  } = useFieldArray({ control, name: "ingredients" });

  const watched = useWatch({ control }) as Values;
  const formDigest = useMemo(
    () => (mode === "form" ? digestMedication(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );

  const kfaCode = (watched.kfaCode ?? "").trim();
  const activeTemplate = TEMPLATES.find((tp) => tp.code === kfaCode);
  const templateValue = activeTemplate?.key ?? (customMode || kfaCode ? CUSTOM_TEMPLATE : "");
  const formChoice = watched.formChoice ?? "";
  const medType = watched.medType ?? "NC";
  const isCompound = medType === "SD" || medType === "EP";
  const ingredientCount = ingredientFields.length;
  const atMax = ingredientCount >= MAX_INGREDIENTS;

  const revalidate = (...names: FieldPath<MedicationFormValues>[]) => {
    if (submitCount > 0) void trigger(names);
  };

  const applyTemplate = (key: string) => {
    const opts = { shouldDirty: true } as const;
    if (key === CUSTOM_TEMPLATE) {
      setCustomMode(true);
      setValue("kfaCode", "", opts);
      setValue("kfaDisplay", "", opts);
      replaceIngredients([]);
      revalidate("kfaCode", "kfaDisplay", "ingredients");
      window.setTimeout(() => setFocus("kfaCode"), 0);
      return;
    }
    const tp = TEMPLATES.find((x) => x.key === key);
    if (!tp) return;
    setCustomMode(false);
    setValue("kfaCode", tp.code, opts);
    setValue("kfaDisplay", tp.display, opts);
    setValue("formChoice", tp.form, opts);
    setValue("formCode", tp.form, opts);
    setValue("formDisplay", formByCode(tp.form)?.display ?? "", opts);
    setValue("medType", "NC", opts);
    replaceIngredients(ingredientsOf(tp));
    revalidate("kfaCode", "kfaDisplay", "formCode", "formDisplay", "medType", "ingredients");
  };

  const applyForm = (choice: string) => {
    const opts = { shouldDirty: true } as const;
    setValue("formChoice", choice, opts);
    const known = formByCode(choice);
    if (known) {
      setValue("formCode", known.code, opts);
      setValue("formDisplay", known.display, opts);
    } else {
      setValue("formCode", "", opts);
      setValue("formDisplay", "", opts);
      if (choice === FORM_CUSTOM) window.setTimeout(() => setFocus("formCode"), 0);
    }
    revalidate("formCode", "formDisplay");
  };

  const onValidForm = (data: MedicationFormValues) => {
    if (method === "PUT" && !data.medicationId) {
      setError("medicationId", { message: "ID Medication wajib untuk PUT" });
      setFocus("medicationId");
      return;
    }
    onSubmit({
      payload: buildPayload(data, method),
      resourceId: method === "PUT" ? data.medicationId : undefined,
    });
  };

  // Galat daftar bahan tanpa kolom (racikan tanpa bahan) → fokus ke "Tambah bahan".
  const onInvalidForm = (errs: FieldErrors<MedicationFormValues>) => {
    const keys = Object.keys(errs);
    if (keys.length === 1 && keys[0] === "ingredients" && (errs.ingredients?.message || errs.ingredients?.root)) {
      addIngredientRef.current?.focus();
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
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "Medication") {
      error = 'Payload harus berupa objek dengan "resourceType": "Medication". Untuk JSON Patch, pilih metode PATCH.';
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
      setRawIdError(`ID Medication wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as MedicationPayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;
  // Galat tingkat daftar (racikan tanpa bahan): resolver menaruhnya di `.message` atau `.root`.
  const listError = errors.ingredients?.message ?? errors.ingredients?.root?.message;
  const listErrorId = `${switchIdBase}-ingredients-error`;

  const idField = (
    <FormField
      label="ID Medication"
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
          placeholder="UUID Medication"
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
          operasi yang hanya mengubah bagian tertentu. Contoh di bawah menonaktifkan obat —{" "}
          <code className="font-mono text-[11px]">replace /status</code> menjadi{" "}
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
          placeholder='[{ "op": "replace", "path": "/status", "value": "inactive" }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status, /form, atau /ingredient/0/strength."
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
              <FormField label="ID Medication" required hint={UUID_HINT} error={errors.medicationId?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("medicationId")} placeholder="UUID Medication" className={MONO} />}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Obat"
            description="Kode produk KFA (Kamus Farmasi & Alkes). Obat tanpa kode KFA pasti ditolak — petakan dulu di master SIMGOS."
          >
            <FormField label="Templat" hint="6 obat terbanyak di SIMGOS — mengisi kode, bentuk, dan bahan">
              {(a) => (
                <ChoiceField {...a} variant="pills" options={TEMPLATE_OPTIONS} value={templateValue} onChange={applyTemplate} />
              )}
            </FormField>
            <div className="grid gap-3 @md/form:grid-cols-[11rem_minmax(0,1fr)]">
              <FormField label="Kode KFA" required hint="code" error={errors.kfaCode?.message}>
                {(a) => (
                  <Input {...a} {...ID_INPUT} inputMode="numeric" {...register("kfaCode")} placeholder="mis. 93007093" className={MONO} />
                )}
              </FormField>
              <FormField label="Nama obat" required hint="display — nama produk KFA" error={errors.kfaDisplay?.message}>
                {(a) => <Input {...a} {...register("kfaDisplay")} autoComplete="off" placeholder="mis. Paracetamol 500 mg Tablet" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Sediaan & tipe">
            <Controller
              control={control}
              name="formChoice"
              render={({ field }) => (
                <FormField label="Bentuk sediaan" hint="form — 7 terbanyak di SIMGOS">
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={FORM_CHOICES}
                      value={field.value}
                      onChange={applyForm}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            {/* Tetap dipasang (hanya disembunyikan) → urutan fokus galat = urutan tampilan. */}
            <div hidden={formChoice !== FORM_CUSTOM} className="grid gap-3 rounded-lg bg-muted/40 p-3 @md/form:grid-cols-[11rem_minmax(0,1fr)] dark:bg-input/20">
              <FormField label="Kode bentuk" required hint="BS + 3 angka" error={errors.formCode?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("formCode")} placeholder="mis. BS055" className={cn(MONO, ON_TINT)} />}
              </FormField>
              <FormField label="Nama bentuk" required error={errors.formDisplay?.message}>
                {(a) => <Input {...a} {...register("formDisplay")} autoComplete="off" placeholder="mis. Sirup" className={ON_TINT} />}
              </FormField>
            </div>
            <div className="grid gap-3 @lg/form:grid-cols-2">
              <Controller
                control={control}
                name="medType"
                render={({ field }) => (
                  <FormField label="Tipe obat" required hint={typeMeta(field.value)?.hint} error={errors.medType?.message}>
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        variant="pills"
                        options={TYPE_CHOICES}
                        value={field.value}
                        onChange={(v) => {
                          field.onChange(v);
                          revalidate("ingredients");
                        }}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
              <Controller
                control={control}
                name="status"
                render={({ field }) => (
                  <FormField label="Status" required hint={statusMeta(field.value)?.hint} error={errors.status?.message}>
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
            </div>
          </FormSection>

          <fieldset className="min-w-0 space-y-2.5">
            <legend className="flex w-full flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 font-heading text-sm font-medium">
              <span>
                Bahan
                {isCompound && <span className="text-destructive"> *</span>}
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                ingredient — {isCompound ? "wajib untuk racikan" : "opsional untuk obat jadi"}
              </span>
            </legend>
            {ingredientCount === 0 && (
              <p className="rounded-lg bg-muted/40 px-3 py-2.5 text-xs text-pretty text-muted-foreground dark:bg-input/15">
                Belum ada bahan. {isCompound ? "Racikan wajib mencantumkan komposisinya." : "Obat jadi boleh tanpa bahan — Satu Sehat tetap menerimanya."}
              </p>
            )}
            <ol aria-label="Daftar bahan" className="space-y-2">
              {ingredientFields.map((f, index) => {
                const err = Array.isArray(errors.ingredients) ? errors.ingredients[index] : undefined;
                const row = watched.ingredients?.[index];
                const activeId = `${switchIdBase}-active-${index}`;
                const strengthId = `${switchIdBase}-strength-${index}`;
                return (
                  <li
                    key={f.id}
                    role="group"
                    aria-label={`Bahan ${index + 1}`}
                    className="space-y-3 rounded-lg bg-muted/40 p-3 dark:bg-input/15"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-2 text-xs font-medium">
                        <span
                          aria-hidden
                          className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-primary/10 font-mono text-[11px] text-primary tabular-nums"
                        >
                          {index + 1}
                        </span>
                        <span className="truncate">{row?.kfaDisplay?.trim() || `Bahan ${index + 1}`}</span>
                        <span className="shrink-0 font-normal text-muted-foreground tabular-nums">· {strengthText(row)}</span>
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Hapus bahan ${index + 1}`}
                        onClick={() => {
                          removeIngredient(index);
                          const next = index > 0 ? index - 1 : 0;
                          window.setTimeout(() => {
                            if (ingredientCount > 1) setFocus(`ingredients.${next}.kfaCode`);
                            else addIngredientRef.current?.focus();
                          }, 0);
                          revalidate("ingredients");
                        }}
                        className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2Icon aria-hidden />
                      </Button>
                    </div>

                    <div className="grid gap-3 @md/form:grid-cols-[11rem_minmax(0,1fr)]">
                      <FormField label="Kode KFA bahan" required error={err?.kfaCode?.message}>
                        {(a) => (
                          <Input
                            {...a}
                            {...ID_INPUT}
                            inputMode="numeric"
                            {...register(`ingredients.${index}.kfaCode`)}
                            placeholder="mis. 91000101"
                            className={cn(MONO, ON_TINT)}
                          />
                        )}
                      </FormField>
                      <FormField label="Nama bahan" required error={err?.kfaDisplay?.message}>
                        {(a) => (
                          <Input
                            {...a}
                            {...register(`ingredients.${index}.kfaDisplay`)}
                            autoComplete="off"
                            placeholder="mis. Paracetamol"
                            className={ON_TINT}
                          />
                        )}
                      </FormField>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                      <Controller
                        control={control}
                        name={`ingredients.${index}.isActive`}
                        render={({ field }) => (
                          <div className="flex items-center gap-2">
                            <Switch id={activeId} ref={field.ref} size="sm" checked={field.value} onCheckedChange={field.onChange} onBlur={field.onBlur} />
                            <Label htmlFor={activeId} className="text-xs font-normal">
                              Bahan aktif
                            </Label>
                          </div>
                        )}
                      />
                      <Controller
                        control={control}
                        name={`ingredients.${index}.strengthSet`}
                        render={({ field }) => (
                          <div className="flex items-center gap-2">
                            <Switch
                              id={strengthId}
                              ref={field.ref}
                              size="sm"
                              checked={field.value}
                              onCheckedChange={(on) => {
                                field.onChange(on);
                                revalidate("ingredients");
                              }}
                              onBlur={field.onBlur}
                            />
                            <Label htmlFor={strengthId} className="text-xs font-normal">
                              Cantumkan kekuatan
                            </Label>
                          </div>
                        )}
                      />
                    </div>

                    {/* Tetap dipasang (hanya disembunyikan) → urutan fokus galat = urutan tampilan. */}
                    <div hidden={!row?.strengthSet} className="grid gap-3 @xl/form:grid-cols-2">
                      <StrengthPart
                        label="Jumlah bahan"
                        hint="numerator"
                        valueProps={register(`ingredients.${index}.numValue`)}
                        valueError={err?.numValue?.message}
                        unitName={`ingredients.${index}.numUnit`}
                        unitError={err?.numUnit?.message}
                        unitOptions={NUM_CHOICES}
                        unitLabel={unitOf(NUM_UNITS, row?.numUnit)?.label}
                        control={control}
                        placeholder="mis. 500"
                      />
                      <StrengthPart
                        label="Per jumlah sediaan"
                        hint="denominator — mis. 1 tablet, 1 mL"
                        valueProps={register(`ingredients.${index}.denValue`)}
                        valueError={err?.denValue?.message}
                        unitName={`ingredients.${index}.denUnit`}
                        unitError={err?.denUnit?.message}
                        unitOptions={DEN_CHOICES}
                        unitLabel={unitOf(DEN_UNITS, row?.denUnit)?.label}
                        control={control}
                        placeholder="mis. 1"
                      />
                    </div>
                  </li>
                );
              })}
            </ol>
            {listError && (
              <p id={listErrorId} role="alert" className="text-xs text-destructive">
                {listError}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button
                ref={addIngredientRef}
                type="button"
                variant="secondary"
                size="xs"
                aria-disabled={atMax || undefined}
                aria-describedby={listError ? listErrorId : undefined}
                onClick={() => {
                  if (atMax) return;
                  appendIngredient(blankIngredient(), { shouldFocus: true, focusName: `ingredients.${ingredientCount}.kfaCode` });
                  revalidate("ingredients");
                }}
                className={cn(atMax && "cursor-not-allowed opacity-60")}
              >
                <PlusIcon aria-hidden data-icon="inline-start" />
                Tambah bahan
              </Button>
              <span className="text-xs text-muted-foreground tabular-nums">
                {ingredientCount}/{MAX_INGREDIENTS} bahan
              </span>
            </div>
          </fieldset>

          <FormSection title="Identitas lain" description="Opsional — SIMGOS mengisi identifier, tetapi tidak pernah mengisi pabrik.">
            <FormField
              label="Identifier lokal"
              hint={`Sistem otomatis: sys-ids.kemkes.go.id/medication/${ORG_ID || "{ORG_ID}"}`}
              error={errors.identifierValue?.message}
            >
              {(a) => <Input {...a} {...ID_INPUT} {...register("identifierValue")} placeholder="mis. kode barang farmasi" className={MONO} />}
            </FormField>
            <Controller
              control={control}
              name="manufacturerSet"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch
                    id={manufacturerSwitchId}
                    ref={field.ref}
                    size="sm"
                    checked={field.value}
                    onBlur={field.onBlur}
                    onCheckedChange={(on) => {
                      field.onChange(on);
                      revalidate("manufacturerId");
                    }}
                  />
                  <Label htmlFor={manufacturerSwitchId} className="text-xs font-normal">
                    Sertakan pabrik <span className="text-muted-foreground">(manufacturer · Organization)</span>
                  </Label>
                </div>
              )}
            />
            <div hidden={!watched.manufacturerSet} className="rounded-lg bg-muted/40 p-3 dark:bg-input/20">
              <FormField label="Pabrik" required hint="ID Organization Satu Sehat" error={errors.manufacturerId?.message}>
                {(a) => (
                  <RefInput {...a} prefix="Organization/" {...register("manufacturerId")} placeholder="ID Organization" className={ON_TINT} />
                )}
              </FormField>
            </div>
          </FormSection>

          <MedicationDigest digest={formDigest} />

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
          <MedicationDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "Medication", … }'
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

type UnitName = `ingredients.${number}.numUnit` | `ingredients.${number}.denUnit`;

/** Satu sisi kekuatan: nilai (dengan satuan terpilih sebagai addon) + pilihan satuan. */
function StrengthPart({
  label,
  hint,
  valueProps,
  valueError,
  unitName,
  unitError,
  unitOptions,
  unitLabel,
  control,
  placeholder,
}: {
  label: string;
  hint: string;
  valueProps: UseFormRegisterReturn;
  valueError?: string;
  unitName: UnitName;
  unitError?: string;
  unitOptions: readonly ChoiceOption[];
  unitLabel?: string;
  control: Control<MedicationFormValues>;
  placeholder: string;
}) {
  return (
    <div className="space-y-2 rounded-md p-2.5 ring-1 ring-foreground/8 dark:ring-foreground/10">
      <FormField label={label} required hint={hint} error={valueError}>
        {(a) => (
          <InputGroup className={ON_TINT}>
            <InputGroupInput
              {...a}
              {...valueProps}
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="next"
              placeholder={placeholder}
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
      <Controller
        control={control}
        name={unitName}
        render={({ field }) => (
          <FormField label="Satuan" required error={unitError}>
            {(a) => (
              <ChoiceField
                {...a}
                ref={field.ref}
                variant="pills"
                options={unitOptions}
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

export default function MedicationForm({ method, onSubmit, loading, autofillRaw }: ResourceFormProps<MedicationPayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: MedicationPayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
