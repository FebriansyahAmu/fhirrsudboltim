"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Controller,
  useForm,
  useWatch,
  type FieldErrors,
  type FieldPath,
  type Resolver,
} from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import { FingerprintIcon, HashIcon, NetworkIcon, TextSearchIcon } from "lucide-react";
import {
  organizationFormSchema,
  organizationGetSchema,
  type OrgLevel,
  type OrgSearchMode,
  type OrgTypeCode,
  type OrganizationFormValues,
  type OrganizationGetValues,
} from "@/app/lib/schemas/organization.schema";
import type { OrganizationPayload } from "@/app/lib/types/fhir";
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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { OrganizationDigest, digestOrganization, useOrganizationDigest } from "./OrganizationDigest";
import {
  ADMIN_CODE_URL,
  LEVEL_OPTIONS,
  ORG_ID,
  ORG_TYPE_SYSTEM,
  TYPE_OPTIONS,
  identifierSystem,
  levelMeta,
  levelOfCode,
  typeMeta,
} from "./organization-options";

const ENDPOINT = "/Organization";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const MONO = "font-mono text-xs md:text-xs";
/** Kode angka (pos, wilayah): teks + keypad angka — nol di depan tetap utuh. */
const NUMERIC = { ...ID_INPUT, type: "text", inputMode: "numeric" } as const;

/** Contoh payload — unit seperti bentukan SIMGOS. Ganti referensinya sebelum kirim. */
const EXAMPLE_ORGANIZATION = JSON.stringify(
  {
    resourceType: "Organization",
    active: true,
    identifier: [{ use: "official", system: identifierSystem(), value: "10105" }],
    type: [{ coding: [{ system: ORG_TYPE_SYSTEM, code: "dept", display: "Hospital Department" }] }],
    name: "OPERASI",
    partOf: { reference: "Organization/00000000-0000-0000-0000-000000000000" },
  },
  null,
  2,
);

