"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ListFilterIcon, PencilLineIcon, WandSparklesIcon } from "lucide-react";
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  AFTER_WAITLIST,
  CLOSED_STATUSES,
  episodeOfCareFormSchema,
  episodeOfCareGetSchema,
  type EpisodeOfCareFormValues,
  type EpisodeOfCareGetValues,
  type EpisodeStatusCode,
} from "@/app/lib/schemas/episode-of-care.schema";
import type { EpisodeOfCarePayload, EpisodeOfCareStatusHistory } from "@/app/lib/types/fhir";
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
import { EpisodeOfCareDigest, digestEpisodeOfCare, useEpisodeOfCareDigest } from "./EpisodeOfCareDigest";
import {
  CUSTOM,
  DIAGNOSIS_ROLE_OPTIONS,
  DIAGNOSIS_ROLE_SYSTEM,
  EOC_TYPE_SYSTEM,
  ORG_ID,
  STATUS_OPTIONS,
  TYPE_TEMPLATES,
  diagnosisRoleOf,
  episodeIdSystem,
  statusMeta,
  typeTemplateOf,
} from "./episode-of-care-options";

const ENDPOINT = "/EpisodeOfCare";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const MONO = "font-mono text-xs md:text-xs";

/** Nomor episode buatan form: "EOC" + jam dinding WITA (yyMMddHHmm) — 13 karakter seperti SIMGOS. */
function generateEpisodeNo(random = false): string {
  const digits = nowWallClock().replace(/\D/g, "").slice(2);
  return `EOC${digits}${random ? String(Math.floor(Math.random() * 100)).padStart(2, "0") : ""}`;
}

/**
 * Contoh payload — bentuk yang dikirim SIMGOS (sudah diterima Satu Sehat):
 * daftar tunggu → aktif, period hanya start. Ganti referensinya sebelum kirim.
 */
