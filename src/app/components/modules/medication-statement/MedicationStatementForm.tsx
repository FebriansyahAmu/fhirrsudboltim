"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  medicationStatementFormSchema,
  medicationStatementGetSchema,
  type MedicationStatementFormValues,
  type MedicationStatementGetValues,
  type MsCategory,
  type MsSource,
  type MsStatus,
} from "@/app/lib/schemas/medication-statement.schema";
import type { MedicationStatementPayload } from "@/app/lib/types/fhir";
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
  TINT_PANEL,
  buildDosageInstruction,
  templateDosageValues,
  type DosageFieldValues,
} from "@/app/components/modules/medication-request/DosageFields";
import { DOSAGE_TEMPLATES, ROUTE_SYSTEM } from "@/app/components/modules/medication-request/medication-request-options";
import { Input } from "@/components/ui/input";
import {
  MedicationStatementDigest,
  digestMedicationStatement,
  useMedicationStatementDigest,
} from "./MedicationStatementDigest";
import {
  STATEMENT_CATEGORY_OPTIONS,
  STATEMENT_CATEGORY_SYSTEM,
  STATEMENT_SOURCE_OPTIONS,
  STATEMENT_STATUS_OPTIONS,
  statementCategoryMeta,
  statementStatusMeta,
} from "./medication-statement-options";

const ENDPOINT = "/MedicationStatement";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const MONO = "font-mono text-xs md:text-xs";

