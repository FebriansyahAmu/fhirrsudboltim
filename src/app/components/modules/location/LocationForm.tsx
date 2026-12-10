"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Controller,
  useForm,
  useWatch,
  type FieldErrors,
  type FieldPath,
  type Resolver,
} from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import { Building2Icon, FingerprintIcon, HashIcon, NetworkIcon, TextSearchIcon } from "lucide-react";
import {
  locationFormSchema,
  locationGetSchema,
  type LocationFormValues,
  type LocationGetValues,
  type LocationOperationalCode,
  type LocationPhysicalTypeCode,
  type LocationSearchMode,
  type LocationServiceClass,
} from "@/app/lib/schemas/location.schema";
import type { LocationPayload } from "@/app/lib/types/fhir";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LocationDigest, digestLocation, useLocationDigest } from "./LocationDigest";
import {
  MODE_OPTIONS,
  OPERATIONAL_OPTIONS,
  OPERATIONAL_SYSTEM,
  PHYSICAL_TYPE_OPTIONS,
  PHYSICAL_TYPE_SYSTEM,
  SERVICE_CLASS_OPTIONS,
  SERVICE_CLASS_SYSTEM,
  SERVICE_CLASS_URL,
  STATUS_OPTIONS,
  identifierSystem,
  modeMeta,
  operationalMeta,
  physicalTypeMeta,
  serviceClassMeta,
  statusMeta,
} from "./location-options";

const ENDPOINT = "/Location";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const MONO = "font-mono text-xs md:text-xs";
const DECIMAL = { ...ID_INPUT, type: "text", inputMode: "decimal" } as const;

/** Contoh payload — tempat tidur seperti bentukan SIMGOS. Ganti referensinya sebelum kirim. */
const EXAMPLE_LOCATION = JSON.stringify(
  {
    resourceType: "Location",
    identifier: [{ system: identifierSystem(), value: "1-1" }],
    status: "active",
    operationalStatus: { system: OPERATIONAL_SYSTEM, code: "U", display: "Unoccupied" },
    name: "VIP 1, KAMAR VIP, PERAWATAN UMUM VIP",
    mode: "instance",
    physicalType: { coding: [{ system: PHYSICAL_TYPE_SYSTEM, code: "bd", display: "Bed" }] },
    managingOrganization: { reference: "Organization/00000000-0000-0000-0000-000000000000" },
    partOf: { reference: "Location/00000000-0000-0000-0000-000000000000", display: "KAMAR VIP, PERAWATAN UMUM VIP" },
    extension: [
      {
        url: SERVICE_CLASS_URL,
        valueCodeableConcept: { coding: [{ system: SERVICE_CLASS_SYSTEM, code: "vip", display: "Kelas VIP" }] },
      },
    ],
  },
  null,
  2,
);

/** Templat PATCH (JSON Patch, RFC 6902) — perubahan yang umum untuk lokasi. */
const PATCH_TEMPLATES = {
  occupancy: {
    label: "Hunian tempat tidur",
    note: "mengganti hunian tempat tidur — replace /operationalStatus menjadi Occupied (terisi).",
    ops: [{ op: "replace", path: "/operationalStatus", value: { system: OPERATIONAL_SYSTEM, code: "O", display: "Occupied" } }],
  },
  status: {
    label: "Nonaktifkan",
    note: "menonaktifkan lokasi — replace /status menjadi inactive.",
    ops: [{ op: "replace", path: "/status", value: "inactive" }],
  },
  name: {
    label: "Ganti nama",
    note: "mengganti nama lokasi — replace /name.",
    ops: [{ op: "replace", path: "/name", value: "NAMA LOKASI BARU" }],
  },
  serviceClass: {
    label: "Kelas layanan",
    note: "mengganti kelas layanan kamar / tempat tidur — replace /extension.",
    ops: [
      {
        op: "replace",
        path: "/extension",
        value: [
          { url: SERVICE_CLASS_URL, valueCodeableConcept: { coding: [{ system: SERVICE_CLASS_SYSTEM, code: "3", display: "Kelas 3" }] } },
        ],
      },
    ],
  },
} as const;
type PatchTemplate = keyof typeof PATCH_TEMPLATES;
const PATCH_CHOICES: ChoiceOption<PatchTemplate>[] = (Object.keys(PATCH_TEMPLATES) as PatchTemplate[]).map((k) => ({
  value: k,
  label: PATCH_TEMPLATES[k].label,
}));
const patchJsonOf = (k: PatchTemplate) => JSON.stringify(PATCH_TEMPLATES[k].ops, null, 2);

