"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalculatorIcon } from "lucide-react";
import {
  Controller,
  useForm,
  useWatch,
  type FieldErrors,
  type FieldPath,
  type Resolver,
  type UseFormReturn,
} from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  medicationDispenseFormSchema,
  medicationDispenseGetSchema,
  type MdCategory,
  type MdStatus,
  type MedicationDispenseFormValues,
  type MedicationDispenseGetValues,
} from "@/app/lib/schemas/medication-dispense.schema";
import { parseDecimal, parsePositiveInt } from "@/app/lib/schemas/medication-request.schema";
import type { MedicationDispensePayload } from "@/app/lib/types/fhir";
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
import {
  DosageFields,
  FieldSwitch,
  ON_TINT,
  QuantityPart,
  TINT_PANEL,
  buildDosageInstruction,
  quantityPayload,
  suggestTotal,
  templateDosageValues,
  type DosageFieldValues,
} from "@/app/components/modules/medication-request/DosageFields";
import {
  DOSAGE_TEMPLATES,
  DOSE_RATE_SYSTEM,
  ORG_ID,
  QTY_UNITS,
  ROUTE_SYSTEM,
  UCUM,
  prescriptionItemSystem,
  prescriptionSystem,
  quantityText,
  unitOf,
  type DosageTemplate,
} from "@/app/components/modules/medication-request/medication-request-options";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { cn } from "@/lib/utils";
import {
  MedicationDispenseDigest,
  digestMedicationDispense,
  useMedicationDispenseDigest,
} from "./MedicationDispenseDigest";
import {
  DISPENSE_CATEGORY_OPTIONS,
  DISPENSE_CATEGORY_SYSTEM,
  DISPENSE_STATUS_OPTIONS,
  dispenseCategoryMeta,
  dispenseStatusMeta,
} from "./medication-dispense-options";

const ENDPOINT = "/MedicationDispense";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const MONO = "font-mono text-xs md:text-xs";