/** Templat PATCH (JSON Patch, RFC 6902) — perubahan yang umum untuk unit. */
const PATCH_TEMPLATES = {
  active: {
    label: "Nonaktifkan",
    note: "menonaktifkan unit — replace /active menjadi false (mis. ruangan ditutup di master SIMGOS).",
    ops: [{ op: "replace", path: "/active", value: false }],
  },
  name: {
    label: "Ganti nama",
    note: "mengganti nama unit — replace /name.",
    ops: [{ op: "replace", path: "/name", value: "NAMA UNIT BARU" }],
  },
  partOf: {
    label: "Pindah induk",
    note: "memindahkan unit ke induk lain — replace /partOf.",
    ops: [{ op: "replace", path: "/partOf", value: { reference: "Organization/00000000-0000-0000-0000-000000000000" } }],
  },
  telecom: {
    label: "Tambah kontak",
    note: "menambahkan nomor telepon unit — add /telecom.",
    ops: [{ op: "add", path: "/telecom", value: [{ system: "phone", value: "0434000000", use: "work" }] }],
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

const LEVEL_CHOICES = choicesOf<OrgLevel>(LEVEL_OPTIONS);
const TYPE_CHOICES = choicesOf<OrgTypeCode>(TYPE_OPTIONS);

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

const SEARCH_MODES: readonly (ChoiceOption<OrgSearchMode> & { hint: string; field: string; placeholder: string })[] = [
  {
    value: "identifier",
    label: "Kode unit",
    icon: FingerprintIcon,
    hint: "identifier fasilitas — SIMGOS: kode unit (master ruangan), mis. 10105.",
    field: "Kode unit",
    placeholder: "mis. 10105",
  },
  { value: "id", label: "ID", icon: HashIcon, hint: "Ambil satu unit berdasarkan ID Satu Sehat.", field: "ID Organization", placeholder: "UUID Organization" },
  { value: "name", label: "Nama", icon: TextSearchIcon, hint: "Nama unit (awal kata cukup).", field: "Nama unit", placeholder: "mis. INSTALASI FARMASI" },
  {
    value: "partof",
    label: "Induk",
    icon: NetworkIcon,
    hint: "Semua unit langsung di bawah satu Organization induk.",
    field: "ID Organization induk",
    placeholder: ORG_ID ? `mis. ${ORG_ID}` : "UUID Organization induk",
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
  } = useForm<OrganizationGetValues>({
    resolver: yupResolver(organizationGetSchema) as unknown as Resolver<OrganizationGetValues>,
    defaultValues: { mode: "identifier", value: "" },
  });
  const mode = (useWatch({ control, name: "mode" }) ?? "identifier") as OrgSearchMode;
  const meta = SEARCH_MODES.find((m) => m.value === mode) ?? SEARCH_MODES[0];
  const mono = mode !== "name";

  const onValid = (d: OrganizationGetValues) => {
    const v = d.value.trim();
    if (d.mode === "id") return onSubmit({ resourceId: v });
    if (d.mode === "identifier") return onSubmit({ queryParams: { identifier: `${identifierSystem()}|${v}` } });
    onSubmit({ queryParams: { [d.mode]: v } });
  };

  return (
    <search aria-label="Cari Organization" className="block">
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
              mode === "partof" ? (
                <RefInput {...a} prefix="Organization/" {...register("value")} placeholder={meta.placeholder} />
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

const baseDefaults = (): OrganizationFormValues => ({
  organizationId: "",
  level: "instalasi",
  name: "",
  identifierValue: "",
  active: true,
  typeCode: "dept",
  partOfId: "",
  partOfDisplay: "",
  telecomPhone: "",
  telecomEmail: "",
  telecomUrl: "",
  addressLine: "",
  city: "",
  postalCode: "",
  province: "",
  cityCode: "",
  district: "",
  village: "",
});

type Values = Partial<OrganizationFormValues>;

/** Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai ringkasan langsung). */
function buildPayload(data: Values, method: HttpMethod): OrganizationPayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.organizationId);
  const type = typeMeta(data.typeCode);
  const partOf = t(data.partOfId);
  const telecom = [
    t(data.telecomPhone) ? { system: "phone" as const, value: t(data.telecomPhone), use: "work" as const } : null,
    t(data.telecomEmail) ? { system: "email" as const, value: t(data.telecomEmail), use: "work" as const } : null,
    t(data.telecomUrl) ? { system: "url" as const, value: t(data.telecomUrl), use: "work" as const } : null,
  ].filter((x) => x !== null);
  const admin = (
    [
      ["province", t(data.province)],
      ["city", t(data.cityCode)],
      ["district", t(data.district)],
      ["village", t(data.village)],
    ] as const
  )
    .filter(([, v]) => v)
    .map(([url, valueCode]) => ({ url, valueCode }));
  const hasAddress = Boolean(t(data.addressLine) || t(data.city) || t(data.postalCode) || admin.length);

  return {
    resourceType: "Organization",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    active: data.active ?? true,
    identifier: [{ use: "official", system: identifierSystem(), value: t(data.identifierValue) }],
    type: [{ coding: type ? [{ system: ORG_TYPE_SYSTEM, code: type.value, display: type.display }] : [] }],
    name: t(data.name),
    ...(telecom.length ? { telecom } : {}),
    ...(hasAddress
      ? {
          address: [
            {
              use: "work" as const,
              type: "both" as const,
              // Isian kosong tidak dikirim (Satu Sehat menolak string kosong).
              ...(t(data.addressLine) ? { line: [t(data.addressLine)] } : {}),
              ...(t(data.city) ? { city: t(data.city) } : {}),
              ...(t(data.postalCode) ? { postalCode: t(data.postalCode) } : {}),
              country: "ID",
              ...(admin.length ? { extension: [{ url: ADMIN_CODE_URL, extension: admin }] } : {}),
            },
          ],
        }
      : {}),
    ...(partOf
      ? { partOf: { reference: `Organization/${partOf}`, ...(t(data.partOfDisplay) ? { display: t(data.partOfDisplay) } : {}) } }
      : {}),
  } as OrganizationPayload;
}

/** Urutan fokus galat = urutan tampil di form. */
const FOCUS_ORDER: FieldPath<OrganizationFormValues>[] = [
  "organizationId",
  "level",
  "name",
  "identifierValue",
  "active",
  "typeCode",
  "partOfId",
  "partOfDisplay",
  "telecomPhone",
  "telecomEmail",
  "telecomUrl",
  "addressLine",
  "city",
  "postalCode",
  "province",
  "cityCode",
  "district",
  "village",
];

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: OrganizationPayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;
  const activeId = useId();

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_ORGANIZATION);
  const [patchTemplate, setPatchTemplate] = useState<PatchTemplate>("active");
  const [patchJson, setPatchJson] = useState(() => patchJsonOf("active"));
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);

  const rawDigest = useOrganizationDigest(mode === "raw" && !isPatch ? rawJson : "");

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

  const form = useForm<OrganizationFormValues>({
    resolver: yupResolver(organizationFormSchema) as unknown as Resolver<OrganizationFormValues>,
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
    () => (mode === "form" ? digestOrganization(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );

  const revalidate = (...names: FieldPath<OrganizationFormValues>[]) => {
    if (submitCount > 0) void trigger(names);
  };

  const level = watched.level;
  const levelInfo = levelMeta(level);
  const codeLevel = levelOfCode(watched.identifierValue?.trim());
  const isRoot = level === "rs";

  // Ganti jenjang → tipe mengikuti SIMGOS (rumah sakit = Faskes, lainnya = Departemen).
  const applyLevel = (next: OrgLevel) => {
    const opts = { shouldDirty: true } as const;
    setValue("level", next, opts);
    setValue("typeCode", next === "rs" ? "prov" : "dept", opts);
    revalidate("level", "typeCode", "partOfId");
  };

  const onValidForm = (data: OrganizationFormValues) => {
    if (method === "PUT" && !data.organizationId.trim()) {
      setError("organizationId", { message: "ID Organization wajib untuk PUT" });
      setFocus("organizationId");
      return;
    }
    onSubmit({ payload: buildPayload(data, method), resourceId: method === "PUT" ? data.organizationId.trim() : undefined });
  };

  // Fokus ke galat pertama sesuai urutan tampil (PUT tanpa ID ikut dilaporkan).
  const onInvalidForm = (errs: FieldErrors<OrganizationFormValues>) => {
    if (method === "PUT" && !getValues("organizationId").trim()) {
      setError("organizationId", { message: "ID Organization wajib untuk PUT" });
      window.setTimeout(() => setFocus("organizationId"), 0);
      return;
    }
    const first = FOCUS_ORDER.find((n) => errs[n as keyof OrganizationFormValues]);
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
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "Organization") {
      error = 'Payload harus berupa objek dengan "resourceType": "Organization". Untuk JSON Patch, pilih metode PATCH.';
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
      setRawIdError(`ID Organization wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as OrganizationPayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;

  const idField = (
    <FormField
      label="ID Organization"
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
          placeholder="UUID Organization"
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
          placeholder='[{ "op": "replace", "path": "/active", "value": false }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /active, /name, /partOf."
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
              <FormField label="ID Organization" required hint={UUID_HINT} error={errors.organizationId?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("organizationId")} placeholder="UUID Organization" className={MONO} />}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Unit"
            description="SIMGOS: setiap ruangan di master menjadi satu Organization; induknya = kode tanpa 2 digit terakhir."
          >
            <Controller
              control={control}
              name="level"
              render={({ field }) => (
                <FormField label="Jenjang" required hint={levelInfo?.hint} error={errors.level?.message}>
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={LEVEL_CHOICES}
                      value={field.value}
                      onChange={applyLevel}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]">
              <FormField label="Nama unit" required hint="name — SIMGOS: deskripsi master ruangan" error={errors.name?.message}>
                {(a) => <Input {...a} {...register("name")} autoComplete="organization" placeholder="mis. INSTALASI FARMASI" />}
              </FormField>
              <FormField
                label="Kode unit"
                required
                hint={
                  codeLevel && levelInfo && codeLevel.value !== levelInfo.value
                    ? `${watched.identifierValue?.trim().length} digit = jenjang ${codeLevel.label}`
                    : "identifier · organization/{org}"
                }
                error={errors.identifierValue?.message}
              >
                {(a) => (
                  <RefInput
                    {...a}
                    prefix="organization/…/"
                    {...register("identifierValue")}
                    placeholder={levelInfo?.example ?? "10105"}
                  />
                )}
              </FormField>
            </div>
          </FormSection>

          <FormSection
            title="Status & tipe"
            description="SIMGOS: aktif mengikuti status master ruangan; semua unit bertipe Departemen (dept)."
          >
            <Controller
              control={control}
              name="active"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch
                    id={activeId}
                    ref={field.ref}
                    size="sm"
                    checked={field.value}
                    onBlur={field.onBlur}
                    onCheckedChange={field.onChange}
                  />
                  <Label htmlFor={activeId} className="text-xs font-normal">
                    {field.value ? "Aktif — unit dipakai untuk layanan" : "Nonaktif — unit sudah ditutup"}
                  </Label>
                </div>
              )}
            />
            <Controller
              control={control}
              name="typeCode"
              render={({ field }) => (
                <FormField
                  label="Tipe organisasi"
                  required
                  hint={typeMeta(field.value) ? `${typeMeta(field.value)?.display} — ${typeMeta(field.value)?.hint}` : undefined}
                  error={errors.typeCode?.message}
                >
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={TYPE_CHOICES}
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
            title="Induk"
            description={
              isRoot
                ? "Rumah sakit tidak berinduk."
                : `Unit induk harus sudah terkirim — ${levelInfo ? `${levelInfo.label.toLowerCase()} menginduk ke jenjang di atasnya` : "jenjang di atasnya"}${ORG_ID ? `; unit level teratas menginduk ke rumah sakit (${ORG_ID})` : ""}.`
            }
          >
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField
                label="Organization induk"
                required={!isRoot}
                hint="partOf"
                error={errors.partOfId?.message}
              >
                {(a) => (
                  <RefInput
                    {...a}
                    prefix="Organization/"
                    {...register("partOfId", { onChange: () => revalidate("partOfId") })}
                    placeholder="UUID Organization induk"
                  />
                )}
              </FormField>
              <FormField label="Nama induk" hint="Opsional — partOf.display" error={errors.partOfDisplay?.message}>
                {(a) => <Input {...a} {...register("partOfDisplay")} autoComplete="off" placeholder="mis. KASIE YANMED" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Kontak & alamat" description="Semua opsional — SIMGOS tidak mengirim kontak maupun alamat unit.">
            <div className="grid gap-3 @md/form:grid-cols-3">
              <FormField label="Telepon" hint="phone" error={errors.telecomPhone?.message}>
                {(a) => <Input {...a} {...register("telecomPhone")} type="tel" inputMode="tel" autoComplete="tel" placeholder="0434…" />}
              </FormField>
              <FormField label="Email" hint="email" error={errors.telecomEmail?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("telecomEmail")} type="email" autoComplete="email" placeholder="unit@rsud.go.id" />}
              </FormField>
              <FormField label="Situs web" hint="url" error={errors.telecomUrl?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("telecomUrl")} type="url" inputMode="url" autoComplete="url" placeholder="https://…" />}
              </FormField>
            </div>
            <FormField label="Alamat" hint="address.line — jalan, nomor, gedung" error={errors.addressLine?.message}>
              {(a) => (
                <Textarea
                  {...a}
                  {...register("addressLine")}
                  rows={1}
                  autoComplete="street-address"
                  placeholder="mis. Jl. Trans Sulawesi, Tutuyan"
                  className="min-h-9"
                />
              )}
            </FormField>
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,1fr)_minmax(0,10rem)]">
              <FormField label="Kota / kabupaten" hint="address.city" error={errors.city?.message}>
                {(a) => <Input {...a} {...register("city")} autoComplete="address-level2" placeholder="mis. Bolaang Mongondow Timur" />}
              </FormField>
              <FormField label="Kode pos" hint="Opsional" error={errors.postalCode?.message}>
                {(a) => <Input {...a} {...NUMERIC} {...register("postalCode")} autoComplete="postal-code" maxLength={5} placeholder="95783" className={MONO} />}
              </FormField>
            </div>
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-medium">
                Kode wilayah{" "}
                <span className="font-normal text-muted-foreground">— Kemendagri (administrativeCode); tiap kode diawali kode di atasnya</span>
              </legend>
              <div className="grid grid-cols-2 gap-3 @2xl/form:grid-cols-4">
                <FormField label="Provinsi" hint="2 digit" error={errors.province?.message}>
                  {(a) => (
                    <Input {...a} {...NUMERIC} {...register("province", { onChange: () => revalidate("province", "cityCode", "district", "village") })} maxLength={2} placeholder="71" className={MONO} />
                  )}
                </FormField>
                <FormField label="Kab/kota" hint="4 digit" error={errors.cityCode?.message}>
                  {(a) => (
                    <Input {...a} {...NUMERIC} {...register("cityCode", { onChange: () => revalidate("cityCode", "district", "village") })} maxLength={4} placeholder="7110" className={MONO} />
                  )}
                </FormField>
                <FormField label="Kecamatan" hint="6 digit" error={errors.district?.message}>
                  {(a) => (
                    <Input {...a} {...NUMERIC} {...register("district", { onChange: () => revalidate("district", "village") })} maxLength={6} placeholder="711001" className={MONO} />
                  )}
                </FormField>
                <FormField label="Desa/kel." hint="8–10 digit" error={errors.village?.message}>
                  {(a) => <Input {...a} {...NUMERIC} {...register("village", { onChange: () => revalidate("village") })} maxLength={10} placeholder="7110012001" className={MONO} />}
                </FormField>
              </div>
            </fieldset>
          </FormSection>

          <OrganizationDigest digest={formDigest} />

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
          <OrganizationDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "Organization", … }'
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

export default function OrganizationForm({ method, onSubmit, loading, autofillRaw }: ResourceFormProps<OrganizationPayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: OrganizationPayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