const choicesOf = <V extends string>(opts: readonly { value: V; label: string; icon?: ChoiceOption["icon"] }[]) =>
  opts.map((o) => ({ value: o.value, label: o.label, ...(o.icon ? { icon: o.icon } : {}) })) as ChoiceOption<V>[];

const PHYSICAL_CHOICES = choicesOf<LocationPhysicalTypeCode>(PHYSICAL_TYPE_OPTIONS);
const STATUS_CHOICES = choicesOf(STATUS_OPTIONS);
const MODE_CHOICES = choicesOf(MODE_OPTIONS);
const OPERATIONAL_CHOICES = choicesOf<LocationOperationalCode>(OPERATIONAL_OPTIONS);
const CLASS_CHOICES = [
  { value: "", label: "Tanpa kelas" },
  ...choicesOf<LocationServiceClass>(SERVICE_CLASS_OPTIONS),
] as ChoiceOption<"" | LocationServiceClass>[];

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

const SEARCH_MODES: readonly (ChoiceOption<LocationSearchMode> & { hint: string; field: string; placeholder: string })[] = [
  { value: "id", label: "ID", icon: HashIcon, hint: "Ambil satu lokasi berdasarkan ID Satu Sehat.", field: "ID Location", placeholder: "UUID Location" },
  {
    value: "identifier",
    label: "Kode lokasi",
    icon: FingerprintIcon,
    hint: "identifier fasilitas — SIMGOS: kode ruangan, atau <id>-<induk> untuk kamar & tempat tidur.",
    field: "Kode lokasi",
    placeholder: "mis. 101020204 atau 1-1",
  },
  { value: "name", label: "Nama", icon: TextSearchIcon, hint: "Nama lokasi (awal kata cukup).", field: "Nama lokasi", placeholder: "mis. PERAWATAN UMUM" },
  {
    value: "organization",
    label: "Pengelola",
    icon: Building2Icon,
    hint: "Semua lokasi yang dikelola satu Organization.",
    field: "ID Organization",
    placeholder: "UUID Organization",
  },
  {
    value: "partof",
    label: "Induk",
    icon: NetworkIcon,
    hint: "Semua lokasi di bawah satu lokasi induk, mis. tempat tidur dalam satu kamar.",
    field: "ID lokasi induk",
    placeholder: "UUID Location induk",
  },
];

