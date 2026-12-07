"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlertIcon, LayersIcon, ListChecksIcon, PencilLineIcon, RotateCcwIcon, TriangleAlertIcon } from "lucide-react";
import { Controller, useForm, type FieldErrors, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  compositionFormSchema,
  compositionGetSchema,
  type CompositionFormValues,
  type CompositionGetValues,
  type CompositionStatus,
} from "@/app/lib/schemas/composition.schema";
import type { CompositionPayload } from "@/app/lib/types/fhir";
import type { HttpMethod } from "@/app/lib/types/api";
import type { DestaleInfo } from "@/app/lib/ihs/sync-client";
import { nowWallClock, wallClockToIso } from "@/app/lib/datetime-wita";
import { safeJsonParse, safeJsonStringify } from "@/app/lib/utils/security";
import { useReturnFocus } from "@/app/components/common/use-return-focus";
import { DestaleSummary } from "@/app/components/sync/DestaleSummary";
import { ChoiceField, type ChoiceOption } from "@/app/components/modules/form/ChoiceField";
import { DateTimeField } from "@/app/components/modules/form/DateTimeField";
import { FormField } from "@/app/components/modules/form/FormField";
import { FormSection } from "@/app/components/modules/form/FormSection";
import { PayloadModeToggle, type PayloadMode } from "@/app/components/modules/form/PayloadModeToggle";
import { RawJsonEditor } from "@/app/components/modules/form/RawJsonEditor";
import { RefInput } from "@/app/components/modules/form/RefInput";
import { SubmitBar } from "@/app/components/modules/form/SubmitBar";
import type { AutofillRaw, ResourceFormProps } from "@/app/components/modules/form/types";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { buildSectionViews, type SectionView } from "./composition-doc";
import {
  CATEGORY,
  DEFAULT_TYPE,
  LOINC_SYSTEM,
  ORG_ID,
  STATUS_HINT,
  STATUS_OPTIONS,
  identifierSystem,
} from "./composition-options";
import { DocumentOutline, useCompositionOutline } from "./DocumentOutline";
import { EMPTY_SECTION, SectionsField } from "./SectionsField";

const ENDPOINT = "/Composition";

// Atribut untuk input ID/kode: jangan dikoreksi/dikapitalisasi otomatis.
const ID_INPUT = {
  autoComplete: "off",
  autoCorrect: "off",
  autoCapitalize: "off",
  spellCheck: false,
} as const;

const UUID_HINT = "UUID dari Satu Sehat (36 karakter)";

/**
 * Contoh payload Composition — dari koleksi Postman resmi Satu Sehat
 * (Composition - Edukasi Diet). Isi awal editor JSON; ganti referensinya.
 */
const EXAMPLE_COMPOSITION = JSON.stringify(
  {
    resourceType: "Composition",
    identifier: { system: identifierSystem(ORG_ID), value: "P20240001" },
    status: "final",
    type: { coding: [{ system: LOINC_SYSTEM, ...DEFAULT_TYPE }] },
    category: [{ coding: [{ system: LOINC_SYSTEM, ...CATEGORY }] }],
    subject: { reference: "Patient/PXXXXXXXXXX", display: "Nama Pasien" },
    encounter: { reference: "Encounter/ENCOUNTER_UUID", display: "Kunjungan pasien" },
    date: "2024-01-01",
    author: [{ reference: "Practitioner/NXXXXXXXXX", display: "Nama Dokter" }],
    title: "Resume Medis Rawat Jalan",
    custodian: { reference: `Organization/${ORG_ID || "ORG_ID_NOT_SET"}` },
    section: [
      {
        code: { coding: [{ system: LOINC_SYSTEM, code: "42344-2", display: "Discharge diet (narrative)" }] },
        text: { status: "additional", div: "Rekomendasi diet rendah lemak" },
      },
    ],
  },
  null,
  2,
);

/** Contoh body PATCH — JSON Patch (RFC 6902), BUKAN resource Composition. */
const EXAMPLE_PATCH = JSON.stringify([{ op: "replace", path: "/status", value: "amended" }], null, 2);
const PATCH_OPS = ["add", "remove", "replace", "move", "copy", "test"];

