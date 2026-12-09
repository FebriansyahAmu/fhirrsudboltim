"use client";

import { useId, useState, type ReactNode } from "react";
import { CircleSlashIcon, PencilLineIcon } from "lucide-react";
import {
  Controller,
  useWatch,
  type Control,
  type FieldPath,
  type FieldValues,
  type UseFormRegisterReturn,
  type UseFormReturn,
} from "react-hook-form";
import { ROUTE_NONE, parseDecimal, parsePositiveInt, type PeriodUnit } from "@/app/lib/schemas/medication-request.schema";
import { ChoiceField, type ChoiceOption } from "@/app/components/modules/form/ChoiceField";
import { FormField } from "@/app/components/modules/form/FormField";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  DOSAGE_TEMPLATES,
  DOSE_RATE_SYSTEM,
  PERIOD_OPTIONS,
  QTY_UNITS,
  ROUTE_OPTIONS,
  ROUTE_SYSTEM,
  routeOf,
  timingText,
  unitOf,
  type DosageTemplate,
} from "./medication-request-options";

/**
 * Bagian "Aturan pakai" bersama — dipakai form MedicationRequest (resep) dan
 * MedicationDispense (penyerahan): templat, rute ATC, teks, jadwal, dosis.
 */

/** Isian di dalam panel bertint → latar kartu agar tetap terbaca. */
export const ON_TINT = "bg-card dark:bg-input/30";
export const TINT_PANEL = "rounded-lg bg-muted/40 p-3 dark:bg-input/15";

/** Nilai form yang dikelola DosageFields (form induk wajib memilikinya). */
export interface DosageFieldValues {
  route: string;
  dosageText: string;
  patientInstruction: string;
  timingSet: boolean;
  frequency: string;
  period: string;
  periodUnit: PeriodUnit;
  doseSet: boolean;
  doseValue: string;
  doseUnit: string;
}

/** Nilai aturan pakai dari templat (tanpa jumlah serah — itu urusan form induk). */
export function templateDosageValues(t: DosageTemplate): DosageFieldValues {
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
  };
}

/** Quantity bersistem (drug-form / UCUM) — sistem tak pernah kosong untuk satuan dari daftar. */
export function quantityPayload(value: number | null, code: string | undefined) {
  const u = unitOf(code);
  return { ...(value !== null ? { value } : {}), unit: u?.code ?? code ?? "", system: u?.system ?? "", code: u?.code ?? code ?? "" };
}

/** dosageInstruction[0] dari isian. Toleran terhadap isian belum lengkap (ringkasan langsung). */
export function buildDosageInstruction(data: Partial<DosageFieldValues>) {
  const text = (data.dosageText ?? "").trim();
  const instruction = (data.patientInstruction ?? "").trim();
  const frequency = parsePositiveInt(data.frequency);
  const period = parsePositiveInt(data.period);
  const dose = parseDecimal(data.doseValue);
  const route = routeOf(data.route);
  return {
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
  };
}

/**
 * Saran jumlah = frekuensi/periode (per hari) × dosis × lama hari. Hanya bila
 * jadwal & dosis aktif, lengkap, dan satuan dosis = satuan jumlah.
 */
export function suggestTotal(v: Partial<DosageFieldValues>, days: string | undefined, unit: string | undefined): number | null {
  if (!v.timingSet || !v.doseSet) return null;
  const f = parsePositiveInt(v.frequency);
  const p = parsePositiveInt(v.period);
  const dose = parseDecimal(v.doseValue);
  const d = parsePositiveInt(days);
  if (!f || !p || !dose || !d || v.doseUnit !== unit) return null;
  const perDay = v.periodUnit === "h" ? (24 / p) * f : v.periodUnit === "wk" ? f / (7 * p) : f / p;
  const total = Math.ceil(perDay * dose * d * 1000) / 1000;
  return Number.isFinite(total) && total > 0 ? total : null;
}

/** Switch kecil + label yang membuka panel isian opsional. */
export function FieldSwitch<T extends FieldValues>({
  control,
  name,
  label,
  onToggle,
}: {
  control: Control<T>;
  name: FieldPath<T>;
  label: ReactNode;
  onToggle?: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <div className="flex items-center gap-2">
          <Switch
            id={id}
            ref={field.ref}
            size="sm"
            checked={!!field.value}
            onBlur={field.onBlur}
            onCheckedChange={(on) => {
              field.onChange(on);
              onToggle?.(on);
            }}
          />
          <Label htmlFor={id} className="text-xs font-normal">
            {label}
          </Label>
        </div>
      )}
    />
  );
}

