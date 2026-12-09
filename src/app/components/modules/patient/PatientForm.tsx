"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Controller, useForm, useWatch, type FieldErrors, type FieldPath, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import { MapPinnedIcon } from "lucide-react";
import {
  patientFormSchema,
  patientGetSchema,
  plainDateOf,
  plainToIso,
  type MaritalCode,
  type MultipleBirth,
  type PatientFormValues,
  type PatientGenderChoice,
  type PatientGetValues,
  type PatientIdKind,
  type PatientSearchMode,
} from "@/app/lib/schemas/patient.schema";
import type { FhirIdentifier, PatientAddress, PatientPayload } from "@/app/lib/types/fhir";
import type { HttpMethod } from "@/app/lib/types/api";
import { safeJsonParse, safeJsonStringify } from "@/app/lib/utils/security";
import { BirthDateField } from "@/app/components/modules/form/BirthDateField";
import { ChoiceField, type ChoiceOption } from "@/app/components/modules/form/ChoiceField";
import { FormField } from "@/app/components/modules/form/FormField";
import { FormSection } from "@/app/components/modules/form/FormSection";
import { ID_INPUT, countErrors, patchError } from "@/app/components/modules/form/form-utils";
import { PayloadModeToggle, type PayloadMode } from "@/app/components/modules/form/PayloadModeToggle";
import { RawJsonEditor } from "@/app/components/modules/form/RawJsonEditor";
import { SubmitBar } from "@/app/components/modules/form/SubmitBar";
import type { AutofillRaw, ResourceFormProps } from "@/app/components/modules/form/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PatientDigest, digestPatient, usePatientDigest } from "./PatientDigest";
import {
  ADMIN_CODE_URL,
  BOLTIM,
  GENDER_OPTIONS,
  ID_KIND_OPTIONS,
  ID_SYSTEM,
  LANGUAGE_SYSTEM,
  MARITAL_OPTIONS,
  MARITAL_SYSTEM,
  MULTIPLE_BIRTH_OPTIONS,
  PROFILE_URL,
  SEARCH_MODE_OPTIONS,
  genderMeta,
  idKindMeta,
  maritalMeta,
  searchModeMeta,
} from "./patient-options";

const ENDPOINT = "/Patient";
const MONO = "font-mono text-xs md:text-xs";
const ID_HINT = "ID IHS pasien, mis. P02478375538";

/** Isian angka (NIK, kode wilayah): keyboard angka, tanpa koreksi otomatis. */
const NUMERIC = { ...ID_INPUT, type: "text", inputMode: "numeric" } as const;