/** Contoh payload — bentuk riwayat SIMGOS yang diterima. Ganti referensinya sebelum kirim. */
const EXAMPLE_MS = JSON.stringify(
  {
    resourceType: "MedicationStatement",
    status: "completed",
    category: { coding: [{ system: STATEMENT_CATEGORY_SYSTEM, code: "outpatient", display: "Outpatient" }] },
    medicationReference: {
      reference: "Medication/00000000-0000-0000-0000-000000000000",
      display: "Paracetamol 500 mg Tablet (TRIFA RAYA LABORATORIES)",
    },
    subject: { reference: "Patient/PXXXXXXXXXX", display: "Nama pasien" },
    context: { reference: "Encounter/00000000-0000-0000-0000-000000000000" },
    effectiveDateTime: "2026-12-09T10:20:00+08:00",
    dateAsserted: "2026-12-09T10:20:00+08:00",
    informationSource: { reference: "Patient/PXXXXXXXXXX", display: "Nama pasien" },
    dosage: [
      {
        sequence: 1,
        text: "3 x 1 tablet sesudah makan",
        timing: { repeat: { frequency: 3, period: 1, periodUnit: "d" } },
        route: { coding: [{ system: ROUTE_SYSTEM, code: "O", display: "Oral" }] },
      },
    ],
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902): tandai riwayat salah input. */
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
  } = useForm<MedicationStatementGetValues>({
    resolver: yupResolver(medicationStatementGetSchema) as unknown as Resolver<MedicationStatementGetValues>,
    defaultValues: { medicationStatementId: "", patientId: "", encounterId: "" },
  });

  const onValid = (data: MedicationStatementGetValues) => {
    if (data.medicationStatementId) {
      onSubmit({ resourceId: data.medicationStatementId });
      return;
    }
    if (!data.patientId && !data.encounterId) {
      setError("medicationStatementId", { message: "Isi ID, atau cari dengan pasien / Encounter" });
      setFocus("medicationStatementId");
      return;
    }
    onSubmit({
      queryParams: {
        subject: data.patientId ? `Patient/${data.patientId}` : undefined,
        context: data.encounterId ? `Encounter/${data.encounterId}` : undefined,
      },
    });
  };

  return (
    <search aria-label="Cari MedicationStatement" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu riwayat, atau cari semua riwayat obat milik pasien / satu kunjungan."
        >
          <FormField
            label="ID MedicationStatement"
            hint="Opsional — bila diisi, parameter lain diabaikan"
            error={errors.medicationStatementId?.message}
          >
            {(a) => (
              <Input {...a} {...ID_INPUT} {...register("medicationStatementId")} placeholder="UUID MedicationStatement" className={MONO} />
            )}
          </FormField>
          <div className="grid gap-3 @md/form:grid-cols-2">
            <FormField label="Pasien" hint="subject" error={errors.patientId?.message}>
              {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
            </FormField>
            <FormField label="Encounter" hint="context" error={errors.encounterId?.message}>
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

const choicesOf = <V extends string>(opts: readonly { value: V; label: string; icon?: ChoiceOption["icon"] }[]) =>
  opts.map((o) => ({ value: o.value, label: o.label, ...(o.icon ? { icon: o.icon } : {}) })) as ChoiceOption<V>[];

const STATUS_CHOICES = choicesOf<MsStatus>(STATEMENT_STATUS_OPTIONS);
const CATEGORY_CHOICES = choicesOf<MsCategory>(STATEMENT_CATEGORY_OPTIONS);
const SOURCE_CHOICES = choicesOf<MsSource>(STATEMENT_SOURCE_OPTIONS);

const baseDefaults = (): MedicationStatementFormValues => ({
  medicationStatementId: "",
  medicationId: "",
  medicationDisplay: "",
  patientId: "",
  patientDisplay: "",
  encounterId: "",
  status: "completed",
  category: "outpatient",
  effectiveAt: nowWallClock(),
  assertedSame: true,
  assertedAt: "",
  source: "patient",
  sourcePractitionerId: "",
  // Aturan pakai diisi templat pertama (SIMGOS selalu punya jadwal dari signa).
  ...templateDosageValues(DOSAGE_TEMPLATES[0]),
});

type Values = Partial<MedicationStatementFormValues>;

/** Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai ringkasan langsung). */
function buildPayload(data: Values, method: HttpMethod): MedicationStatementPayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.medicationStatementId);
  const med = t(data.medicationId);
  const patient = t(data.patientId);
  const encounter = t(data.encounterId);
  const category = statementCategoryMeta(data.category);
  const effective = wallClockToIso(data.effectiveAt) ?? "";
  const asserted = data.assertedSame ? effective : (wallClockToIso(data.assertedAt) ?? "");
  const subject = {
    reference: patient ? `Patient/${patient}` : "",
    ...(t(data.patientDisplay) ? { display: t(data.patientDisplay) } : {}),
  };
  const practitioner = t(data.sourcePractitionerId);

  // Tanpa dosis → buang doseAndRate (SIMGOS hanya mengirim teks + jadwal).
  const { doseAndRate, ...dosageRest } = buildDosageInstruction(data);
  const dosage = data.doseSet ? { ...dosageRest, doseAndRate } : dosageRest;

  return {
    resourceType: "MedicationStatement",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    status: data.status ?? "completed",
    ...(category ? { category: { coding: [{ system: STATEMENT_CATEGORY_SYSTEM, code: category.value, display: category.display }] } } : {}),
    medicationReference: {
      reference: med ? `Medication/${med}` : "",
      ...(t(data.medicationDisplay) ? { display: t(data.medicationDisplay) } : {}),
    },
    subject,
    context: { reference: encounter ? `Encounter/${encounter}` : "" },
    effectiveDateTime: effective,
    ...(asserted ? { dateAsserted: asserted } : {}),
    informationSource:
      data.source === "practitioner" ? { reference: practitioner ? `Practitioner/${practitioner}` : "" } : subject,
    dosage: [dosage],
  };
}

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: MedicationStatementPayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_MS);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);

  const rawDigest = useMedicationStatementDigest(mode === "raw" && !isPatch ? rawJson : "");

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

  const form = useForm<MedicationStatementFormValues>({
    resolver: yupResolver(medicationStatementFormSchema) as unknown as Resolver<MedicationStatementFormValues>,
    defaultValues: baseDefaults(),
  });
  const {
    register,
    control,
    handleSubmit,
    getValues,
    setError,
    setFocus,
    trigger,
    formState: { errors, submitCount },
  } = form;

  const watched = useWatch({ control }) as Values;
  const formDigest = useMemo(
    () => (mode === "form" ? digestMedicationStatement(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );

  const revalidate = (...names: FieldPath<MedicationStatementFormValues>[]) => {
    if (submitCount > 0) void trigger(names);
  };

  const onValidForm = (data: MedicationStatementFormValues) => {
    if (method === "PUT" && !data.medicationStatementId) {
      setError("medicationStatementId", { message: "ID MedicationStatement wajib untuk PUT" });
      setFocus("medicationStatementId");
      return;
    }
    onSubmit({
      payload: buildPayload(data, method),
      resourceId: method === "PUT" ? data.medicationStatementId : undefined,
    });
  };

  // PUT tanpa ID ikut dilaporkan meski isian lain juga galat → fokus ke ID (kolom teratas).
  const onInvalidForm = () => {
    if (method === "PUT" && !getValues("medicationStatementId").trim()) {
      setError("medicationStatementId", { message: "ID MedicationStatement wajib untuk PUT" });
      // Kolom ID didaftarkan belakangan (muncul saat pindah ke PUT) → RHF memfokuskan
      // galat lain lebih dulu; pindahkan fokus setelahnya.
      window.setTimeout(() => setFocus("medicationStatementId"), 0);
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
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "MedicationStatement") {
      error = 'Payload harus berupa objek dengan "resourceType": "MedicationStatement". Untuk JSON Patch, pilih metode PATCH.';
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
      setRawIdError(`ID MedicationStatement wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as MedicationStatementPayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;

  const idField = (
    <FormField
      label="ID MedicationStatement"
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
          placeholder="UUID MedicationStatement"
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
          operasi yang hanya mengubah bagian tertentu. Contoh di bawah menandai riwayat salah input —{" "}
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
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status, /effectiveDateTime, atau /dosage/0/text."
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
              <FormField label="ID MedicationStatement" required hint={UUID_HINT} error={errors.medicationStatementId?.message}>
                {(a) => (
                  <Input {...a} {...ID_INPUT} {...register("medicationStatementId")} placeholder="UUID MedicationStatement" className={MONO} />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Obat & pasien"
            description="Obat (Medication) dan Encounter harus sudah terkirim — riwayat merujuk ID Satu Sehat keduanya."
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
            </div>
          </FormSection>

          <FormSection
            title="Pernyataan"
            description="Status pemakaian, kategori, waktu, dan sumber informasi. SIMGOS mengisi waktu pakai = waktu dicatat (tanggal keluar kunjungan) dan sumber = pasien."
          >
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <Controller
                control={control}
                name="effectiveAt"
                render={({ field }) => (
                  <FormField label="Waktu pakai" required hint="effectiveDateTime" error={errors.effectiveAt?.message}>
                    {(a) => (
                      <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                    )}
                  </FormField>
                )}
              />
              <div className="space-y-3 @md/form:pt-6">
                <FieldSwitch
                  control={control}
                  name="assertedSame"
                  label={
                    <>
                      Dicatat saat dipakai <span className="text-muted-foreground">(seperti SIMGOS)</span>
                    </>
                  }
                  onToggle={() => revalidate("assertedAt")}
                />
              </div>
            </div>
            <div hidden={watched.assertedSame} className={TINT_PANEL}>
              <Controller
                control={control}
                name="assertedAt"
                render={({ field }) => (
                  <FormField label="Waktu dicatat" required hint="dateAsserted — kapan pernyataan ini dibuat" error={errors.assertedAt?.message}>
                    {(a) => (
                      <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                    )}
                  </FormField>
                )}
              />
            </div>

            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <FormField label="Status" required hint={statementStatusMeta(field.value)?.hint} error={errors.status?.message}>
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
                <FormField label="Kategori" required hint={statementCategoryMeta(field.value)?.hint} error={errors.category?.message}>
                  {(a) => (
                    <ChoiceField {...a} ref={field.ref} variant="pills" options={CATEGORY_CHOICES} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                  )}
                </FormField>
              )}
            />
            <Controller
              control={control}
              name="source"
              render={({ field }) => (
                <FormField
                  label="Sumber informasi"
                  required
                  hint={STATEMENT_SOURCE_OPTIONS.find((o) => o.value === field.value)?.hint}
                  error={errors.source?.message}
                >
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={SOURCE_CHOICES}
                      value={field.value}
                      onChange={(v) => {
                        field.onChange(v);
                        revalidate("sourcePractitionerId");
                      }}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            <div hidden={watched.source !== "practitioner"} className={TINT_PANEL}>
              <FormField
                label="Tenaga kesehatan"
                required
                hint="informationSource — Practitioner yang mencatat"
                error={errors.sourcePractitionerId?.message}
              >
                {(a) => <RefInput {...a} prefix="Practitioner/" {...register("sourcePractitionerId")} placeholder="ID IHS tenaga kesehatan" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection
            title="Aturan pakai"
            description="SIMGOS mengirim teks + jadwal dari signa penyerahan (tanpa dosis & rute); teks sering kosong."
          >
            <DosageFields
              form={form as unknown as UseFormReturn<DosageFieldValues>}
              templateHint="Mengisi rute, teks, jadwal, dan dosis — bisa diubah setelahnya"
            />
          </FormSection>

          <MedicationStatementDigest digest={formDigest} />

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
          <MedicationStatementDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "MedicationStatement", … }'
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

export default function MedicationStatementForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: ResourceFormProps<MedicationStatementPayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: MedicationStatementPayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