/** Galat JSON Patch yang mudah dipahami, atau null bila valid. */
function patchError(parsed: unknown): string | null {
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return "JSON Patch harus berupa array operasi, mis. [{ \"op\": \"replace\", \"path\": \"/status\", \"value\": \"amended\" }].";
  }
  for (const [i, op] of parsed.entries()) {
    const n = i + 1;
    if (!op || typeof op !== "object" || Array.isArray(op)) return `Operasi ke-${n} harus berupa objek.`;
    const o = op as Record<string, unknown>;
    if (typeof o.op !== "string" || !PATCH_OPS.includes(o.op)) {
      return `Operasi ke-${n}: "op" harus salah satu dari ${PATCH_OPS.join(", ")}.`;
    }
    if (typeof o.path !== "string" || !o.path.startsWith("/")) return `Operasi ke-${n}: "path" harus diawali “/”, mis. /status.`;
    if (["add", "replace", "test"].includes(o.op) && !("value" in o)) return `Operasi ke-${n}: "${o.op}" butuh "value".`;
  }
  return null;
}

/** Jumlah pesan galat (termasuk di dalam daftar bagian). */
function countErrors(node: unknown): number {
  if (!node || typeof node !== "object") return 0;
  const o = node as Record<string, unknown>;
  if (typeof o.message === "string" && typeof o.type === "string") return 1;
  return Object.entries(o).reduce((n, [k, v]) => (k === "ref" ? n : n + countErrors(v)), 0);
}

// ─────────────────────────────────────────────
// GET
// ─────────────────────────────────────────────

const GET_STATUS_OPTIONS: readonly ChoiceOption<CompositionGetValues["status"]>[] = [
  { value: "all", label: "Semua" },
  ...STATUS_OPTIONS,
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
  } = useForm<CompositionGetValues>({
    resolver: yupResolver(compositionGetSchema) as unknown as Resolver<CompositionGetValues>,
    defaultValues: { compositionId: "", status: "all", patientId: "" },
  });

  const onValid = (data: CompositionGetValues) => {
    if (!data.compositionId && data.status === "all" && !data.patientId) {
      setError("compositionId", { message: "Isi ID Composition, atau cari dengan status / pasien" });
      setFocus("compositionId");
      return;
    }
    // ID diisi → ambil satu dokumen; saringan lain tidak berlaku.
    if (data.compositionId) {
      onSubmit({ resourceId: data.compositionId });
      return;
    }
    onSubmit({
      queryParams: {
        status: data.status === "all" ? undefined : data.status,
        subject: data.patientId ? `Patient/${data.patientId}` : undefined,
      },
    });
  };

  return (
    <search aria-label="Cari Composition" className="block">
      <form onSubmit={handleSubmit(onValid)} noValidate className="@container/form space-y-5">
        <FormSection
          title="Parameter pencarian"
          description="Isi ID untuk mengambil satu dokumen, atau cari dokumen berdasarkan status dan pasien."
        >
          <FormField
            label="ID Composition"
            hint="Opsional — bila diisi, status & pasien diabaikan"
            error={errors.compositionId?.message}
          >
            {(a) => (
              <Input
                {...a}
                {...ID_INPUT}
                {...register("compositionId")}
                placeholder="UUID Composition"
                className="font-mono text-xs md:text-xs"
              />
            )}
          </FormField>
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <FormField label="Status" error={errors.status?.message}>
                {(a) => (
                  <ChoiceField
                    {...a}
                    ref={field.ref}
                    variant="pills"
                    options={GET_STATUS_OPTIONS}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                )}
              </FormField>
            )}
          />
          <FormField label="Pasien" hint="subject" error={errors.patientId?.message}>
            {(a) => <RefInput {...a} prefix="Patient/" {...register("patientId")} placeholder="ID IHS pasien" />}
          </FormField>
        </FormSection>
        <SubmitBar method="GET" endpoint={ENDPOINT} loading={loading} />
      </form>
    </search>
  );
}

// ─────────────────────────────────────────────
// Tampilan section hasil de-stale
// ─────────────────────────────────────────────

const VIEW_OPTIONS: { value: SectionView; label: string; icon: typeof LayersIcon }[] = [
  { value: "lengkap", label: "Lengkap", icon: LayersIcon },
  { value: "ringkas", label: "Ringkas", icon: ListChecksIcon },
  { value: "asli", label: "Asli", icon: RotateCcwIcon },
];