const UNIT_CHOICES: readonly ChoiceOption[] = QTY_UNITS.map((u) => ({ value: u.code, label: u.label }));

/** Nilai (dengan satuan terpilih sebagai addon) + pilihan satuan bersistem. */
export function QuantityPart<T extends FieldValues>({
  label,
  hint,
  valueProps,
  valueError,
  unitName,
  unitLabel,
  control,
  placeholder,
  action,
  unitHint = "Tablet/Kapsul: bentuk sediaan · mL/mg/g: UCUM",
}: {
  label: string;
  hint: string;
  valueProps: UseFormRegisterReturn;
  valueError?: string;
  unitName: FieldPath<T>;
  unitLabel?: string;
  control: Control<T>;
  placeholder: string;
  /** Aksi di bawah isian, mis. "Pakai hitungan". */
  action?: ReactNode;
  unitHint?: string;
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
          <FormField label="Satuan" required hint={unitHint}>
            {(a) => (
              <ChoiceField
                {...a}
                ref={field.ref}
                variant="pills"
                options={UNIT_CHOICES}
                value={String(field.value ?? "")}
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

const PERIOD_CHOICES: readonly ChoiceOption<PeriodUnit>[] = PERIOD_OPTIONS.map((p) => ({ value: p.value, label: p.label }));

/**
 * Isian aturan pakai (dipasang di dalam FormSection induk). Panel jadwal/dosis
 * tetap dipasang saat disembunyikan → urutan fokus galat = urutan tampilan.
 */
export function DosageFields({
  form,
  templateHint,
  routeHint = "route — kode ATC seperti data SIMGOS",
  onTemplate,
}: {
  /** Form induk (dicast ke nilai aturan pakai — nama isian sama persis). */
  form: UseFormReturn<DosageFieldValues>;
  templateHint: string;
  routeHint?: string;
  /** Isian tambahan milik induk saat templat dipilih (mis. jumlah serah). */
  onTemplate?: (t: DosageTemplate) => void;
}) {
  const {
    control,
    register,
    setValue,
    setFocus,
    trigger,
    formState: { errors, submitCount },
  } = form;
  const [customMode, setCustomMode] = useState(false);
  const watched = useWatch({ control }) as Partial<DosageFieldValues>;

  const revalidate = (...names: FieldPath<DosageFieldValues>[]) => {
    if (submitCount > 0) void trigger(names);
  };

  const dosageText = (watched.dosageText ?? "").trim();
  const activeTemplate = DOSAGE_TEMPLATES.find((tp) => tp.text === dosageText);
  const templateValue = activeTemplate?.key ?? (customMode || dosageText ? CUSTOM_TEMPLATE : "");
  const timingPreview = (() => {
    const f = parsePositiveInt(watched.frequency);
    const p = parsePositiveInt(watched.period);
    return f && p ? timingText(f, p, watched.periodUnit) : null;
  })();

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
    for (const [k, v] of Object.entries(templateDosageValues(tp))) {
      setValue(k as keyof DosageFieldValues, v as never, opts);
    }
    onTemplate?.(tp);
    revalidate("frequency", "period", "doseValue");
  };

  return (
    <>
      <FormField label="Templat" hint={templateHint}>
        {(a) => <ChoiceField {...a} variant="pills" options={TEMPLATE_CHOICES} value={templateValue} onChange={applyTemplate} />}
      </FormField>
      <Controller
        control={control}
        name="route"
        render={({ field }) => (
          <FormField label="Rute" hint={routeHint}>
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
        <FieldSwitch
          control={control}
          name="timingSet"
          label={
            <>
              Jadwal <span className="text-muted-foreground">(timing)</span>
            </>
          }
          onToggle={() => revalidate("frequency", "period")}
        />
        <FieldSwitch
          control={control}
          name="doseSet"
          label={
            <>
              Dosis per pemberian <span className="text-muted-foreground">(doseQuantity)</span>
            </>
          }
          onToggle={() => revalidate("doseValue")}
        />
      </div>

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
    </>
  );
}