function GetForm({
  onSubmit,
  loading,
}: {
  onSubmit: (params: { queryParams?: Record<string, string | undefined>; resourceId?: string }) => void;
  loading: boolean;
}) {
  const {
    register,
    control,
    handleSubmit,
    clearErrors,
    formState: { errors },
  } = useForm<LocationGetValues>({
    resolver: yupResolver(locationGetSchema) as unknown as Resolver<LocationGetValues>,
    defaultValues: { mode: "identifier", value: "" },
  });
  const mode = (useWatch({ control, name: "mode" }) ?? "identifier") as LocationSearchMode;
  const meta = SEARCH_MODES.find((m) => m.value === mode) ?? SEARCH_MODES[0];
  const mono = mode !== "name";

  const onValid = (d: LocationGetValues) => {
    const v = d.value.trim();
    if (d.mode === "id") return onSubmit({ resourceId: v });
    if (d.mode === "identifier") return onSubmit({ queryParams: { identifier: `${identifierSystem()}|${v}` } });
    onSubmit({ queryParams: { [d.mode]: v } });
  };

  return (
    <search aria-label="Cari Location" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection title="Parameter pencarian" description="Pilih cara mencari — isian menyesuaikan.">
          <Controller
            control={control}
            name="mode"
            render={({ field }) => (
              <FormField label="Cari dengan" hint={meta.hint}>
                {(a) => (
                  <ChoiceField
                    {...a}
                    ref={field.ref}
                    variant="pills"
                    options={SEARCH_MODES}
                    value={field.value}
                    onChange={(v) => {
                      field.onChange(v);
                      clearErrors();
                    }}
                    onBlur={field.onBlur}
                  />
                )}
              </FormField>
            )}
          />
          <FormField label={meta.field} required error={errors.value?.message}>
            {(a) =>
              mode === "organization" ? (
                <RefInput {...a} prefix="Organization/" {...register("value")} placeholder={meta.placeholder} />
              ) : mode === "partof" ? (
                <RefInput {...a} prefix="Location/" {...register("value")} placeholder={meta.placeholder} />
              ) : (
                <Input
                  {...a}
                  {...(mono ? ID_INPUT : { autoComplete: "off" })}
                  {...register("value")}
                  placeholder={meta.placeholder}
                  className={mono ? MONO : undefined}
                />
              )
            }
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

const baseDefaults = (): LocationFormValues => ({
  locationId: "",
  identifierValue: "",
  physicalType: "ro",
  name: "",
  description: "",
  status: "active",
  mode: "instance",
  operationalStatus: "",
  serviceClass: "",
  partOfId: "",
  partOfDisplay: "",
  managingOrganizationId: "",
  telecomPhone: "",
  telecomEmail: "",
  telecomUrl: "",
  latitude: "",
  longitude: "",
  altitude: "",
});

type Values = Partial<LocationFormValues>;

/** Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai ringkasan langsung). */
function buildPayload(data: Values, method: HttpMethod): LocationPayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.locationId);
  const pt = physicalTypeMeta(data.physicalType);
  const op = data.physicalType === "bd" ? operationalMeta(data.operationalStatus) : undefined;
  const cls = data.physicalType === "ro" || data.physicalType === "bd" ? serviceClassMeta(data.serviceClass) : undefined;
  const partOf = t(data.partOfId);
  const org = t(data.managingOrganizationId);
  const lat = t(data.latitude);
  const lng = t(data.longitude);
  const alt = t(data.altitude);
  const telecom = [
    t(data.telecomPhone) ? { system: "phone" as const, value: t(data.telecomPhone), use: "work" as const } : null,
    t(data.telecomEmail) ? { system: "email" as const, value: t(data.telecomEmail), use: "work" as const } : null,
    t(data.telecomUrl) ? { system: "url" as const, value: t(data.telecomUrl), use: "work" as const } : null,
  ].filter((x) => x !== null);

  return {
    resourceType: "Location",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    identifier: [{ system: identifierSystem(), value: t(data.identifierValue) }],
    status: data.status ?? "active",
    ...(op ? { operationalStatus: { system: OPERATIONAL_SYSTEM, code: op.value, display: op.display } } : {}),
    name: t(data.name),
    ...(t(data.description) ? { description: t(data.description) } : {}),
    mode: data.mode ?? "instance",
    ...(telecom.length ? { telecom } : {}),
    physicalType: {
      coding: pt ? [{ system: PHYSICAL_TYPE_SYSTEM, code: pt.value, display: pt.display }] : [],
    },
    ...(lat && lng
      ? { position: { latitude: Number(lat), longitude: Number(lng), ...(alt ? { altitude: Number(alt) } : {}) } }
      : {}),
    managingOrganization: { reference: org ? `Organization/${org}` : "" },
    ...(partOf
      ? { partOf: { reference: `Location/${partOf}`, ...(t(data.partOfDisplay) ? { display: t(data.partOfDisplay) } : {}) } }
      : {}),
    ...(cls
      ? {
          extension: [
            {
              url: SERVICE_CLASS_URL,
              valueCodeableConcept: { coding: [{ system: SERVICE_CLASS_SYSTEM, code: cls.value, display: cls.display }] },
            },
          ],
        }
      : {}),
  };
}