/** Contoh payload — bentuk penyerahan SIMGOS yang diterima. Ganti referensinya sebelum kirim. */
const EXAMPLE_MD = JSON.stringify(
  {
    resourceType: "MedicationDispense",
    identifier: [
      { system: prescriptionSystem(ORG_ID), use: "official", value: "1410103011226120800" },
      { system: prescriptionItemSystem(ORG_ID), use: "official", value: "141010301122612080001" },
    ],
    status: "completed",
    category: { coding: [{ system: DISPENSE_CATEGORY_SYSTEM, code: "outpatient", display: "Outpatient" }] },
    medicationReference: {
      reference: "Medication/00000000-0000-0000-0000-000000000000",
      display: "Paracetamol 500 mg Tablet (TRIFA RAYA LABORATORIES)",
    },
    subject: { reference: "Patient/PXXXXXXXXXX", display: "Nama pasien" },
    context: { reference: "Encounter/00000000-0000-0000-0000-000000000000" },
    performer: [{ actor: { reference: "Practitioner/10000000000", display: "Nama apoteker" } }],
    location: { reference: "Location/00000000-0000-0000-0000-000000000000", display: "DEPO FARMASI" },
    authorizingPrescription: [{ reference: "MedicationRequest/00000000-0000-0000-0000-000000000000" }],
    quantity: { value: 15, unit: "TAB", system: QTY_UNITS[0].system, code: "TAB" },
    daysSupply: { value: 5, unit: "Day", system: UCUM, code: "d" },
    whenPrepared: "2026-12-09T10:20:00+08:00",
    whenHandedOver: "2026-12-09T10:20:00+08:00",
    dosageInstruction: [
      {
        sequence: 1,
        text: "3 x 1 tablet sesudah makan",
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
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902): tandai penyerahan salah input. */
const EXAMPLE_PATCH = JSON.stringify([{ op: "replace", path: "/status", value: "entered-in-error" }], null, 2);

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
  } = useForm<MedicationDispenseGetValues>({
    resolver: yupResolver(medicationDispenseGetSchema) as unknown as Resolver<MedicationDispenseGetValues>,
    defaultValues: { medicationDispenseId: "", patientId: "", requestId: "" },
  });

  const onValid = (data: MedicationDispenseGetValues) => {
    if (data.medicationDispenseId) {
      onSubmit({ resourceId: data.medicationDispenseId });
      return;
    }
    if (!data.patientId && !data.requestId) {
      setError("medicationDispenseId", { message: "Isi ID, atau cari dengan pasien / resep" });
      setFocus("medicationDispenseId");
      return;
    }
    onSubmit({
      queryParams: {
        subject: data.patientId ? `Patient/${data.patientId}` : undefined,
        prescription: data.requestId ? `MedicationRequest/${data.requestId}` : undefined,
      },
    });
  };

  return (
    <search aria-label="Cari MedicationDispense" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu penyerahan, atau cari semua penyerahan milik pasien / satu resep."
        >
          <FormField
            label="ID MedicationDispense"
            hint="Opsional — bila diisi, parameter lain diabaikan"
            error={errors.medicationDispenseId?.message}
          >
            {(a) => (
              <Input {...a} {...ID_INPUT} {...register("medicationDispenseId")} placeholder="UUID MedicationDispense" className={MONO} />
            )}
          </FormField>
          <div className="grid gap-3 @md/form:grid-cols-2">
            <FormField label="Pasien" hint="subject" error={errors.patientId?.message}>
              {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
            </FormField>
            <FormField label="Resep" hint="prescription" error={errors.requestId?.message}>
              {(a) => <RefInput {...a} prefix="MedicationRequest/" {...register("requestId")} placeholder="UUID MedicationRequest" />}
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

const choicesOf = <V extends string>(opts: readonly { value: V; label: string; icon?: ChoiceOption["icon"] }[]) =>
  opts.map((o) => ({ value: o.value, label: o.label, ...(o.icon ? { icon: o.icon } : {}) })) as ChoiceOption<V>[];

const STATUS_CHOICES = choicesOf<MdStatus>(DISPENSE_STATUS_OPTIONS);
const CATEGORY_CHOICES = choicesOf<MdCategory>(DISPENSE_CATEGORY_OPTIONS);

/** Jumlah serah dari templat (aturan pakai diisi DosageFields). */
function templateQuantity(t: DosageTemplate): Partial<MedicationDispenseFormValues> {
  return t.dispense
    ? { quantityValue: String(t.dispense.value), quantityUnit: t.dispense.unit, supplyDays: String(t.dispense.days) }
    : { quantityUnit: t.dose?.unit ?? "TAB" };
}

const FIRST = DOSAGE_TEMPLATES[0];

const baseDefaults = (): MedicationDispenseFormValues => ({
  medicationDispenseId: "",
  prescriptionNo: "",
  itemNo: "",
  medicationId: "",
  medicationDisplay: "",
  patientId: "",
  patientDisplay: "",
  encounterId: "",
  requestId: "",
  performerId: "",
  performerDisplay: "",
  locationId: "",
  locationDisplay: "",
  status: "completed",
  category: "outpatient",
  whenPrepared: nowWallClock(),
  handedSame: true,
  whenHandedOver: "",
  quantityValue: "",
  quantityUnit: "TAB",
  supplyDays: "",
  // Aturan pakai & jumlah diisi templat pertama (SIMGOS selalu punya jadwal & dosis).
  ...templateDosageValues(FIRST),
  ...templateQuantity(FIRST),
});

type Values = Partial<MedicationDispenseFormValues>;

/** Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai ringkasan langsung). */
function buildPayload(data: Values, method: HttpMethod): MedicationDispensePayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.medicationDispenseId);
  const rx = t(data.prescriptionNo);
  const item = t(data.itemNo);
  const med = t(data.medicationId);
  const patient = t(data.patientId);
  const encounter = t(data.encounterId);
  const request = t(data.requestId);
  const performer = t(data.performerId);
  const location = t(data.locationId);
  const category = dispenseCategoryMeta(data.category);
  const qty = parseDecimal(data.quantityValue);
  const days = parsePositiveInt(data.supplyDays);
  const prepared = wallClockToIso(data.whenPrepared) ?? "";
  const handed = data.handedSame ? prepared : (wallClockToIso(data.whenHandedOver) ?? "");

  const identifier = [
    rx && { system: prescriptionSystem(ORG_ID), use: "official", value: rx },
    item && { system: prescriptionItemSystem(ORG_ID), use: "official", value: item },
  ].filter(Boolean) as { system: string; use: string; value: string }[];

  return {
    resourceType: "MedicationDispense",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    ...(identifier.length > 0 ? { identifier } : {}),
    status: data.status ?? "completed",
    ...(category ? { category: { coding: [{ system: DISPENSE_CATEGORY_SYSTEM, code: category.value, display: category.display }] } } : {}),
    medicationReference: {
      reference: med ? `Medication/${med}` : "",
      ...(t(data.medicationDisplay) ? { display: t(data.medicationDisplay) } : {}),
    },
    subject: { reference: patient ? `Patient/${patient}` : "", ...(t(data.patientDisplay) ? { display: t(data.patientDisplay) } : {}) },
    context: { reference: encounter ? `Encounter/${encounter}` : "" },
    performer: [
      {
        actor: {
          reference: performer ? `Practitioner/${performer}` : "",
          ...(t(data.performerDisplay) ? { display: t(data.performerDisplay) } : {}),
        },
      },
    ],
    ...(location
      ? { location: { reference: `Location/${location}`, ...(t(data.locationDisplay) ? { display: t(data.locationDisplay) } : {}) } }
      : {}),
    authorizingPrescription: [{ reference: request ? `MedicationRequest/${request}` : "" }],
    // Isian belum lengkap (ringkasan langsung) boleh tanpa value — skema menjaga saat kirim.
    quantity: quantityPayload(qty, data.quantityUnit) as MedicationDispensePayload["quantity"],
    ...(days !== null ? { daysSupply: { value: days, unit: "Day", system: UCUM, code: "d" } } : {}),
    whenPrepared: prepared,
    whenHandedOver: handed,
    dosageInstruction: [buildDosageInstruction(data)],
  };
}

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: MedicationDispensePayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_MD);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);

  const rawDigest = useMedicationDispenseDigest(mode === "raw" && !isPatch ? rawJson : "");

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

  const form = useForm<MedicationDispenseFormValues>({
    resolver: yupResolver(medicationDispenseFormSchema) as unknown as Resolver<MedicationDispenseFormValues>,
    defaultValues: baseDefaults(),
  });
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
  } = form;

  const watched = useWatch({ control }) as Values;
  const formDigest = useMemo(
    () => (mode === "form" ? digestMedicationDispense(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );

  const suggested = suggestTotal(watched, watched.supplyDays, watched.quantityUnit);
  const currentQty = parseDecimal(watched.quantityValue);

  const revalidate = (...names: FieldPath<MedicationDispenseFormValues>[]) => {
    if (submitCount > 0) void trigger(names);
  };

  const applyQuantityTemplate = (tp: DosageTemplate) => {
    for (const [k, v] of Object.entries(templateQuantity(tp))) {
      setValue(k as keyof MedicationDispenseFormValues, v as never, { shouldDirty: true });
    }
    revalidate("quantityValue", "supplyDays");
  };

  const onValidForm = (data: MedicationDispenseFormValues) => {
    if (method === "PUT" && !data.medicationDispenseId) {
      setError("medicationDispenseId", { message: "ID MedicationDispense wajib untuk PUT" });
      setFocus("medicationDispenseId");
      return;
    }
    onSubmit({
      payload: buildPayload(data, method),
      resourceId: method === "PUT" ? data.medicationDispenseId : undefined,
    });
  };

  // PUT tanpa ID ikut dilaporkan meski isian lain juga galat → fokus ke ID (kolom teratas).
  const onInvalidForm = () => {
    if (method === "PUT" && !getValues("medicationDispenseId").trim()) {
      setError("medicationDispenseId", { message: "ID MedicationDispense wajib untuk PUT" });
      // Kolom ID didaftarkan belakangan (muncul saat pindah ke PUT) → RHF memfokuskan
      // galat lain lebih dulu; pindahkan fokus setelahnya.
      window.setTimeout(() => setFocus("medicationDispenseId"), 0);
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
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "MedicationDispense") {
      error = 'Payload harus berupa objek dengan "resourceType": "MedicationDispense". Untuk JSON Patch, pilih metode PATCH.';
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
      setRawIdError(`ID MedicationDispense wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as MedicationDispensePayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;

  const idField = (
    <FormField
      label="ID MedicationDispense"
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
          placeholder="UUID MedicationDispense"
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
          operasi yang hanya mengubah bagian tertentu. Contoh di bawah menandai penyerahan salah input —{" "}
          <code className="font-mono text-[11px]">replace /status</code> menjadi{" "}
          <code className="font-mono text-[11px]">entered-in-error</code>.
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
          placeholder='[{ "op": "replace", "path": "/status", "value": "entered-in-error" }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status, /quantity/value, atau /dosageInstruction/0/text."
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
              <FormField label="ID MedicationDispense" required hint={UUID_HINT} error={errors.medicationDispenseId?.message}>
                {(a) => (
                  <Input {...a} {...ID_INPUT} {...register("medicationDispenseId")} placeholder="UUID MedicationDispense" className={MONO} />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Obat, pasien & resep"
            description="Obat (Medication), Encounter, dan resep (MedicationRequest) harus sudah terkirim — penyerahan merujuk ID Satu Sehat ketiganya."
          >
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <FormField label="Obat" required hint="medicationReference" error={errors.medicationId?.message}>
                {(a) => <RefInput {...a} prefix="Medication/" {...register("medicationId")} placeholder="UUID Medication" />}
              </FormField>
              <FormField label="Nama obat" hint="Opsional — display" error={errors.medicationDisplay?.message}>
                {(a) => <Input {...a} {...register("medicationDisplay")} autoComplete="off" placeholder="mis. Paracetamol 500 mg Tablet" />}
              </FormField>
              <FormField label="Pasien" required hint="subject" error={errors.patientId?.message}>
                {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
              </FormField>
              <FormField label="Nama pasien" hint="Opsional" error={errors.patientDisplay?.message}>
                {(a) => <Input {...a} {...register("patientDisplay")} autoComplete="off" placeholder="Nama lengkap" />}
              </FormField>
              <FormField label="Encounter" required hint="context — kunjungan saat obat diserahkan" error={errors.encounterId?.message}>
                {(a) => <RefInput {...a} prefix="Encounter/" {...register("encounterId")} placeholder="UUID Encounter" />}
              </FormField>
              <FormField label="Resep" required hint="authorizingPrescription — Rule 10393" error={errors.requestId?.message}>
                {(a) => <RefInput {...a} prefix="MedicationRequest/" {...register("requestId")} placeholder="UUID MedicationRequest" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection
            title="Aturan pakai"
            description="SIMGOS selalu mengirim jadwal & dosis dari signa resep; teks aturan pakai sering kosong."
          >
            <DosageFields
              form={form as unknown as UseFormReturn<DosageFieldValues>}
              templateHint="Mengisi rute, teks, jadwal, dosis, dan jumlah — bisa diubah setelahnya"
              onTemplate={applyQuantityTemplate}
            />
          </FormSection>

          <FormSection
            title="Penyerahan"
            description="Apoteker penyerah, waktu, dan jumlah. Satuan selalu bersistem (bentuk sediaan / UCUM) — satuan tanpa sistem ditolak Satu Sehat (Rule 10050)."
          >
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <FormField label="Apoteker" required hint="performer — petugas farmasi" error={errors.performerId?.message}>
                {(a) => <RefInput {...a} prefix="Practitioner/" {...register("performerId")} placeholder="ID IHS apoteker" />}
              </FormField>
              <FormField label="Nama apoteker" hint="Opsional" error={errors.performerDisplay?.message}>
                {(a) => <Input {...a} {...register("performerDisplay")} autoComplete="off" placeholder="Nama apoteker" />}
              </FormField>
              <FormField label="Lokasi" hint="Opsional — depo farmasi (location)" error={errors.locationId?.message}>
                {(a) => <RefInput {...a} prefix="Location/" {...register("locationId")} placeholder="UUID Location" />}
              </FormField>
              <FormField label="Nama lokasi" hint="Opsional" error={errors.locationDisplay?.message}>
                {(a) => <Input {...a} {...register("locationDisplay")} autoComplete="off" placeholder="mis. DEPO FARMASI" />}
              </FormField>
            </div>

            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <Controller
                control={control}
                name="whenPrepared"
                render={({ field }) => (
                  <FormField label="Waktu disiapkan" required hint="whenPrepared" error={errors.whenPrepared?.message}>
                    {(a) => (
                      <DateTimeField
                        {...a}
                        ref={field.ref}
                        value={field.value}
                        onChange={(v) => {
                          field.onChange(v);
                          revalidate("whenHandedOver");
                        }}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
              <div className="space-y-3 @md/form:pt-6">
                <FieldSwitch
                  control={control}
                  name="handedSame"
                  label={
                    <>
                      Diserahkan saat disiapkan <span className="text-muted-foreground">(seperti SIMGOS)</span>
                    </>
                  }
                  onToggle={() => revalidate("whenHandedOver")}
                />
              </div>
            </div>
            <div hidden={watched.handedSame} className={TINT_PANEL}>
              <Controller
                control={control}
                name="whenHandedOver"
                render={({ field }) => (
                  <FormField
                    label="Waktu diserahkan"
                    required
                    hint="whenHandedOver — tidak boleh sebelum waktu disiapkan"
                    error={errors.whenHandedOver?.message}
                  >
                    {(a) => (
                      <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                    )}
                  </FormField>
                )}
              />
            </div>

            <div className={cn(TINT_PANEL, "space-y-3")}>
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
              <FormField label="Lama pemakaian" hint="daysSupply — opsional" error={errors.supplyDays?.message}>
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

            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <FormField label="Status" required hint={dispenseStatusMeta(field.value)?.hint} error={errors.status?.message}>
                  {(a) => (
                    <ChoiceField {...a} ref={field.ref} variant="pills" options={STATUS_CHOICES} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                  )}
                </FormField>
              )}
            />
            <Controller
              control={control}
              name="category"
              render={({ field }) => (
                <FormField label="Kategori" required hint={dispenseCategoryMeta(field.value)?.hint} error={errors.category?.message}>
                  {(a) => (
                    <ChoiceField {...a} ref={field.ref} variant="pills" options={CATEGORY_CHOICES} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                  )}
                </FormField>
              )}
            />
          </FormSection>

          <FormSection title="Nomor resep" description="Opsional — identifier seperti SIMGOS (nomor kunjungan farmasi & item resep).">
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField
                label="No. resep"
                hint={`identifier — sistem prescription/${ORG_ID || "{ORG_ID}"}`}
                error={errors.prescriptionNo?.message}
              >
                {(a) => <Input {...a} {...ID_INPUT} {...register("prescriptionNo")} placeholder="mis. nomor kunjungan farmasi" className={MONO} />}
              </FormField>
              <FormField label="No. item resep" hint="identifier — sistem prescription-item" error={errors.itemNo?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("itemNo")} placeholder="mis. nomor order resep + urutan" className={MONO} />}
              </FormField>
            </div>
          </FormSection>

          <MedicationDispenseDigest digest={formDigest} />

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
          <MedicationDispenseDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "MedicationDispense", … }'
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

export default function MedicationDispenseForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: ResourceFormProps<MedicationDispensePayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: MedicationDispensePayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