/** Contoh payload — bentuk Create by NIK SIMGOS (data rekaan). */
const EXAMPLE_PATIENT = JSON.stringify(
  {
    resourceType: "Patient",
    meta: { profile: [PROFILE_URL] },
    identifier: [{ use: "official", system: ID_SYSTEM.nik, value: "7110000000000001" }],
    active: true,
    name: [{ use: "official", text: "NAMA SESUAI KTP" }],
    telecom: [{ system: "phone", value: "081200000000", use: "mobile" }],
    gender: "female",
    birthDate: "1985-03-12",
    deceasedBoolean: false,
    address: [
      {
        use: "home",
        line: ["Desa Contoh, Dusun I"],
        country: "ID",
        postalCode: "95783",
        extension: [
          {
            url: ADMIN_CODE_URL,
            extension: [
              { url: "province", valueCode: "71" },
              { url: "city", valueCode: "7110" },
              { url: "district", valueCode: "711004" },
              { url: "village", valueCode: "7110042001" },
              { url: "rt", valueCode: "00" },
              { url: "rw", valueCode: "00" },
            ],
          },
        ],
      },
    ],
    maritalStatus: { coding: [{ system: MARITAL_SYSTEM, code: "M", display: "Married" }] },
    multipleBirthInteger: 0,
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902): ganti nomor HP & status kawin. */
const EXAMPLE_PATCH = JSON.stringify(
  [
    { op: "replace", path: "/telecom", value: [{ system: "phone", value: "081200000001", use: "mobile" }] },
    { op: "replace", path: "/maritalStatus", value: { coding: [{ system: MARITAL_SYSTEM, code: "M", display: "Married" }] } },
  ],
  null,
  2,
);

const GENDER_CHOICES: ChoiceOption<PatientGenderChoice>[] = GENDER_OPTIONS.map((o) => ({ value: o.value, label: o.label, icon: o.icon }));
const ID_KIND_CHOICES: ChoiceOption<PatientIdKind>[] = ID_KIND_OPTIONS.map((o) => ({ value: o.value, label: o.label, icon: o.icon }));
const MARITAL_CHOICES: ChoiceOption<MaritalCode>[] = MARITAL_OPTIONS.map((o) => ({ value: o.value, label: o.label }));
const MULTIPLE_CHOICES: ChoiceOption<MultipleBirth>[] = MULTIPLE_BIRTH_OPTIONS.map((o) => ({ value: o.value, label: o.label }));
const SEARCH_CHOICES: ChoiceOption<PatientSearchMode>[] = SEARCH_MODE_OPTIONS.map((o) => ({ value: o.value, label: o.label, icon: o.icon }));

/** "1234 5678 9012 3456" → "1234567890123456" (tempel dari dokumen sering berspasi). */
const onlyDigits = (v: string) => v.replace(/\D/g, "");

/** Hitungan digit NIK sebagai petunjuk tetap. */
function nikHint(value: string | undefined, base: string) {
  const n = onlyDigits(value ?? "").length;
  return `${base} · ${n}/16 digit`;
}

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

const GET_FOCUS_ORDER = ["mode", "patientId", "nik", "name", "gender", "birthDay", "birthMonth", "birthYear"] as const;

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
    setFocus,
    clearErrors,
    formState: { errors },
  } = useForm<PatientGetValues>({
    resolver: yupResolver(patientGetSchema) as unknown as Resolver<PatientGetValues>,
    defaultValues: { mode: "nik", patientId: "", nik: "", name: "", gender: "", birthDay: "", birthMonth: "", birthYear: "" },
    shouldFocusError: false,
  });
  const watched = useWatch({ control });
  const mode = (watched.mode ?? "nik") as PatientSearchMode;

  const onValid = (d: PatientGetValues) => {
    const birth = plainDateOf(d.birthDay, d.birthMonth, d.birthYear);
    if (d.mode === "id") return onSubmit({ resourceId: d.patientId.trim() });
    if (d.mode === "nik") return onSubmit({ queryParams: { identifier: `${ID_SYSTEM.nik}|${d.nik.trim()}` } });
    if (d.mode === "nik-ibu") {
      return onSubmit({
        queryParams: {
          identifier: `${ID_SYSTEM["nik-ibu"]}|${d.nik.trim()}`,
          birthdate: birth ? plainToIso(birth) : undefined,
        },
      });
    }
    onSubmit({
      queryParams: { name: d.name.trim(), birthdate: birth ? plainToIso(birth) : undefined, gender: d.gender || undefined },
    });
  };

  const onInvalid = (errs: FieldErrors<PatientGetValues>) => {
    for (const name of GET_FOCUS_ORDER) {
      if (errs[name]) return setFocus(name);
    }
  };

  const showNik = mode === "nik" || mode === "nik-ibu";
  const showBirth = mode === "nama" || mode === "nik-ibu";

  return (
    <search aria-label="Cari Patient" className="block">
      <form onSubmit={handleSubmit(onValid, onInvalid)} noValidate className="@container/form space-y-5">
        <FormSection title="Parameter pencarian" description="Pilih cara mencari — isian menyesuaikan.">
          <Controller
            control={control}
            name="mode"
            render={({ field }) => (
              <FormField label="Cari dengan" hint={searchModeMeta(field.value)?.hint}>
                {(a) => (
                  <ChoiceField
                    {...a}
                    ref={field.ref}
                    variant="pills"
                    options={SEARCH_CHOICES}
                    value={field.value}
                    onChange={(v) => {
                      field.onChange(v);
                      // Galat isian mode lain tidak relevan lagi.
                      clearErrors();
                    }}
                    onBlur={field.onBlur}
                  />
                )}
              </FormField>
            )}
          />
          {mode === "id" && (
            <FormField label="ID pasien" required hint={ID_HINT} error={errors.patientId?.message}>
              {(a) => <Input {...a} {...ID_INPUT} {...register("patientId")} placeholder="P…" className={MONO} />}
            </FormField>
          )}
          {showNik && (
            <FormField
              label={mode === "nik-ibu" ? "NIK ibu" : "NIK"}
              required
              hint={nikHint(watched.nik, mode === "nik-ibu" ? "KTP ibu" : "KTP / KK")}
              error={errors.nik?.message}
            >
              {(a) => (
                <Input
                  {...a}
                  {...NUMERIC}
                  maxLength={20}
                  {...register("nik", { setValueAs: (v: string) => onlyDigits(v ?? "") })}
                  placeholder="16 digit"
                  className={MONO}
                />
              )}
            </FormField>
          )}
          {mode === "nama" && (
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,1fr)_auto]">
              <FormField label="Nama" required hint="Sesuai KTP" error={errors.name?.message}>
                {(a) => <Input {...a} {...register("name")} autoComplete="off" placeholder="Nama lengkap" />}
              </FormField>
              <Controller
                control={control}
                name="gender"
                render={({ field }) => (
                  <FormField label="Jenis kelamin" required error={errors.gender?.message}>
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        options={GENDER_CHOICES}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        iconsAlways
                        className="@md/form:w-56"
                      />
                    )}
                  </FormField>
                )}
              />
            </div>
          )}
          {showBirth && (
            <BirthDateField
              legend={mode === "nik-ibu" ? "Tanggal lahir bayi" : "Tanggal lahir"}
              required={mode === "nama"}
              hint={mode === "nik-ibu" ? "Opsional — mempersempit hasil bila ibu punya beberapa bayi" : undefined}
              register={{ day: register("birthDay"), month: register("birthMonth"), year: register("birthYear") }}
              values={{ day: watched.birthDay, month: watched.birthMonth, year: watched.birthYear }}
              errors={{ day: errors.birthDay?.message, month: errors.birthMonth?.message, year: errors.birthYear?.message }}
            />
          )}
        </FormSection>
        <SubmitBar method="GET" endpoint={ENDPOINT} loading={loading} />
      </form>
    </search>
  );
}

