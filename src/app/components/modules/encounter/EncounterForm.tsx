"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { PlusIcon, Trash2Icon, WandSparklesIcon } from "lucide-react";
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type FieldErrors,
  type Resolver,
} from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  encounterFormSchema,
  encounterGetSchema,
  needsSecondTime,
  type EncounterFormValues,
  type EncounterGetValues,
  type EncounterStatusValue,
} from "@/app/lib/schemas/encounter.schema";
import type { EncounterPayload, EncounterStatusHistory } from "@/app/lib/types/fhir";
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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { EncounterDigest, digestEncounter, useEncounterDigest } from "./EncounterDigest";
import {
  CLASS_OPTIONS,
  CLASS_SYSTEM,
  DIAGNOSIS_ROLE_OPTIONS,
  DIAGNOSIS_ROLE_SYSTEM,
  ORG_ID,
  PARTICIPANT_OPTIONS,
  PARTICIPANT_SYSTEM,
  SERVICE_CLASS_INPATIENT,
  SERVICE_CLASS_OPTIONS,
  SERVICE_CLASS_OUTPATIENT,
  SERVICE_CLASS_URL,
  STATUS_OPTIONS,
  UPGRADE_CLASS_SYSTEM,
  UPGRADE_OPTIONS,
  classMeta,
  diagnosisRoleMeta,
  identifierSystem,
  participantMeta,
  serviceClassMeta,
  statusMeta,
  upgradeMeta,
} from "./encounter-options";

const ENDPOINT = "/Encounter";
const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";
const MONO = "font-mono text-xs md:text-xs";

/**
 * Contoh payload — pola "Encounter" koleksi Postman resmi Satu Sehat
 * (rawat jalan selesai: arrived → in-progress → finished). Ganti
 * referensinya sebelum kirim.
 */