const EXAMPLE_EPISODE = JSON.stringify(
  {
    resourceType: "EpisodeOfCare",
    identifier: [{ system: episodeIdSystem(ORG_ID), value: "EOC2612071020" }],
    status: "active",
    statusHistory: [
      { status: "waitlist", period: { start: "2026-12-07T08:00:00+08:00", end: "2026-12-07T10:20:00+08:00" } },
      { status: "active", period: { start: "2026-12-07T10:20:00+08:00" } },
    ],
    type: [{ coding: [{ system: EOC_TYPE_SYSTEM, code: "cancer", display: "Cancer Management Care" }] }],
    patient: { reference: "Patient/PXXXXXXXXXX", display: "Nama pasien" },
    managingOrganization: { reference: `Organization/${ORG_ID || "ORG_ID"}` },
    period: { start: "2026-12-07T08:00:00+08:00" },
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902): tutup episode. */
const EXAMPLE_PATCH = JSON.stringify(
  [
    { op: "replace", path: "/status", value: "finished" },
    { op: "add", path: "/period/end", value: "2026-12-07T15:00:00+08:00" },
  ],
  null,
  2,
);

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

const ANY = "any";
const GET_STATUS_OPTIONS: readonly ChoiceOption[] = [
  { value: ANY, label: "Semua", icon: ListFilterIcon },
  ...STATUS_OPTIONS.filter((s) => s.value !== "entered-in-error").map((s) => ({ value: s.value, label: s.label, icon: s.icon })),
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
    setError,
    setFocus,
    formState: { errors },
  } = useForm<EpisodeOfCareGetValues>({
    resolver: yupResolver(episodeOfCareGetSchema) as unknown as Resolver<EpisodeOfCareGetValues>,
    defaultValues: { episodeId: "", patientId: "", status: "" },
  });

  const onValid = (data: EpisodeOfCareGetValues) => {
    if (!data.episodeId && !data.patientId) {
      setError("episodeId", { message: "Isi ID EpisodeOfCare, atau cari dengan pasien" });
      setFocus("episodeId");
      return;
    }
    // ID diisi → ambil satu episode; parameter lain tidak berlaku.
    if (data.episodeId) {
      onSubmit({ resourceId: data.episodeId });
      return;
    }
    onSubmit({ queryParams: { patient: data.patientId, status: data.status || undefined } });
  };

  return (
    <search aria-label="Cari EpisodeOfCare" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu episode, atau cari semua episode milik pasien (bisa disaring status)."
        >
          <FormField label="ID EpisodeOfCare" hint="Opsional — bila diisi, parameter lain diabaikan" error={errors.episodeId?.message}>
            {(a) => <Input {...a} {...ID_INPUT} {...register("episodeId")} placeholder="UUID EpisodeOfCare" className={MONO} />}
          </FormField>
          <FormField label="Pasien" hint="patient" error={errors.patientId?.message}>
            {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
          </FormField>
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <FormField label="Status" hint="Hanya berlaku saat mencari dengan pasien" error={errors.status?.message}>
                {(a) => (
                  <ChoiceField
                    {...a}
                    ref={field.ref}
                    variant="pills"
                    options={GET_STATUS_OPTIONS}
                    value={field.value || ANY}
                    onChange={(v) => field.onChange(v === ANY ? "" : v)}
                    onBlur={field.onBlur}
                  />
                )}
              </FormField>
            )}
          />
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

const STATUS_CHOICES: readonly ChoiceOption<EpisodeStatusCode>[] = STATUS_OPTIONS.map((s) => ({
  value: s.value,
  label: s.label,
  icon: s.icon,
}));

const ROLE_CHOICES: readonly ChoiceOption<EpisodeOfCareFormValues["diagnosisRole"]>[] = DIAGNOSIS_ROLE_OPTIONS;

type Values = Partial<EpisodeOfCareFormValues>;

const isClosed = (s: string | undefined) => !!s && (CLOSED_STATUSES as readonly string[]).includes(s);
const canWaitlist = (s: string | undefined) => !!s && (AFTER_WAITLIST as readonly string[]).includes(s);

/**
 * Riwayat status disusun seperti SIMGOS: (opsional) `waitlist` dari mulai
 * episode sampai mulai status sekarang, lalu status sekarang (berakhir di
 * tanggal selesai bila ada).
 */
function buildHistory(data: Values): EpisodeOfCareStatusHistory[] {
  const status = data.status ?? "active";
  const start = wallClockToIso(data.periodStart);
  const end = wallClockToIso(data.periodEnd);
  const waitlist = data.waitlistSet && canWaitlist(status);
  const current = waitlist ? wallClockToIso(data.statusStart) : start;
  const entries: EpisodeOfCareStatusHistory[] = [];
  if (waitlist && start) {
    entries.push({ status: "waitlist", period: { start, ...(current ? { end: current } : {}) } });
  }
  if (current) entries.push({ status, period: { start: current, ...(end ? { end } : {}) } });
  return entries;
}

/**
 * Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai juga
 * untuk ringkasan langsung) — validasi tetap di skema sebelum kirim.
 */
function buildPayload(data: Values, method: HttpMethod): EpisodeOfCarePayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.episodeId);
  const no = t(data.identifierValue);
  const patient = t(data.patientId);
  const patientName = t(data.patientDisplay);
  const manager = t(data.careManagerId);
  const managerName = t(data.careManagerDisplay);
  const start = wallClockToIso(data.periodStart);
  const end = wallClockToIso(data.periodEnd);
  const history = buildHistory(data);
  const condition = t(data.conditionId);
  const role = diagnosisRoleOf(data.diagnosisRole);

  return {
    resourceType: "EpisodeOfCare",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    ...(no ? { identifier: [{ system: episodeIdSystem(ORG_ID), value: no }] } : {}),
    status: data.status ?? "active",
    ...(history.length ? { statusHistory: history } : {}),
    type: [{ coding: [{ system: EOC_TYPE_SYSTEM, code: t(data.typeCode), display: t(data.typeDisplay) }] }],
    ...(data.diagnosisSet && condition
      ? {
          diagnosis: [
            {
              condition: {
                reference: `Condition/${condition}`,
                ...(t(data.conditionDisplay) ? { display: t(data.conditionDisplay) } : {}),
              },
              ...(role ? { role: { coding: [{ system: DIAGNOSIS_ROLE_SYSTEM, code: role.value, display: role.display }] } } : {}),
              rank: Number(data.diagnosisRank) || 1,
            },
          ],
        }
      : {}),
    patient: { reference: patient ? `Patient/${patient}` : "", ...(patientName ? { display: patientName } : {}) },
    ...(ORG_ID ? { managingOrganization: { reference: `Organization/${ORG_ID}` } } : {}),
    ...(start ? { period: { start, ...(end ? { end } : {}) } } : {}),
    ...(manager
      ? { careManager: { reference: `Practitioner/${manager}`, ...(managerName ? { display: managerName } : {}) } }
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
  onSubmit: (params: { payload: EpisodeOfCarePayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;
  const waitlistSwitchId = useId();
  const diagnosisSwitchId = useId();

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_EPISODE);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  // "Isi sendiri" dipilih tanpa kode → tetap tampak terpilih.
  const [customType, setCustomType] = useState(false);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);

  const rawDigest = useEpisodeOfCareDigest(mode === "raw" && !isPatch ? rawJson : "");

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
  } = useForm<EpisodeOfCareFormValues>({
    resolver: yupResolver(episodeOfCareFormSchema) as unknown as Resolver<EpisodeOfCareFormValues>,
    defaultValues: {
      episodeId: "",
      identifierValue: generateEpisodeNo(),
      typeCode: "cancer",
      typeDisplay: "Cancer Management Care",
      status: "active",
      periodStart: nowWallClock(),
      waitlistSet: false,
      statusStart: "",
      periodEnd: "",
      diagnosisSet: false,
      conditionId: "",
      conditionDisplay: "",
      diagnosisRole: "DD",
      diagnosisRank: 1,
      patientId: "",
      patientDisplay: "",
      careManagerId: "",
      careManagerDisplay: "",
    },
  });

  const watched = useWatch({ control }) as Values;
  const { typeCode, status, waitlistSet, diagnosisSet } = watched;
  const activeType = typeTemplateOf(typeCode);
  const typeValue = activeType?.key ?? (customType || (typeCode ?? "").trim() ? CUSTOM : "");
  const closed = isClosed(status);
  const waitlistAllowed = canWaitlist(status);
  const formDigest = useMemo(
    () =>
      mode === "form"
        ? digestEpisodeOfCare(buildPayload(watched, method) as unknown as Record<string, unknown>)
        : null,
    [mode, watched, method],
  );

  const revalidate = (...names: (keyof EpisodeOfCareFormValues)[]) => {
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

  const onValidForm = (data: EpisodeOfCareFormValues) => {
    if (method === "PUT" && !data.episodeId) {
      setError("episodeId", { message: "ID EpisodeOfCare wajib untuk PUT" });
      setFocus("episodeId");
      return;
    }
    onSubmit({ payload: buildPayload(data, method), resourceId: method === "PUT" ? data.episodeId : undefined });
  };

  const handleRawSubmit = () => {
    const text = isPatch ? patchJson : rawJson;
    const parsed = safeJsonParse(text);
    let error: string | null = null;
    if (parsed === null || typeof parsed !== "object") {
      error = "JSON tidak valid. Periksa tanda kutip, koma, dan kurung.";
    } else if (isPatch) {
      error = patchError(parsed);
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "EpisodeOfCare") {
      error = "Payload harus berupa objek dengan \"resourceType\": \"EpisodeOfCare\". Untuk JSON Patch, pilih metode PATCH.";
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
      setRawIdError(`ID EpisodeOfCare wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as EpisodeOfCarePayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;
  const statusLabel = statusMeta(status)?.label ?? "status sekarang";

  const idField = (
    <FormField
      label="ID EpisodeOfCare"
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
          placeholder="UUID EpisodeOfCare"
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
          operasi yang hanya mengubah bagian tertentu. Contoh di bawah menutup episode —{" "}
          <code className="font-mono text-[11px]">replace /status</code> menjadi Selesai dan{" "}
          <code className="font-mono text-[11px]">add /period/end</code>.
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
          placeholder='[{ "op": "replace", "path": "/status", "value": "finished" }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status, /period/end, atau /careManager."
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
              <FormField label="ID EpisodeOfCare" required hint={UUID_HINT} error={errors.episodeId?.message}>
                {(a) => (
                  <Input {...a} {...ID_INPUT} {...register("episodeId")} placeholder="UUID EpisodeOfCare" className={MONO} />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Episode"
            description="SIMGOS membangun episode Kanker berstatus Aktif dari diagnosis utama kanker. Jenis lain memakai kode CodeSystem Kemkes."
          >
            <FormField
              label="No. episode"
              required
              hint="identifier — nomor lokal RS"
              error={errors.identifierValue?.message}
            >
              {(a) => (
                <InputGroup>
                  <InputGroupInput {...a} {...ID_INPUT} {...register("identifierValue")} placeholder="No. episode" className={MONO} />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="xs"
                      aria-label="Buat No. episode"
                      onClick={() => {
                        setValue("identifierValue", generateEpisodeNo(true), opts);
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
            <FormField label="Jenis episode" hint={activeType?.hint}>
              {(a) => <ChoiceField {...a} variant="pills" options={TYPE_OPTIONS} value={typeValue} onChange={applyType} />}
            </FormField>
            <div className="grid gap-3 @md/form:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]">
              <FormField label="Kode jenis" required hint="episodeofcare-type" error={errors.typeCode?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("typeCode")} placeholder="mis. cancer" className={MONO} />}
              </FormField>
              <FormField label="Nama jenis" required hint="Display resmi, bahasa Inggris" error={errors.typeDisplay?.message}>
                {(a) => <Input {...a} {...register("typeDisplay")} autoComplete="off" placeholder="mis. Cancer Management Care" />}
              </FormField>
            </div>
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
                      onChange={(v) => {
                        field.onChange(v);
                        revalidate("periodEnd", "statusStart");
                      }}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
          </FormSection>

          <FormSection
            title="Periode & riwayat status"
            description="Jam dalam WITA. Riwayat status (statusHistory) disusun otomatis dari isian ini — lihat linimasa di ringkasan."
          >
            <div className="grid gap-3 @md/form:grid-cols-2">
              <Controller
                control={control}
                name="periodStart"
                render={({ field }) => (
                  <FormField label="Mulai episode" required hint="period.start" error={errors.periodStart?.message}>
                    {(a) => (
                      <DateTimeField
                        {...a}
                        ref={field.ref}
                        value={field.value}
                        onChange={(v) => {
                          field.onChange(v);
                          revalidate("statusStart", "periodEnd");
                        }}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
              <Controller
                control={control}
                name="periodEnd"
                render={({ field }) => (
                  <FormField
                    label="Selesai"
                    required={closed}
                    hint={closed ? "period.end — wajib untuk Selesai / Batal" : "Opsional — kosongkan bila masih berjalan"}
                    error={errors.periodEnd?.message}
                  >
                    {(a) => (
                      <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                    )}
                  </FormField>
                )}
              />
            </div>
            <div hidden={!waitlistAllowed} className="space-y-3">
              <Controller
                control={control}
                name="waitlistSet"
                render={({ field }) => (
                  <div className="flex items-center gap-2">
                    <Switch
                      id={waitlistSwitchId}
                      ref={field.ref}
                      size="sm"
                      checked={field.value}
                      onBlur={field.onBlur}
                      onCheckedChange={(on) => {
                        field.onChange(on);
                        // Mulai dari mulai episode agar tidak memilih dari kosong.
                        if (on && !getValues("statusStart")) setValue("statusStart", getValues("periodStart"));
                        revalidate("statusStart", "periodEnd");
                      }}
                    />
                    <Label htmlFor={waitlistSwitchId} className="text-xs font-normal">
                      Ada masa daftar tunggu <span className="text-muted-foreground">(seperti SIMGOS)</span>
                    </Label>
                  </div>
                )}
              />
              {/* Tetap dipasang (hanya disembunyikan) → urutan fokus galat = urutan tampilan. */}
              <div hidden={!waitlistSet} className="space-y-2 rounded-lg bg-muted/40 p-3 dark:bg-input/20">
                <Controller
                  control={control}
                  name="statusStart"
                  render={({ field }) => (
                    <FormField
                      label={`Mulai ${statusLabel.toLowerCase()}`}
                      required
                      hint="Akhir daftar tunggu — tidak sebelum mulai episode"
                      error={errors.statusStart?.message}
                    >
                      {(a) => (
                        <DateTimeField
                          {...a}
                          ref={field.ref}
                          value={field.value}
                          onChange={(v) => {
                            field.onChange(v);
                            revalidate("periodEnd");
                          }}
                          onBlur={field.onBlur}
                          className="@md/form:max-w-80"
                        />
                      )}
                    </FormField>
                  )}
                />
                <p className="text-xs text-muted-foreground">
                  Riwayat: Daftar tunggu (mulai episode → jam ini), lalu {statusLabel} sejak jam ini.
                </p>
              </div>
            </div>
          </FormSection>

          <FormSection title="Diagnosis" description="Opsional — SIMGOS tidak mengirimkannya. Merujuk Condition yang sudah terkirim.">
            <Controller
              control={control}
              name="diagnosisSet"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch
                    id={diagnosisSwitchId}
                    ref={field.ref}
                    size="sm"
                    checked={field.value}
                    onBlur={field.onBlur}
                    onCheckedChange={(on) => {
                      field.onChange(on);
                      revalidate("conditionId");
                    }}
                  />
                  <Label htmlFor={diagnosisSwitchId} className="text-xs font-normal">
                    Sertakan diagnosis <span className="text-muted-foreground">(diagnosis)</span>
                  </Label>
                </div>
              )}
            />
            <div hidden={!diagnosisSet} className="space-y-3 rounded-lg bg-muted/40 p-3 dark:bg-input/20">
              <div className="grid gap-3 @md/form:grid-cols-2">
                <FormField label="Condition" required hint="UUID Condition terkirim" error={errors.conditionId?.message}>
                  {(a) => <RefInput {...a} prefix="Condition/" {...register("conditionId")} placeholder="UUID Condition" />}
                </FormField>
                <FormField label="Nama diagnosis" hint="Opsional, mis. kode ICD-10 + nama" error={errors.conditionDisplay?.message}>
                  {(a) => <Input {...a} {...register("conditionDisplay")} autoComplete="off" placeholder="mis. C50.9 Kanker payudara" />}
                </FormField>
              </div>
              <div className="grid gap-3 @md/form:grid-cols-[minmax(0,1fr)_6rem]">
                <Controller
                  control={control}
                  name="diagnosisRole"
                  render={({ field }) => (
                    <FormField label="Peran" hint="diagnosis-role HL7" error={errors.diagnosisRole?.message}>
                      {(a) => (
                        <ChoiceField
                          {...a}
                          ref={field.ref}
                          variant="pills"
                          options={ROLE_CHOICES}
                          value={field.value}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                        />
                      )}
                    </FormField>
                  )}
                />
                <FormField label="Rank" hint="1 = utama" error={errors.diagnosisRank?.message}>
                  {(a) => (
                    <Input {...a} {...register("diagnosisRank")} inputMode="numeric" autoComplete="off" className="tabular-nums" />
                  )}
                </FormField>
              </div>
            </div>
          </FormSection>

          <FormSection title="Referensi">
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Pasien" required error={errors.patientId?.message}>
                {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
              </FormField>
              <FormField label="Nama pasien" hint="Opsional" error={errors.patientDisplay?.message}>
                {(a) => <Input {...a} {...register("patientDisplay")} autoComplete="off" placeholder="Nama lengkap" />}
              </FormField>
              <FormField label="Care manager" hint="Opsional — dokter penanggung jawab" error={errors.careManagerId?.message}>
                {(a) => <RefInput {...a} prefix="Practitioner/" {...register("careManagerId")} placeholder="ID IHS nakes" />}
              </FormField>
              <FormField label="Nama care manager" hint="Opsional" error={errors.careManagerDisplay?.message}>
                {(a) => <Input {...a} {...register("careManagerDisplay")} autoComplete="off" placeholder="Nama nakes" />}
              </FormField>
            </div>
            <p className="text-xs text-muted-foreground">
              Organisasi pengelola (managingOrganization) diisi otomatis dengan RS ini
              {ORG_ID ? (
                <>
                  {" "}
                  — <code className="font-mono text-[11px]">Organization/{ORG_ID}</code>.
                </>
              ) : (
                " bila ID organisasi sudah diatur."
              )}
            </p>
          </FormSection>

          <EpisodeOfCareDigest digest={formDigest} />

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
          <EpisodeOfCareDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "EpisodeOfCare", … }'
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

export default function EpisodeOfCareForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: ResourceFormProps<EpisodeOfCarePayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: EpisodeOfCarePayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