// ─────────────────────────────────────────────
// POST / PUT / PATCH
// ─────────────────────────────────────────────

const baseDefaults = (): PatientFormValues => ({
  patientId: "",
  idKind: "nik",
  nik: "",
  name: "",
  gender: "",
  birthDay: "",
  birthMonth: "",
  birthYear: "",
  active: true,
  deceased: false,
  multipleBirth: "0",
  addressLine: "",
  postalCode: "",
  province: BOLTIM.province,
  city: BOLTIM.city,
  district: "",
  village: "",
  rt: "",
  rw: "",
  phone: "",
  marital: "",
  language: false,
});

/** Urutan tampilan field untuk fokus galat (shouldFocusError dimatikan). */
const FOCUS_ORDER = [
  "patientId",
  "idKind",
  "nik",
  "name",
  "gender",
  "birthDay",
  "birthMonth",
  "birthYear",
  "multipleBirth",
  "addressLine",
  "province",
  "city",
  "district",
  "village",
  "rt",
  "rw",
  "postalCode",
  "phone",
  "marital",
] as const;

/** Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai ringkasan langsung). */
function buildPayload(data: Partial<PatientFormValues>, method: HttpMethod): PatientPayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.patientId);
  const kind: PatientIdKind = data.idKind === "nik-ibu" ? "nik-ibu" : "nik";
  const birth = plainDateOf(data.birthDay, data.birthMonth, data.birthYear);
  const phone = t(data.phone).replace(/[\s-]/g, "");
  const marital = maritalMeta(data.marital);
  const codes = (
    [
      ["province", t(data.province)],
      ["city", t(data.city)],
      ["district", t(data.district)],
      ["village", t(data.village)],
      ["rt", t(data.rt)],
      ["rw", t(data.rw)],
    ] as const
  )
    .filter(([, v]) => v)
    .map(([url, valueCode]) => ({ url, valueCode }));
  const address: PatientAddress = {
    use: "home",
    ...(t(data.addressLine) ? { line: [t(data.addressLine)] } : {}),
    country: "ID",
    ...(t(data.postalCode) ? { postalCode: t(data.postalCode) } : {}),
    ...(codes.length ? { extension: [{ url: ADMIN_CODE_URL, extension: codes }] } : {}),
  };
  const identifier: FhirIdentifier = { use: "official", system: ID_SYSTEM[kind], value: t(data.nik) };

  return {
    resourceType: "Patient",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    meta: { profile: [PROFILE_URL] },
    identifier: [identifier],
    active: data.active !== false,
    name: [{ use: "official", text: t(data.name) }],
    ...(phone ? { telecom: [{ system: "phone", value: phone, use: "mobile" }] } : {}),
    gender: (data.gender || undefined) as PatientPayload["gender"],
    birthDate: birth ? plainToIso(birth) : "",
    deceasedBoolean: data.deceased === true,
    address: [address],
    ...(marital?.value ? { maritalStatus: { coding: [{ system: MARITAL_SYSTEM, code: marital.value, display: marital.display }] } } : {}),
    multipleBirthInteger: Number(data.multipleBirth ?? "0") || 0,
    ...(data.language
      ? {
          communication: [
            {
              language: { coding: [{ system: LANGUAGE_SYSTEM, code: "id-ID", display: "Indonesian" }], text: "Indonesia" },
              preferred: true,
            },
          ],
        }
      : {}),
  };
}

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: PatientPayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_PATIENT);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);
  const activeId = useId();
  const deceasedId = useId();
  const languageId = useId();

  const rawDigest = usePatientDigest(mode === "raw" && !isPatch ? rawJson : "");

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

  const form = useForm<PatientFormValues>({
    resolver: yupResolver(patientFormSchema) as unknown as Resolver<PatientFormValues>,
    defaultValues: baseDefaults(),
    // Fokus galat diatur sendiri menurut urutan TAMPILAN (lihat onInvalidForm):
    // PUT tanpa ID harus menang atas galat lain.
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

  const watched = useWatch({ control }) as Partial<PatientFormValues>;
  const formDigest = useMemo(
    () => (mode === "form" ? digestPatient(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );

  const revalidate = (...names: FieldPath<PatientFormValues>[]) => {
    if (submitCount > 0) void trigger(names);
  };

  // Isi cepat wilayah Boltim (provinsi 71, kab. 7110) → lanjut ke kecamatan.
  const applyBoltim = () => {
    const opts = { shouldDirty: true } as const;
    setValue("province", BOLTIM.province, opts);
    setValue("city", BOLTIM.city, opts);
    revalidate("province", "city", "district", "village");
    setFocus("district");
  };

  const onValidForm = (data: PatientFormValues) => {
    if (method === "PUT" && !data.patientId) {
      setError("patientId", { message: "ID pasien wajib untuk PUT" });
      setFocus("patientId");
      return;
    }
    onSubmit({ payload: buildPayload(data, method), resourceId: method === "PUT" ? data.patientId : undefined });
  };

  const onInvalidForm = (errs: FieldErrors<PatientFormValues>) => {
    if (method === "PUT" && !getValues("patientId").trim()) {
      setError("patientId", { message: "ID pasien wajib untuk PUT" });
      setFocus("patientId");
      return;
    }
    for (const name of FOCUS_ORDER) {
      if (errs[name]) return setFocus(name);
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
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "Patient") {
      error = 'Payload harus berupa objek dengan "resourceType": "Patient". Untuk JSON Patch, pilih metode PATCH.';
    }
    if (error) {
      setRawError(error);
      rawRef.current?.focus();
      return;
    }
    setRawError(null);
    const fromBody = !isPatch && typeof (parsed as { id?: unknown }).id === "string" ? (parsed as { id: string }).id : "";
    const id = rawId.trim() || fromBody;
    if (needsId && !id) {
      setRawIdError(`ID pasien wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as PatientPayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;
  const district = (watched.district ?? "").trim();
  const city = (watched.city ?? "").trim();

  const idField = (
    <FormField label="ID pasien" required hint={isPatch ? ID_HINT : "Diambil dari “id” di payload bila dikosongkan"} error={rawIdError ?? undefined}>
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
          placeholder="P…"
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
          operasi yang hanya mengubah bagian tertentu. Contoh di bawah mengganti nomor HP dan status kawin. NIK, nama,
          dan tanggal lahir mengikuti Dukcapil — tidak untuk diubah di sini.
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
          placeholder='[{ "op": "replace", "path": "/telecom", "value": [ … ] }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /telecom, /address/0/line, atau /maritalStatus."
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
              <FormField label="ID pasien" required hint={ID_HINT} error={errors.patientId?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("patientId")} placeholder="P…" className={MONO} />}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Identitas"
            description="Create by NIK: NIK, nama, jenis kelamin, dan tanggal lahir dicocokkan ke Dukcapil — harus sama persis dengan KTP/KK."
          >
            <Controller
              control={control}
              name="idKind"
              render={({ field }) => (
                <FormField label="Jenis identitas" hint={idKindMeta(field.value)?.hint}>
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      options={ID_KIND_CHOICES}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      className="@md/form:max-w-80"
                    />
                  )}
                </FormField>
              )}
            />
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
              <FormField
                label={watched.idKind === "nik-ibu" ? "NIK ibu" : "NIK"}
                required
                hint={nikHint(watched.nik, "KTP / KK")}
                error={errors.nik?.message}
              >
                {(a) => (
                  <Input
                    {...a}
                    {...NUMERIC}
                    maxLength={20}
                    {...register("nik", { setValueAs: (v: string) => onlyDigits(v ?? "") })}
                    placeholder="16 digit"
                    className={MONO}
                  />
                )}
              </FormField>
              <FormField label="Nama lengkap" required hint="Sesuai KTP — galat “nama_lengkap TIDAK SESUAI” bila beda" error={errors.name?.message}>
                {(a) => <Input {...a} {...register("name")} autoComplete="off" placeholder="Nama pasien" />}
              </FormField>
            </div>
            <Controller
              control={control}
              name="gender"
              render={({ field }) => (
                <FormField label="Jenis kelamin" required hint={genderMeta(field.value) ? undefined : "Dukcapil hanya mengenal dua pilihan ini"} error={errors.gender?.message}>
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      options={GENDER_CHOICES}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      iconsAlways
                      className="@md/form:max-w-80"
                    />
                  )}
                </FormField>
              )}
            />
            <BirthDateField
              legend="Tanggal lahir"
              required
              hint="Angka saja, mis. 12 · 3 · 1985"
              register={{
                day: register("birthDay", { onChange: () => revalidate("birthDay", "birthYear") }),
                month: register("birthMonth", { onChange: () => revalidate("birthDay", "birthYear") }),
                year: register("birthYear", { onChange: () => revalidate("birthDay") }),
              }}
              values={{ day: watched.birthDay, month: watched.birthMonth, year: watched.birthYear }}
              errors={{ day: errors.birthDay?.message, month: errors.birthMonth?.message, year: errors.birthYear?.message }}
            />
            <Controller
              control={control}
              name="multipleBirth"
              render={({ field }) => (
                <FormField label="Kelahiran" hint="multipleBirthInteger — SIMGOS selalu 0 (tunggal)">
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={MULTIPLE_CHOICES}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <Controller
                control={control}
                name="active"
                render={({ field }) => (
                  <div className="flex items-center gap-2">
                    <Switch id={activeId} ref={field.ref} size="sm" checked={field.value} onCheckedChange={field.onChange} onBlur={field.onBlur} />
                    <Label htmlFor={activeId} className="text-xs font-normal">
                      Rekam medis aktif
                    </Label>
                  </div>
                )}
              />
              <Controller
                control={control}
                name="deceased"
                render={({ field }) => (
                  <div className="flex items-center gap-2">
                    <Switch id={deceasedId} ref={field.ref} size="sm" checked={field.value} onCheckedChange={field.onChange} onBlur={field.onBlur} />
                    <Label htmlFor={deceasedId} className="text-xs font-normal">
                      Meninggal
                    </Label>
                  </div>
                )}
              />
            </div>
          </FormSection>

          <FormSection
            title="Alamat"
            description="Kode wilayah Kemendagri: provinsi 2 · kab/kota 4 · kecamatan 6 · desa 10 digit — tiap kode diawali kode di atasnya."
          >
            <FormField label="Jalan / desa / dusun" required hint="address.line" error={errors.addressLine?.message}>
              {(a) => <Input {...a} {...register("addressLine")} autoComplete="off" placeholder="mis. Desa Kotabunan, Dusun II" />}
            </FormField>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button type="button" variant="secondary" size="xs" onClick={applyBoltim}>
                <MapPinnedIcon aria-hidden data-icon="inline-start" />
                Isi Boltim
              </Button>
              <span className="text-xs text-muted-foreground">Sulawesi Utara (71) · Bolaang Mongondow Timur (7110)</span>
            </div>
            <div className="grid grid-cols-2 gap-3 @md/form:grid-cols-[4.5rem_5.5rem_7rem_minmax(0,1fr)]">
              <FormField label="Provinsi" required error={errors.province?.message}>
                {(a) => <Input {...a} {...NUMERIC} maxLength={2} {...register("province")} placeholder="71" className={MONO} />}
              </FormField>
              <FormField label="Kab/kota" required error={errors.city?.message}>
                {(a) => <Input {...a} {...NUMERIC} maxLength={4} {...register("city")} placeholder="7110" className={MONO} />}
              </FormField>
              <FormField label="Kecamatan" required error={errors.district?.message}>
                {(a) => (
                  <Input {...a} {...NUMERIC} maxLength={6} {...register("district")} placeholder={city ? `${city}··` : "6 digit"} className={MONO} />
                )}
              </FormField>
              <FormField label="Desa" hint="Opsional" error={errors.village?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...NUMERIC}
                    maxLength={10}
                    {...register("village")}
                    placeholder={district ? `${district}····` : "10 digit"}
                    className={MONO}
                  />
                )}
              </FormField>
            </div>
            <div className="grid grid-cols-3 gap-3 @md/form:grid-cols-[4.5rem_4.5rem_6rem]">
              <FormField label="RT" error={errors.rt?.message}>
                {(a) => <Input {...a} {...NUMERIC} maxLength={3} {...register("rt")} placeholder="00" className={MONO} />}
              </FormField>
              <FormField label="RW" error={errors.rw?.message}>
                {(a) => <Input {...a} {...NUMERIC} maxLength={3} {...register("rw")} placeholder="00" className={MONO} />}
              </FormField>
              <FormField label="Kode pos" error={errors.postalCode?.message}>
                {(a) => <Input {...a} {...NUMERIC} maxLength={5} {...register("postalCode")} placeholder="95783" className={MONO} />}
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Kontak & lainnya" description="Opsional — SIMGOS mengisi HP dan status kawin dari master pasien.">
            <FormField label="Nomor HP" hint="telecom phone · mobile" error={errors.phone?.message}>
              {(a) => (
                <Input
                  {...a}
                  {...ID_INPUT}
                  type="tel"
                  inputMode="tel"
                  {...register("phone")}
                  placeholder="08…"
                  className="font-mono text-xs md:text-xs @md/form:max-w-56"
                />
              )}
            </FormField>
            <Controller
              control={control}
              name="marital"
              render={({ field }) => (
                <FormField label="Status kawin" hint={maritalMeta(field.value)?.hint} error={errors.marital?.message}>
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={MARITAL_CHOICES}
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
              name="language"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch id={languageId} ref={field.ref} size="sm" checked={field.value} onCheckedChange={field.onChange} onBlur={field.onBlur} />
                  <Label htmlFor={languageId} className="text-xs font-normal">
                    Sertakan bahasa Indonesia (communication, preferred)
                  </Label>
                </div>
              )}
            />
          </FormSection>

          <PatientDigest digest={formDigest} />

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
          <PatientDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "Patient", … }'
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

export default function PatientForm({ method, onSubmit, loading, autofillRaw }: ResourceFormProps<PatientPayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: PatientPayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