const EXAMPLE_ENCOUNTER = JSON.stringify(
  {
    resourceType: "Encounter",
    identifier: [{ system: identifierSystem(ORG_ID), value: "P20261207001" }],
    status: "finished",
    class: { system: CLASS_SYSTEM, code: "AMB", display: "ambulatory" },
    subject: { reference: "Patient/PXXXXXXXXXX", display: "Nama pasien" },
    participant: [
      {
        type: [{ coding: [{ system: PARTICIPANT_SYSTEM, code: "ATND", display: "attender" }] }],
        individual: { reference: "Practitioner/NXXXXXXXXX", display: "Nama dokter" },
      },
    ],
    period: { start: "2026-12-07T08:00:00+08:00", end: "2026-12-07T10:00:00+08:00" },
    location: [{ location: { reference: "Location/LOCATION_UUID", display: "Poli umum" } }],
    diagnosis: [
      {
        condition: { reference: "Condition/CONDITION_UUID", display: "Nama diagnosis" },
        use: { coding: [{ system: DIAGNOSIS_ROLE_SYSTEM, code: "DD", display: "Discharge diagnosis" }] },
        rank: 1,
      },
    ],
    statusHistory: [
      { status: "arrived", period: { start: "2026-12-07T08:00:00+08:00", end: "2026-12-07T08:15:00+08:00" } },
      { status: "in-progress", period: { start: "2026-12-07T08:15:00+08:00", end: "2026-12-07T10:00:00+08:00" } },
      { status: "finished", period: { start: "2026-12-07T10:00:00+08:00", end: "2026-12-07T10:00:00+08:00" } },
    ],
    serviceProvider: { reference: `Organization/${ORG_ID || "ORG_ID_NOT_SET"}` },
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902), BUKAN resource Encounter. */
const EXAMPLE_PATCH = JSON.stringify([{ op: "replace", path: "/status", value: "finished" }], null, 2);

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
  } = useForm<EncounterGetValues>({
    resolver: yupResolver(encounterGetSchema) as unknown as Resolver<EncounterGetValues>,
    defaultValues: { encounterId: "", patientId: "" },
  });

  const onValid = (data: EncounterGetValues) => {
    if (!data.encounterId && !data.patientId) {
      setError("encounterId", { message: "Isi ID Encounter, atau cari dengan pasien" });
      setFocus("encounterId");
      return;
    }
    // ID diisi → ambil satu kunjungan; pasien diabaikan.
    if (data.encounterId) {
      onSubmit({ resourceId: data.encounterId });
      return;
    }
    onSubmit({ queryParams: { subject: `Patient/${data.patientId}` } });
  };

  return (
    <search aria-label="Cari Encounter" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu kunjungan, atau cari semua kunjungan milik pasien."
        >
          <div className="grid gap-3 @md/form:grid-cols-2">
            <FormField label="ID Encounter" hint="Bila diisi, pasien diabaikan" error={errors.encounterId?.message}>
              {(a) => <Input {...a} {...ID_INPUT} {...register("encounterId")} placeholder="UUID Encounter" className={MONO} />}
            </FormField>
            <FormField label="Pasien" hint="subject" error={errors.patientId?.message}>
              {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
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

const CLASS_CHOICES: readonly ChoiceOption<EncounterFormValues["classCode"]>[] = CLASS_OPTIONS.map((c) => ({
  value: c.value,
  label: c.label,
  icon: c.icon,
}));
const STATUS_CHOICES: readonly ChoiceOption<EncounterStatusValue>[] = STATUS_OPTIONS.map((s) => ({
  value: s.value,
  label: s.label,
  icon: s.icon,
}));
const PARTICIPANT_CHOICES: readonly ChoiceOption<EncounterFormValues["participantType"]>[] = PARTICIPANT_OPTIONS;
const ROLE_CHOICES: readonly ChoiceOption<EncounterFormValues["diagnoses"][number]["role"]>[] = DIAGNOSIS_ROLE_OPTIONS;
const UPGRADE_CHOICES: readonly ChoiceOption<EncounterFormValues["upgradeClass"]>[] = UPGRADE_OPTIONS;

/** Label waktu kedua menurut status. */
const SECOND_TIME_LABEL: Partial<Record<EncounterStatusValue, string>> = {
  triaged: "Triase",
  "in-progress": "Mulai dilayani",
  finished: "Mulai dilayani",
  onleave: "Mulai izin keluar",
};

/** Kelas layanan bawaan saat sakelar dinyalakan / kelas kunjungan berganti. */
const defaultServiceClass = (classCode: string | undefined) => (classCode === "IMP" ? "3" : "reguler");
const serviceClassFits = (code: string | undefined, classCode: string | undefined) => {
  const sc = serviceClassMeta(code);
  return Boolean(sc) && sc!.inpatient === (classCode === "IMP");
};

type Values = Partial<EncounterFormValues>;
type TimeKey = "arrivedAt" | "inProgressAt" | "finishedAt";

/**
 * Langkah riwayat status per status akhir. Waktu tiap langkah diambil dari
 * isian; Dibatalkan/Salah input memakai waktu selesai bila ada.
 */
function historySteps(status: EncounterStatusValue, hasEnd: boolean): [EncounterStatusValue, TimeKey][] {
  switch (status) {
    case "planned":
      return [["planned", "arrivedAt"]];
    case "arrived":
      return [["arrived", "arrivedAt"]];
    case "triaged":
    case "in-progress":
    case "onleave":
      return [
        ["arrived", "arrivedAt"],
        [status, "inProgressAt"],
      ];
    case "finished":
      return [
        ["arrived", "arrivedAt"],
        ["in-progress", "inProgressAt"],
        ["finished", "finishedAt"],
      ];
    default:
      return [
        ["arrived", "arrivedAt"],
        [status, hasEnd ? "finishedAt" : "arrivedAt"],
      ];
  }
}

/** Nomor kunjungan manual unik, mis. "MAN261207143005" (jam dinding WITA + acak). */
function generateIdentifier(): string {
  const digits = nowWallClock().replace(/\D/g, "").slice(2);
  return `MAN${digits}${String(Math.floor(Math.random() * 100)).padStart(2, "0")}`;
}

/**
 * Rakit payload dari isian. Toleran terhadap isian belum lengkap (dipakai juga
 * untuk ringkasan langsung) — validasi tetap di skema sebelum kirim.
 */
function buildPayload(data: Values, method: HttpMethod): EncounterPayload {
  const t = (v: string | undefined) => (v ?? "").trim();
  const id = t(data.encounterId);
  const status = (data.status ?? "arrived") as EncounterStatusValue;
  const cls = classMeta(data.classCode);
  const hasEnd = status === "finished" || data.endSet === true;
  const iso = (k: TimeKey) => wallClockToIso(data[k]);
  const start = iso("arrivedAt");
  const end = hasEnd ? iso("finishedAt") : null;

  // Riwayat status: entri ditutup oleh awal entri berikutnya; entri terakhir
  // ditutup waktu selesai bila ada (Rule 10122 — semua tertutup saat Selesai).
  const steps = historySteps(status, hasEnd);
  const statusHistory: EncounterStatusHistory[] = steps.flatMap(([s, key], i) => {
    const stepStart = iso(key);
    if (!stepStart) return [];
    const next = steps[i + 1];
    const stepEnd = next ? iso(next[1]) : end;
    return [{ status: s, period: { start: stepStart, ...(stepEnd ? { end: stepEnd } : {}) } }];
  });

  const patient = t(data.patientId);
  const patientName = t(data.patientDisplay);
  const practitioner = t(data.practitionerId);
  const practitionerName = t(data.practitionerDisplay);
  const role = participantMeta(data.participantType);
  const location = t(data.locationId);
  const locationName = t(data.locationDisplay);
  const sc = data.serviceClassSet ? serviceClassMeta(data.serviceClass) : undefined;
  const upgrade = upgradeMeta(data.upgradeClass) ?? UPGRADE_OPTIONS[0];
  const identifier = t(data.identifierValue);
  const diagnoses = (data.diagnoses ?? []).filter((d) => d && t(d.conditionId));

  return {
    resourceType: "Encounter",
    // PUT: id di body wajib sama dengan id di URL.
    ...(method === "PUT" && id ? { id } : {}),
    ...(identifier ? { identifier: [{ system: identifierSystem(ORG_ID), value: identifier }] } : {}),
    status,
    class: { system: CLASS_SYSTEM, code: cls?.value ?? "", display: cls?.display ?? "" },
    subject: { reference: patient ? `Patient/${patient}` : "", ...(patientName ? { display: patientName } : {}) },
    ...(practitioner
      ? {
          participant: [
            {
              type: [{ coding: [{ system: PARTICIPANT_SYSTEM, code: role?.value ?? "ATND", display: role?.display ?? "attender" }] }],
              individual: {
                reference: `Practitioner/${practitioner}`,
                ...(practitionerName ? { display: practitionerName } : {}),
              },
            },
          ],
        }
      : {}),
    ...(start ? { period: { start, ...(end ? { end } : {}) } } : {}),
    ...(location
      ? {
          location: [
            {
              ...(sc
                ? {
                    extension: [
                      {
                        url: SERVICE_CLASS_URL,
                        extension: [
                          {
                            url: "value",
                            valueCodeableConcept: {
                              coding: [
                                {
                                  system: sc.inpatient ? SERVICE_CLASS_INPATIENT : SERVICE_CLASS_OUTPATIENT,
                                  code: sc.value,
                                  display: sc.display,
                                },
                              ],
                            },
                          },
                          {
                            url: "upgradeClassIndicator",
                            valueCodeableConcept: {
                              coding: [{ system: UPGRADE_CLASS_SYSTEM, code: upgrade.value, display: upgrade.display }],
                            },
                          },
                        ],
                      },
                    ],
                  }
                : {}),
              location: { reference: `Location/${location}`, ...(locationName ? { display: locationName } : {}) },
            },
          ],
        }
      : {}),
    ...(diagnoses.length
      ? {
          diagnosis: diagnoses.map((d, i) => {
            const r = diagnosisRoleMeta(d.role) ?? DIAGNOSIS_ROLE_OPTIONS[0];
            const name = t(d.conditionDisplay);
            return {
              condition: { reference: `Condition/${t(d.conditionId)}`, ...(name ? { display: name } : {}) },
              use: { coding: [{ system: DIAGNOSIS_ROLE_SYSTEM, code: r.value, display: r.display }] },
              rank: i + 1,
            };
          }),
        }
      : {}),
    ...(statusHistory.length ? { statusHistory } : {}),
    serviceProvider: { reference: `Organization/${ORG_ID || "ORG_ID_NOT_SET"}` },
  };
}

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: EncounterPayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;
  const endSwitchId = useId();
  const classSwitchId = useId();
  const diagnosisHeadId = useId();

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_ENCOUNTER);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);
  const addDiagnosisRef = useRef<HTMLButtonElement>(null);

  const rawDigest = useEncounterDigest(mode === "raw" && !isPatch ? rawJson : "");

  // Autofill dari panel SIMGOS → pindah ke JSON mentah & isi payload
  // ("Gunakan untuk PUT" menyertakan `id` → terisi di kolom ID).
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
  } = useForm<EncounterFormValues>({
    resolver: yupResolver(encounterFormSchema) as unknown as Resolver<EncounterFormValues>,
    defaultValues: {
      encounterId: "",
      classCode: "AMB",
      status: "arrived",
      identifierValue: "",
      arrivedAt: nowWallClock(),
      inProgressAt: "",
      endSet: false,
      finishedAt: "",
      patientId: "",
      patientDisplay: "",
      participantType: "ATND",
      practitionerId: "",
      practitionerDisplay: "",
      locationId: "",
      locationDisplay: "",
      serviceClassSet: false,
      serviceClass: "",
      upgradeClass: "kelas-tetap",
      diagnoses: [],
    },
  });
  const { fields: dxFields, append: appendDx, remove: removeDx } = useFieldArray({ control, name: "diagnoses" });

  const watched = useWatch({ control }) as Values;
  const { status, classCode, endSet, serviceClassSet } = watched;
  const finished = status === "finished";
  const secondTime = needsSecondTime(status);
  const showEnd = finished || endSet === true;
  const formDigest = useMemo(
    () => (mode === "form" ? digestEncounter(buildPayload(watched, method) as unknown as Record<string, unknown>) : null),
    [mode, watched, method],
  );
  const serviceChoices = useMemo(
    () =>
      SERVICE_CLASS_OPTIONS.filter((o) => o.inpatient === (classCode === "IMP")).map((o) => ({
        value: o.value,
        label: o.label,
      })) as ChoiceOption<EncounterFormValues["serviceClass"] & string>[],
    [classCode],
  );

  const revalidate = (...names: (keyof EncounterFormValues)[]) => {
    if (submitCount > 0) void trigger(names);
  };

  /** Status berganti → isi waktu yang kini dibutuhkan agar tidak memilih dari kosong. */
  const onStatusChange = (next: EncounterStatusValue) => {
    if (needsSecondTime(next) && !getValues("inProgressAt")) setValue("inProgressAt", getValues("arrivedAt"));
    if (next === "finished" && !getValues("finishedAt")) setValue("finishedAt", nowWallClock());
    revalidate("inProgressAt", "finishedAt", "diagnoses");
  };

  const onClassChange = (next: EncounterFormValues["classCode"]) => {
    if (getValues("serviceClassSet") && !serviceClassFits(getValues("serviceClass"), next)) {
      setValue("serviceClass", defaultServiceClass(next) as EncounterFormValues["serviceClass"]);
    }
  };

  const onValidForm = (data: EncounterFormValues) => {
    if (method === "PUT" && !data.encounterId) {
      setError("encounterId", { message: "ID Encounter wajib untuk PUT" });
      setFocus("encounterId");
      return;
    }
    onSubmit({ payload: buildPayload(data, method), resourceId: method === "PUT" ? data.encounterId : undefined });
  };

  // Galat daftar diagnosis (minimal satu saat Selesai) tidak punya kolom →
  // fokus ke "Tambah diagnosis" bila hanya itu yang salah.
  const onInvalidForm = (errs: FieldErrors<EncounterFormValues>) => {
    const keys = Object.keys(errs);
    if (keys.length === 1 && keys[0] === "diagnoses" && !Array.isArray(errs.diagnoses)) {
      addDiagnosisRef.current?.focus();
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
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "Encounter") {
      error = "Payload harus berupa objek dengan \"resourceType\": \"Encounter\". Untuk JSON Patch, pilih metode PATCH.";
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
      setRawIdError(`ID Encounter wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({ payload: parsed as EncounterPayload | unknown[], resourceId: needsId ? id : undefined });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues(), method)));
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;
  const dxListError =
    errors.diagnoses && !Array.isArray(errors.diagnoses)
      ? (errors.diagnoses.root?.message ?? (errors.diagnoses as { message?: string }).message)
      : undefined;

  const idField = (
    <FormField
      label="ID Encounter"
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
          placeholder="UUID Encounter"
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
          operasi yang hanya mengubah bagian tertentu, mis. <code className="font-mono text-[11px]">replace /status</code>.
          Untuk menandai Selesai, sertakan juga <code className="font-mono text-[11px]">/period/end</code>,{" "}
          <code className="font-mono text-[11px]">/statusHistory</code>, dan <code className="font-mono text-[11px]">/diagnosis</code>.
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
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /status atau /period/end."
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
              <FormField label="ID Encounter" required hint={UUID_HINT} error={errors.encounterId?.message}>
                {(a) => <Input {...a} {...ID_INPUT} {...register("encounterId")} placeholder="UUID Encounter" className={MONO} />}
              </FormField>
            </FormSection>
          )}

          <FormSection title="Kunjungan" description="Kelas dan status menentukan isian waktu serta riwayat status.">
            <Controller
              control={control}
              name="classCode"
              render={({ field }) => (
                <FormField label="Kelas" required hint="class · v3-ActCode" error={errors.classCode?.message}>
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={CLASS_CHOICES}
                      value={field.value}
                      onChange={(v) => {
                        field.onChange(v);
                        onClassChange(v);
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
                <FormField
                  label="Status"
                  required
                  hint={statusMeta(status)?.hint}
                  error={errors.status?.message}
                >
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={STATUS_CHOICES}
                      value={field.value}
                      onChange={(v) => {
                        field.onChange(v);
                        onStatusChange(v);
                      }}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            <FormField
              label="No. kunjungan"
              required
              hint="identifier — nomor unik di fasilitas, mis. No. Pendaftaran"
              error={errors.identifierValue?.message}
              className="@md/form:max-w-sm"
            >
              {(a) => (
                <InputGroup>
                  <InputGroupInput
                    {...a}
                    {...ID_INPUT}
                    {...register("identifierValue")}
                    placeholder="mis. 2612070001"
                    className={MONO}
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="xs"
                      onClick={() => {
                        setValue("identifierValue", generateIdentifier(), { shouldDirty: true });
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
          </FormSection>

          <FormSection
            title="Waktu"
            description="Jam dalam WITA. Riwayat status disusun otomatis dari waktu ini — Tiba → Berlangsung → Selesai, setiap entri ditutup."
          >
            <div className="grid gap-3 @md/form:grid-cols-2 @3xl/form:grid-cols-3">
              <Controller
                control={control}
                name="arrivedAt"
                render={({ field }) => (
                  <FormField
                    label={status === "planned" ? "Rencana tiba" : "Tiba"}
                    required
                    hint="period.start"
                    error={errors.arrivedAt?.message}
                  >
                    {(a) => (
                      <DateTimeField
                        {...a}
                        ref={field.ref}
                        value={field.value}
                        onChange={(v) => {
                          field.onChange(v);
                          revalidate("inProgressAt", "finishedAt");
                        }}
                        onBlur={field.onBlur}
                      />
                    )}
                  </FormField>
                )}
              />
              {/* Tetap dipasang (hanya disembunyikan) → urutan fokus galat = urutan tampilan. */}
              <div hidden={!secondTime}>
                <Controller
                  control={control}
                  name="inProgressAt"
                  render={({ field }) => (
                    <FormField
                      label={SECOND_TIME_LABEL[status as EncounterStatusValue] ?? "Mulai dilayani"}
                      required
                      hint="Tidak sebelum waktu tiba"
                      error={errors.inProgressAt?.message}
                    >
                      {(a) => (
                        <DateTimeField
                          {...a}
                          ref={field.ref}
                          value={field.value}
                          onChange={(v) => {
                            field.onChange(v);
                            revalidate("finishedAt");
                          }}
                          onBlur={field.onBlur}
                        />
                      )}
                    </FormField>
                  )}
                />
              </div>
              <div hidden={!showEnd}>
                <Controller
                  control={control}
                  name="finishedAt"
                  render={({ field }) => (
                    <FormField label="Selesai" required hint="period.end" error={errors.finishedAt?.message}>
                      {(a) => (
                        <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                      )}
                    </FormField>
                  )}
                />
              </div>
            </div>
            {!finished && (
              <Controller
                control={control}
                name="endSet"
                render={({ field }) => (
                  <div className="flex items-center gap-2">
                    <Switch
                      id={endSwitchId}
                      ref={field.ref}
                      size="sm"
                      checked={field.value}
                      onBlur={field.onBlur}
                      onCheckedChange={(on) => {
                        field.onChange(on);
                        if (on && !getValues("finishedAt")) setValue("finishedAt", nowWallClock());
                        revalidate("finishedAt");
                      }}
                    />
                    <Label htmlFor={endSwitchId} className="text-xs font-normal">
                      Ada waktu selesai <span className="text-muted-foreground">(period.end)</span>
                    </Label>
                  </div>
                )}
              />
            )}
          </FormSection>

          <FormSection title="Pasien & nakes">
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Pasien" required error={errors.patientId?.message}>
                {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
              </FormField>
              <FormField label="Nama pasien" hint="Opsional" error={errors.patientDisplay?.message}>
                {(a) => <Input {...a} {...register("patientDisplay")} autoComplete="off" placeholder="Nama lengkap" />}
              </FormField>
            </div>
            <Controller
              control={control}
              name="participantType"
              render={({ field }) => (
                <FormField
                  label="Peran praktisi"
                  required
                  hint="participant.type — data SIMGOS memakai Penanggung jawab"
                  error={errors.participantType?.message}
                >
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={PARTICIPANT_CHOICES}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Praktisi" required hint="DPJP / dokter yang melayani" error={errors.practitionerId?.message}>
                {(a) => <RefInput {...a} prefix="Practitioner/" {...register("practitionerId")} placeholder="ID IHS nakes" />}
              </FormField>
              <FormField label="Nama praktisi" hint="Opsional" error={errors.practitionerDisplay?.message}>
                {(a) => <Input {...a} {...register("practitionerDisplay")} autoComplete="off" placeholder="Nama nakes" />}
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Lokasi" description="Ruang atau poli tempat pasien dilayani (Location yang sudah terdaftar).">
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Lokasi" required error={errors.locationId?.message}>
                {(a) => <RefInput {...a} prefix="Location/" {...register("locationId")} placeholder="UUID Location" />}
              </FormField>
              <FormField label="Nama lokasi" hint="Opsional" error={errors.locationDisplay?.message}>
                {(a) => <Input {...a} {...register("locationDisplay")} autoComplete="off" placeholder="mis. Poli umum" />}
              </FormField>
            </div>
            <Controller
              control={control}
              name="serviceClassSet"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch
                    id={classSwitchId}
                    ref={field.ref}
                    size="sm"
                    checked={field.value}
                    onBlur={field.onBlur}
                    onCheckedChange={(on) => {
                      field.onChange(on);
                      if (on && !serviceClassFits(getValues("serviceClass"), getValues("classCode"))) {
                        setValue("serviceClass", defaultServiceClass(getValues("classCode")) as EncounterFormValues["serviceClass"]);
                      }
                      revalidate("serviceClass");
                    }}
                  />
                  <Label htmlFor={classSwitchId} className="text-xs font-normal">
                    Catat kelas layanan <span className="text-muted-foreground">(ekstensi ServiceClass)</span>
                  </Label>
                </div>
              )}
            />
            <div hidden={!serviceClassSet} className="grid gap-3 @lg/form:grid-cols-2">
              <Controller
                control={control}
                name="serviceClass"
                render={({ field }) => (
                  <FormField
                    label="Kelas layanan"
                    required
                    hint={classCode === "IMP" ? "Kelas perawatan rawat inap" : "Kelas layanan rawat jalan / IGD"}
                    error={errors.serviceClass?.message}
                  >
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        variant="pills"
                        options={serviceChoices}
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
                name="upgradeClass"
                render={({ field }) => (
                  <FormField label="Penanda kelas" hint="upgradeClassIndicator" error={errors.upgradeClass?.message}>
                    {(a) => (
                      <ChoiceField
                        {...a}
                        ref={field.ref}
                        variant="pills"
                        options={UPGRADE_CHOICES}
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

          <FormSection
            title="Diagnosis"
            description={
              finished
                ? "Wajib minimal satu untuk kunjungan Selesai (Rule 10457). Peringkat mengikuti urutan."
                : "Opsional sebelum Selesai. Condition harus sudah terkirim; peringkat mengikuti urutan."
            }
          >
            {dxFields.length > 0 && (
              <ol aria-label="Daftar diagnosis" className="space-y-2">
                {dxFields.map((f, index) => {
                  const err = Array.isArray(errors.diagnoses) ? errors.diagnoses[index] : undefined;
                  return (
                    <li
                      key={f.id}
                      role="group"
                      aria-label={`Diagnosis ${index + 1}`}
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
                          {index === 0 ? "Diagnosis utama" : `Diagnosis ${index + 1}`}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Hapus diagnosis ${index + 1}`}
                          onClick={() => {
                            removeDx(index);
                            window.setTimeout(() => {
                              if (index > 0) setFocus(`diagnoses.${index - 1}.conditionId`);
                              else addDiagnosisRef.current?.focus();
                            }, 0);
                            revalidate("diagnoses");
                          }}
                          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2Icon aria-hidden />
                        </Button>
                      </div>
                      <div className="grid gap-3 @md/form:grid-cols-2">
                        <FormField label="Condition" required error={err?.conditionId?.message}>
                          {(a) => (
                            <RefInput
                              {...a}
                              prefix="Condition/"
                              {...register(`diagnoses.${index}.conditionId`)}
                              placeholder="UUID Condition"
                              className="bg-card dark:bg-input/30"
                            />
                          )}
                        </FormField>
                        <FormField label="Nama diagnosis" hint="Opsional, mis. ICD-10" error={err?.conditionDisplay?.message}>
                          {(a) => (
                            <Input
                              {...a}
                              {...register(`diagnoses.${index}.conditionDisplay`)}
                              autoComplete="off"
                              placeholder="mis. Hipertensi esensial"
                              className="bg-card dark:bg-input/30"
                            />
                          )}
                        </FormField>
                      </div>
                      <Controller
                        control={control}
                        name={`diagnoses.${index}.role`}
                        render={({ field }) => (
                          <FormField label="Peran" required hint="diagnosis.use" error={err?.role?.message}>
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
                    </li>
                  );
                })}
              </ol>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button
                ref={addDiagnosisRef}
                type="button"
                variant="secondary"
                size="sm"
                aria-describedby={dxListError ? `${diagnosisHeadId}-error` : undefined}
                onClick={() => {
                  appendDx(
                    { conditionId: "", conditionDisplay: "", role: dxFields.length === 0 ? "DD" : "CM" },
                    { shouldFocus: true, focusName: `diagnoses.${dxFields.length}.conditionId` },
                  );
                  revalidate("diagnoses");
                }}
              >
                <PlusIcon aria-hidden data-icon="inline-start" />
                Tambah diagnosis
              </Button>
              <span className="text-xs text-muted-foreground tabular-nums">
                {dxFields.length === 0 ? "Belum ada diagnosis" : `${dxFields.length} diagnosis`}
              </span>
            </div>
            {dxListError && (
              <p id={`${diagnosisHeadId}-error`} className="text-xs text-destructive">
                {dxListError}
              </p>
            )}
          </FormSection>

          <EncounterDigest digest={formDigest} />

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
          <EncounterDigest digest={rawDigest.digest} problem={rawDigest.problem} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "Encounter", … }'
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

export default function EncounterForm({ method, onSubmit, loading, autofillRaw }: ResourceFormProps<EncounterPayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: EncounterPayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