/** Urutan fokus galat = urutan tampil di form. */
const FOCUS_ORDER: FieldPath<LocationFormValues>[] = [
  "locationId",
  "physicalType",
  "name",
  "description",
  "identifierValue",
  "status",
  "mode",
  "operationalStatus",
  "serviceClass",
  "partOfId",
  "partOfDisplay",
  "managingOrganizationId",
  "telecomPhone",
  "telecomEmail",
  "telecomUrl",
  "latitude",
  "longitude",
  "altitude",
];

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: LocationPayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_LOCATION);
  const [patchTemplate, setPatchTemplate] = useState<PatchTemplate>("occupancy");
  const [patchJson, setPatchJson] = useState(() => patchJsonOf("occupancy"));
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);

  const rawDigest = useLocationDigest(mode === "raw" && !isPatch ? rawJson : "");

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

  const form = useForm<LocationFormValues>({
    resolver: yupResolver(locationFormSchema) as unknown as Resolver<LocationFormValues>,
    defaultValues: baseDefaults(),
    shouldFocusError: false,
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
    () => (mode === "form" ? digestLocation(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );

  const revalidate = (...names: FieldPath<LocationFormValues>[]) => {
    if (submitCount > 0) void trigger(names);
  };

  const physical = watched.physicalType;
  const isBed = physical === "bd";
  const hasClass = physical === "ro" || isBed;

  // Ganti tipe fisik → hunian hanya untuk tempat tidur (bawaan: Kosong); kelas hanya ruang/tempat tidur.
  const applyPhysical = (next: LocationPhysicalTypeCode) => {
    const opts = { shouldDirty: true } as const;
    setValue("physicalType", next, opts);
    if (next === "bd" && !getValues("operationalStatus")) setValue("operationalStatus", "U", opts);
    if (next !== "bd") setValue("operationalStatus", "", opts);
    if (next !== "ro" && next !== "bd") setValue("serviceClass", "", opts);
    revalidate("physicalType", "operationalStatus", "serviceClass");
  };

  const onValidForm = (data: LocationFormValues) => {
    if (method === "PUT" && !data.locationId.trim()) {
      setError("locationId", { message: "ID Location wajib untuk PUT" });
      setFocus("locationId");
      return;
    }
    onSubmit({ payload: buildPayload(data, method), resourceId: method === "PUT" ? data.locationId.trim() : undefined });
  };

  // Fokus ke galat pertama sesuai urutan tampil (PUT tanpa ID ikut dilaporkan).
  const onInvalidForm = (errs: FieldErrors<LocationFormValues>) => {
    if (method === "PUT" && !getValues("locationId").trim()) {
      setError("locationId", { message: "ID Location wajib untuk PUT" });
      window.setTimeout(() => setFocus("locationId"), 0);
      return;
    }
    const first = FOCUS_ORDER.find((n) => errs[n as keyof LocationFormValues]);
    if (first) setFocus(first);
  };

  const handleRawSubmit = () => {
    const text = isPatch ? patchJson : rawJson;
    const parsed = safeJsonParse(text);
    let error: string | null = null;
    if (parsed === null || typeof parsed !== "object") {
      error = "JSON tidak valid. Periksa tanda kutip, koma, dan kurung.";
    } else if (isPatch) {
      error = patchError(parsed);
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "Location") {
      error = 'Payload harus berupa objek dengan "resourceType": "Location". Untuk JSON Patch, pilih metode PATCH.';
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
      setRawIdError(`ID Location wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as LocationPayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;

  const idField = (
    <FormField
      label="ID Location"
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
          placeholder="UUID Location"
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
        className="@container/form space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          handleRawSubmit();
        }}
      >
        <p className="text-xs text-pretty text-muted-foreground">
          PATCH Satu Sehat memakai <span className="font-medium text-foreground">JSON Patch</span> (RFC 6902): array
          operasi yang hanya mengubah bagian tertentu. Templat terpilih {PATCH_TEMPLATES[patchTemplate].note}
        </p>
        {idField}
        <FormField label="Templat" hint="Mengganti isi JSON Patch di bawah">
          {(a) => (
            <ChoiceField
              {...a}
              variant="pills"
              options={PATCH_CHOICES}
              value={patchTemplate}
              onChange={(k) => {
                setPatchTemplate(k);
                setPatchJson(patchJsonOf(k));
                setRawError(null);
              }}
            />
          )}
        </FormField>
        <RawJsonEditor
          ref={rawRef}
          label="JSON Patch"
          value={patchJson}
          onChange={(v) => {
            setPatchJson(v);
            setRawError(null);
          }}
          error={rawError}
          placeholder='[{ "op": "replace", "path": "/operationalStatus", "value": { … } }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status, /operationalStatus, /name."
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
              <FormField label="ID Location" required hint={UUID_HINT} error={errors.locationId?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("locationId")} placeholder="UUID Location" className={MONO} />}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Lokasi"
            description="SIMGOS: instalasi = Area, poli & kamar rawat inap = Ruang, tempat tidur = Tempat tidur."
          >
            <Controller
              control={control}
              name="physicalType"
              render={({ field }) => (
                <FormField label="Tipe fisik" required hint={physicalTypeMeta(field.value)?.hint} error={errors.physicalType?.message}>
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={PHYSICAL_CHOICES}
                      value={field.value}
                      onChange={applyPhysical}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]">
              <FormField label="Nama lokasi" required hint="name" error={errors.name?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...register("name")}
                    autoComplete="off"
                    placeholder={isBed ? "mis. VIP 1, KAMAR VIP, PERAWATAN UMUM VIP" : "mis. PERAWATAN UMUM VIP"}
                  />
                )}
              </FormField>
              <FormField label="Kode lokasi" required hint={`identifier · ${identifierSystem().replace("http://sys-ids.kemkes.go.id/", "")}`} error={errors.identifierValue?.message}>
                {(a) => <RefInput {...a} prefix="location/…/" {...register("identifierValue")} placeholder={isBed ? "1-1" : "101020204"} />}
              </FormField>
            </div>
            <FormField label="Deskripsi" hint="Opsional" error={errors.description?.message}>
              {(a) => <Textarea {...a} {...register("description")} rows={1} placeholder="Keterangan lokasi" className="min-h-9" />}
            </FormField>
          </FormSection>

          <FormSection
            title="Status"
            description={
              isBed
                ? "Hunian dikirim sebagai operationalStatus — SIMGOS: Kosong → Unoccupied, Terisi/Reservasi → Occupied."
                : "SIMGOS: status mengikuti master ruangan / kamar (aktif atau nonaktif)."
            }
          >
            <div className="grid gap-3 @3xl/form:grid-cols-2">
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
              <Controller
                control={control}
                name="mode"
                render={({ field }) => (
                  <FormField label="Mode" required hint={modeMeta(field.value)?.hint} error={errors.mode?.message}>
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        variant="pills"
                        options={MODE_CHOICES}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
            </div>
            {isBed && (
              <Controller
                control={control}
                name="operationalStatus"
                render={({ field }) => (
                  <FormField
                    label="Hunian"
                    hint={operationalMeta(field.value)?.hint ?? "operationalStatus"}
                    error={errors.operationalStatus?.message}
                  >
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        variant="pills"
                        options={OPERATIONAL_CHOICES}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
            )}
            {hasClass && (
              <Controller
                control={control}
                name="serviceClass"
                render={({ field }) => (
                  <FormField
                    label="Kelas layanan"
                    hint={
                      field.value
                        ? `LocationServiceClass · ${serviceClassMeta(field.value)?.display}`
                        : "Kamar rawat inap SIMGOS selalu berkelas — tanpa kelas, SIMGOS menahan kirimnya"
                    }
                    error={errors.serviceClass?.message}
                  >
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        variant="pills"
                        options={CLASS_CHOICES}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
            )}
          </FormSection>

          <FormSection
            title="Induk & pengelola"
            description="Kamar menginduk ke ruangan, tempat tidur ke kamar — induk harus sudah terkirim. Pengelola = Organization unit ruangan."
          >
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField
                label="Lokasi induk"
                hint={hasClass ? "partOf — wajib untuk kamar & tempat tidur" : "partOf — opsional untuk area"}
                error={errors.partOfId?.message}
              >
                {(a) => <RefInput {...a} prefix="Location/" {...register("partOfId", { onChange: () => revalidate("partOfId") })} placeholder="UUID Location induk" />}
              </FormField>
              <FormField label="Nama induk" hint="Opsional — partOf.display" error={errors.partOfDisplay?.message}>
                {(a) => <Input {...a} {...register("partOfDisplay")} autoComplete="off" placeholder="mis. KAMAR VIP, PERAWATAN UMUM VIP" />}
              </FormField>
              <FormField label="Organisasi pengelola" required hint="managingOrganization" error={errors.managingOrganizationId?.message}>
                {(a) => <RefInput {...a} prefix="Organization/" {...register("managingOrganizationId")} placeholder="UUID Organization" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Kontak & koordinat" description="Semua opsional — SIMGOS tidak mengirim kontak maupun koordinat lokasi.">
            <div className="grid gap-3 @md/form:grid-cols-3">
              <FormField label="Telepon" hint="phone" error={errors.telecomPhone?.message}>
                {(a) => <Input {...a} {...register("telecomPhone")} type="tel" inputMode="tel" autoComplete="off" placeholder="0434…" />}
              </FormField>
              <FormField label="Email" hint="email" error={errors.telecomEmail?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("telecomEmail")} type="email" placeholder="ruang@rsud.go.id" />}
              </FormField>
              <FormField label="Situs web" hint="url" error={errors.telecomUrl?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("telecomUrl")} type="url" inputMode="url" placeholder="https://…" />}
              </FormField>
            </div>
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-medium">
                Koordinat <span className="font-normal text-muted-foreground">— derajat desimal, pakai titik; isi latitude & longitude bersamaan</span>
              </legend>
              <div className="grid gap-3 @md/form:grid-cols-3">
                <FormField label="Latitude" hint="-90 s.d. 90" error={errors.latitude?.message}>
                  {(a) => (
                    <Input {...a} {...DECIMAL} {...register("latitude", { onChange: () => revalidate("latitude", "longitude") })} placeholder="0.7234" className={MONO} />
                  )}
                </FormField>
                <FormField label="Longitude" hint="-180 s.d. 180" error={errors.longitude?.message}>
                  {(a) => (
                    <Input {...a} {...DECIMAL} {...register("longitude", { onChange: () => revalidate("latitude", "longitude") })} placeholder="124.5120" className={MONO} />
                  )}
                </FormField>
                <FormField label="Altitude" hint="Meter, opsional" error={errors.altitude?.message}>
                  {(a) => <Input {...a} {...DECIMAL} {...register("altitude")} placeholder="0" className={MONO} />}
                </FormField>
              </div>
            </fieldset>
          </FormSection>

          <LocationDigest digest={formDigest} />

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
          <LocationDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "Location", … }'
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

export default function LocationForm({ method, onSubmit, loading, autofillRaw }: ResourceFormProps<LocationPayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: LocationPayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