const VIEW_HINT: Record<SectionView, string> = {
  lengkap: "Semua bagian; bagian kosong diisi “Tidak ada data pada bagian ini.” — sama dengan yang dikirim Kirim antrian & Auto kirim.",
  ringkas: "Hanya bagian yang berisi; bagian placeholder dibuang.",
  asli: "Section apa adanya dari SIMGOS sebelum dirakit ulang — bisa berisi bagian kosong (ditolak, aturan cmp-1).",
};

const VIEW_LABEL: Record<SectionView, string> = { lengkap: "Lengkap", ringkas: "Ringkas", asli: "Asli" };

function SectionViewBar({
  destale,
  value,
  edited,
  onChange,
}: {
  destale: DestaleInfo;
  value: SectionView;
  edited: boolean;
  onChange: (v: SectionView) => void;
}) {
  return (
    <div className="space-y-2 rounded-lg bg-info-muted/60 p-2.5">
      <DestaleSummary
        info={destale}
        className="bg-transparent p-0"
        action={
          <ToggleGroup
            type="single"
            variant="segmented"
            size="sm"
            value={value}
            onValueChange={(v) => v && onChange(v as SectionView)}
            aria-label="Tampilan section"
          >
            {VIEW_OPTIONS.map(({ value: v, label, icon: Icon }) => (
              <ToggleGroupItem key={v} value={v} className="gap-1.5 px-2.5">
                <Icon aria-hidden data-icon="inline-start" />
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        }
      />
      <p className="border-t border-info/15 pt-2 text-xs text-pretty text-muted-foreground">
        <span className="font-medium text-foreground">{VIEW_LABEL[value]}:</span> {VIEW_HINT[value]}
      </p>
      {edited && (
        <p className="flex items-center gap-1.5 text-xs text-warning">
          <PencilLineIcon aria-hidden className="size-3.5 shrink-0" />
          JSON sudah disunting — berganti tampilan akan menimpa suntingan.
        </p>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// POST / PUT / PATCH
// ─────────────────────────────────────────────

function MutationForm({
  method,
  onSubmit,
  loading,
  autofillRaw,
}: {
  method: HttpMethod;
  onSubmit: (params: { payload: CompositionPayload | unknown[]; resourceId?: string }) => void;
  loading: boolean;
  autofillRaw?: AutofillRaw;
}) {
  const isPatch = method === "PATCH";
  const needsId = method === "PUT" || isPatch;

  const [mode, setMode] = useState<PayloadMode>("form");
  const [rawJson, setRawJson] = useState(EXAMPLE_COMPOSITION);
  const [patchJson, setPatchJson] = useState(EXAMPLE_PATCH);
  const [rawId, setRawId] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawIdError, setRawIdError] = useState<string | null>(null);
  const rawRef = useRef<HTMLTextAreaElement>(null);
  const rawIdRef = useRef<HTMLInputElement>(null);

  // De-stale: tiga tampilan section + ringkasan perubahan dari server.
  const [views, setViews] = useState<{ json: Record<SectionView, string>; destale: DestaleInfo } | null>(null);
  const [view, setView] = useState<SectionView>("lengkap");
  const [pendingView, setPendingView] = useState<SectionView | null>(null);
  const returnFocus = useReturnFocus();

  // Struktur dokumen hanya dibaca di mode JSON (bukan PATCH).
  const outlineState = useCompositionOutline(mode === "raw" && !isPatch ? rawJson : "");

  // Autofill dari panel SIMGOS → pindah ke JSON mentah & isi payload.
  useEffect(() => {
    if (!autofillRaw?.json) return;
    const parsed = safeJsonParse(autofillRaw.json);
    const built = autofillRaw.destale ? buildSectionViews(parsed, autofillRaw.destale.original) : null;
    setMode("raw");
    setViews(built && autofillRaw.destale ? { json: built, destale: autofillRaw.destale } : null);
    setView("lengkap");
    setRawJson(built ? built.lengkap : autofillRaw.json);
    setRawError(null);
    setRawIdError(null);
    const id = parsed && typeof parsed === "object" ? (parsed as { id?: unknown }).id : null;
    setRawId(typeof id === "string" ? id : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat nonce berganti
  }, [autofillRaw?.nonce]);

  const edited = views ? rawJson !== views.json[view] : false;

  const applyView = (v: SectionView) => {
    if (!views) return;
    setView(v);
    setRawJson(views.json[v]);
    setRawError(null);
  };

  const requestView = (v: SectionView) => {
    if (!views || v === view) return;
    if (edited) {
      returnFocus.capture();
      setPendingView(v);
    } else {
      applyView(v);
    }
  };

  const {
    register,
    control,
    handleSubmit,
    getValues,
    setError,
    setFocus,
    formState: { errors, submitCount },
  } = useForm<CompositionFormValues>({
    resolver: yupResolver(compositionFormSchema) as unknown as Resolver<CompositionFormValues>,
    defaultValues: {
      compositionId: "",
      title: "Resume Medis",
      status: "final",
      date: nowWallClock(),
      typeCode: DEFAULT_TYPE.code,
      typeDisplay: DEFAULT_TYPE.display,
      identifierValue: "",
      subjectPatientId: "",
      subjectDisplay: "",
      encounterId: "",
      encounterDisplay: "",
      authorId: "",
      authorDisplay: "",
      sections: [{ ...EMPTY_SECTION }],
    },
  });

  const buildPayload = (data: CompositionFormValues): CompositionPayload => {
    const t = (v: string | undefined) => (v ?? "").trim();
    const id = t(data.compositionId);
    const identifierValue = t(data.identifierValue);
    const encounterDisplay = t(data.encounterDisplay);
    return {
      resourceType: "Composition",
      // PUT: id di body wajib sama dengan id di URL.
      ...(method === "PUT" && id ? { id } : {}),
      ...(identifierValue ? { identifier: { system: identifierSystem(ORG_ID), value: identifierValue } } : {}),
      status: data.status,
      type: { coding: [{ system: LOINC_SYSTEM, code: t(data.typeCode).toUpperCase(), display: t(data.typeDisplay) }] },
      category: [{ coding: [{ system: LOINC_SYSTEM, ...CATEGORY }] }],
      subject: { reference: `Patient/${t(data.subjectPatientId)}`, display: t(data.subjectDisplay) },
      encounter: {
        reference: `Encounter/${t(data.encounterId)}`,
        ...(encounterDisplay ? { display: encounterDisplay } : {}),
      },
      date: wallClockToIso(data.date) ?? undefined,
      author: [{ reference: `Practitioner/${t(data.authorId)}`, display: t(data.authorDisplay) }],
      title: t(data.title),
      custodian: { reference: `Organization/${ORG_ID || "ORG_ID_NOT_SET"}` },
      section: (data.sections ?? []).map((s) => {
        const code = t(s.code).toUpperCase();
        return {
          title: t(s.title),
          ...(code ? { code: { coding: [{ system: LOINC_SYSTEM, code, display: t(s.display) }] } } : {}),
          // Teks biasa, seperti contoh resmi Satu Sehat & isi SIMGOS.
          text: { status: "additional", div: t(s.narrative) },
        };
      }),
    };
  };

  const onValidForm = (data: CompositionFormValues) => {
    if (method === "PUT" && !data.compositionId) {
      setError("compositionId", { message: "ID Composition wajib untuk PUT" });
      setFocus("compositionId");
      return;
    }
    onSubmit({ payload: buildPayload(data), resourceId: method === "PUT" ? data.compositionId : undefined });
  };

  const handleRawSubmit = () => {
    const text = isPatch ? patchJson : rawJson;
    const parsed = safeJsonParse(text);
    let error: string | null = null;
    if (parsed === null || typeof parsed !== "object") {
      error = "JSON tidak valid. Periksa tanda kutip, koma, dan kurung.";
    } else if (isPatch) {
      error = patchError(parsed);
    } else if (Array.isArray(parsed) || (parsed as { resourceType?: unknown }).resourceType !== "Composition") {
      error = "Payload harus berupa objek dengan \"resourceType\": \"Composition\". Untuk JSON Patch, pilih metode PATCH.";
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
      setRawIdError(`ID Composition wajib untuk ${method}`);
      rawIdRef.current?.focus();
      return;
    }
    setRawIdError(null);
    onSubmit({
      payload: parsed as CompositionPayload | unknown[],
      resourceId: needsId ? id : undefined,
    });
  };

  const syncRaw = () => {
    setRawJson(safeJsonStringify(buildPayload(getValues())));
    // JSON kini dari form, bukan lagi dari SIMGOS → tampilan section tidak berlaku.
    setViews(null);
    setRawError(null);
  };

  const errorCount = countErrors(errors as FieldErrors);
  const emptySections = outlineState.outline?.stats.empty ?? 0;
  const endpoint = needsId ? `${ENDPOINT}/{id}` : ENDPOINT;

  const idField = (
    <FormField
      label="ID Composition"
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
          placeholder="UUID Composition"
          className="font-mono text-xs md:text-xs"
        />
      )}
    </FormField>
  );

  // PATCH: hanya JSON Patch — form & tampilan section tidak berlaku.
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
          placeholder='[{ "op": "replace", "path": "/status", "value": "amended" }]'
          hint="Operasi: add, remove, replace, move, copy, test. Path diawali “/”, mis. /title atau /section/0/text/div."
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
              <FormField label="ID Composition" required hint={UUID_HINT} error={errors.compositionId?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("compositionId")}
                    placeholder="UUID Composition"
                    className="font-mono text-xs md:text-xs"
                  />
                )}
              </FormField>
            </FormSection>
          )}

          <FormSection
            title="Dokumen"
            description={
              <>
                Kategori tetap <span className="font-medium text-foreground">Report</span>{" "}
                <span className="font-mono text-[11px]">({CATEGORY.code})</span> sesuai contoh Satu Sehat. Jam dalam WITA.
              </>
            }
          >
            <FormField label="Judul dokumen" required error={errors.title?.message}>
              {(a) => <Input {...a} {...register("title")} autoComplete="off" placeholder="mis. Resume Medis Rawat Jalan" />}
            </FormField>
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <FormField
                  label="Status"
                  required
                  hint={STATUS_HINT[field.value as CompositionStatus]}
                  error={errors.status?.message}
                >
                  {(a) => (
                    <ChoiceField
                      {...a}
                      ref={field.ref}
                      variant="pills"
                      options={STATUS_OPTIONS}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormField>
              )}
            />
            <div className="grid gap-3 @md/form:grid-cols-2">
              <Controller
                control={control}
                name="date"
                render={({ field }) => (
                  <FormField label="Tanggal dokumen" required error={errors.date?.message}>
                    {(a) => (
                      <DateTimeField {...a} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                    )}
                  </FormField>
                )}
              />
              <FormField
                label="No. dokumen"
                hint={
                  <>
                    Opsional — identifier{" "}
                    <span className="font-mono text-[11px] break-all">…/composition/{ORG_ID || "ORG_ID"}</span>
                  </>
                }
                error={errors.identifierValue?.message}
              >
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("identifierValue")}
                    placeholder="P20240001"
                    className="font-mono text-xs md:text-xs"
                  />
                )}
              </FormField>
            </div>
            <div className="grid gap-3 @md/form:grid-cols-[9rem_1fr]">
              <FormField label="Jenis (LOINC)" required error={errors.typeCode?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...ID_INPUT}
                    {...register("typeCode", {
                      setValueAs: (v: unknown) => (typeof v === "string" ? v.trim().toUpperCase() : v),
                    })}
                    placeholder={DEFAULT_TYPE.code}
                    className="font-mono text-xs md:text-xs"
                  />
                )}
              </FormField>
              <FormField label="Nama jenis" required error={errors.typeDisplay?.message}>
                {(a) => <Input {...a} {...register("typeDisplay")} autoComplete="off" placeholder={DEFAULT_TYPE.display} />}
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Referensi">
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Pasien" required error={errors.subjectPatientId?.message}>
                {(a) => <RefInput {...a} prefix="Patient/" {...register("subjectPatientId")} placeholder="ID IHS pasien" />}
              </FormField>
              <FormField label="Nama pasien" required error={errors.subjectDisplay?.message}>
                {(a) => <Input {...a} {...register("subjectDisplay")} autoComplete="off" placeholder="Nama lengkap" />}
              </FormField>
            </div>
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField
                label="Kunjungan"
                required
                hint="Kunjungan yang sudah terkirim ke Satu Sehat"
                error={errors.encounterId?.message}
              >
                {(a) => <RefInput {...a} prefix="Encounter/" {...register("encounterId")} placeholder="UUID Encounter" />}
              </FormField>
              <FormField label="Keterangan kunjungan" hint="Opsional" error={errors.encounterDisplay?.message}>
                {(a) => (
                  <Input {...a} {...register("encounterDisplay")} autoComplete="off" placeholder="mis. Kunjungan 7 Des 2026" />
                )}
              </FormField>
            </div>
            <div className="grid gap-3 @md/form:grid-cols-2">
              <FormField label="Penulis" required hint="Dokter penanggung jawab" error={errors.authorId?.message}>
                {(a) => <RefInput {...a} prefix="Practitioner/" {...register("authorId")} placeholder="ID IHS nakes" />}
              </FormField>
              <FormField label="Nama penulis" required error={errors.authorDisplay?.message}>
                {(a) => <Input {...a} {...register("authorDisplay")} autoComplete="off" placeholder="Nama dokter" />}
              </FormField>
            </div>
            {ORG_ID ? (
              <p className="text-xs text-muted-foreground">
                Penyimpan (custodian): <span className="font-mono text-[11px] text-foreground">Organization/{ORG_ID}</span>
              </p>
            ) : (
              <p className="flex items-start gap-1.5 text-xs text-warning">
                <TriangleAlertIcon aria-hidden className="mt-px size-3.5 shrink-0" />
                ID Organization belum diatur (NEXT_PUBLIC_SATU_SEHAT_ORG_ID) — custodian & identifier dokumen akan
                ditolak Satu Sehat.
              </p>
            )}
          </FormSection>

          <FormSection
            title="Bagian dokumen"
            description="Susun isi dokumen per bagian. Untuk resume dari SIMGOS (bagian bertingkat berisi entri), gunakan “Gunakan di form” di tab Sinkronisasi."
          >
            <SectionsField control={control} register={register} setFocus={setFocus} errors={errors} />
          </FormSection>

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
          {views && <SectionViewBar destale={views.destale} value={view} edited={edited} onChange={requestView} />}
          <DocumentOutline state={outlineState} />
          <RawJsonEditor
            ref={rawRef}
            value={rawJson}
            onChange={(v) => {
              setRawJson(v);
              setRawError(null);
            }}
            error={rawError}
            placeholder='{ "resourceType": "Composition", … }'
            onSyncFromForm={syncRaw}
          />
          <SubmitBar method={method} endpoint={endpoint} loading={loading}>
            {emptySections > 0 && (
              <span className="inline-flex items-center gap-1.5 text-destructive">
                <CircleAlertIcon aria-hidden className="size-3.5 shrink-0" />
                {emptySections} bagian kosong — kemungkinan ditolak (cmp-1)
              </span>
            )}
          </SubmitBar>
        </form>
      )}

      <AlertDialog open={pendingView !== null} onOpenChange={(o) => !o && setPendingView(null)}>
        <AlertDialogContent className="data-[size=default]:sm:max-w-md" onCloseAutoFocus={returnFocus.onCloseAutoFocus}>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-warning-muted text-warning">
              <PencilLineIcon aria-hidden />
            </AlertDialogMedia>
            <AlertDialogTitle>Ganti tampilan section?</AlertDialogTitle>
            <AlertDialogDescription>
              JSON sudah Anda sunting. Beralih ke tampilan {pendingView ? VIEW_LABEL[pendingView] : ""} akan menimpa
              suntingan tersebut.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="sm">Batal</AlertDialogCancel>
            <AlertDialogAction
              size="sm"
              onClick={() => {
                if (pendingView) applyView(pendingView);
                setPendingView(null);
              }}
            >
              Ganti tampilan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ─────────────────────────────────────────────
// Komponen utama
// ─────────────────────────────────────────────

export default function CompositionForm({ method, onSubmit, loading, autofillRaw }: ResourceFormProps<CompositionPayload>) {
  if (method === "GET") {
    return <GetForm loading={loading} onSubmit={(params) => onSubmit(params)} />;
  }
  return (
    <MutationForm
      method={method}
      loading={loading}
      // JSON Patch (array) dikirim apa adanya sebagai body PATCH.
      onSubmit={(params) => onSubmit(params as { payload: CompositionPayload; resourceId?: string })}
      autofillRaw={autofillRaw}
    />
  );
}
