"use client";

import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import { DatabaseZapIcon, FingerprintIcon, HashIcon, UserRoundSearchIcon } from "lucide-react";
import { plainDateOf, plainToIso } from "@/app/lib/schemas/patient.schema";
import {
  practitionerGetSchema,
  type PractitionerGetValues,
  type PractitionerSearchMode,
} from "@/app/lib/schemas/practitioner.schema";
import { BirthDateField } from "@/app/components/modules/form/BirthDateField";
import { ChoiceField, type ChoiceOption } from "@/app/components/modules/form/ChoiceField";
import { FormField } from "@/app/components/modules/form/FormField";
import { FormSection } from "@/app/components/modules/form/FormSection";
import { ID_INPUT } from "@/app/components/modules/form/form-utils";
import { SubmitBar } from "@/app/components/modules/form/SubmitBar";
import type { ResourceFormProps } from "@/app/components/modules/form/types";
import { GENDER_OPTIONS } from "@/app/components/modules/patient/patient-options";
import { Input } from "@/components/ui/input";

const ENDPOINT = "/Practitioner";
const MONO = "font-mono text-xs md:text-xs";
const NIK_SYSTEM = "https://fhir.kemkes.go.id/id/nik";
const NUMERIC = { ...ID_INPUT, type: "text", inputMode: "numeric" } as const;

const SEARCH_MODES: readonly (ChoiceOption<PractitionerSearchMode> & { hint: string })[] = [
  {
    value: "nik",
    label: "NIK",
    icon: FingerprintIcon,
    hint: "identifier nik — bila ditemukan, ID & data nakes yang masih kosong ditulis balik ke SIMGOS.",
  },
  { value: "id", label: "ID nakes", icon: HashIcon, hint: "Ambil satu nakes berdasarkan ID IHS (mis. 10009880728)." },
  {
    value: "nama",
    label: "Nama & lahir",
    icon: UserRoundSearchIcon,
    hint: "Nama, jenis kelamin, dan tanggal lahir — ketiganya wajib. Untuk nakes yang NIK-nya tidak ditemukan.",
  },
];
const GENDER_CHOICES: ChoiceOption<"male" | "female">[] = GENDER_OPTIONS.map((o) => ({
  value: o.value,
  label: o.label,
  icon: o.icon,
}));

const onlyDigits = (v: string) => v.replace(/\D/g, "");
const FOCUS_ORDER = ["mode", "practitionerId", "nik", "name", "gender", "birthDay", "birthMonth", "birthYear"] as const;

/**
 * Form Practitioner — hanya GET. Practitioner adalah data master nasional
 * (SISDMK): faskes tidak membuat atau mengubahnya, hanya mencari.
 */
export default function PractitionerForm({ onSubmit, loading }: ResourceFormProps<never>) {
  const {
    register,
    control,
    handleSubmit,
    setFocus,
    clearErrors,
    formState: { errors },
  } = useForm<PractitionerGetValues>({
    resolver: yupResolver(practitionerGetSchema) as unknown as Resolver<PractitionerGetValues>,
    defaultValues: { mode: "nik", practitionerId: "", nik: "", name: "", gender: "", birthDay: "", birthMonth: "", birthYear: "" },
    shouldFocusError: false,
  });
  const watched = useWatch({ control });
  const mode = (watched.mode ?? "nik") as PractitionerSearchMode;
  const nikDigits = onlyDigits(watched.nik ?? "").length;

  const onValid = (d: PractitionerGetValues) => {
    if (d.mode === "id") return onSubmit({ resourceId: d.practitionerId.trim() });
    if (d.mode === "nik") return onSubmit({ queryParams: { identifier: `${NIK_SYSTEM}|${d.nik.trim()}` } });
    const birth = plainDateOf(d.birthDay, d.birthMonth, d.birthYear);
    onSubmit({
      queryParams: { name: d.name.trim(), gender: d.gender || undefined, birthdate: birth ? plainToIso(birth) : undefined },
    });
  };

  const onInvalid = (errs: FieldErrors<PractitionerGetValues>) => {
    for (const name of FOCUS_ORDER) {
      if (errs[name]) return setFocus(name);
    }
  };

  return (
    <search aria-label="Cari Practitioner" className="block">
      <form onSubmit={handleSubmit(onValid, onInvalid)} noValidate className="@container/form space-y-5">
        <FormSection title="Parameter pencarian" description="Pilih cara mencari — isian menyesuaikan.">
          <Controller
            control={control}
            name="mode"
            render={({ field }) => (
              <FormField label="Cari dengan" hint={SEARCH_MODES.find((o) => o.value === field.value)?.hint}>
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
          {mode === "id" && (
            <FormField label="ID nakes" required hint="ID IHS Practitioner" error={errors.practitionerId?.message}>
              {(a) => <Input {...a} {...ID_INPUT} {...register("practitionerId")} placeholder="100…" className={MONO} />}
            </FormField>
          )}
          {mode === "nik" && (
            <FormField label="NIK" required hint={`KTP nakes · ${nikDigits}/16 digit`} error={errors.nik?.message}>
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
            <>
              <div className="grid gap-3 @md/form:grid-cols-[minmax(0,1fr)_auto]">
                <FormField label="Nama" required hint="Tanpa gelar" error={errors.name?.message}>
                  {(a) => <Input {...a} {...register("name")} autoComplete="off" placeholder="Nama nakes" />}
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
              <BirthDateField
                legend="Tanggal lahir"
                required
                register={{ day: register("birthDay"), month: register("birthMonth"), year: register("birthYear") }}
                values={{ day: watched.birthDay, month: watched.birthMonth, year: watched.birthYear }}
                errors={{ day: errors.birthDay?.message, month: errors.birthMonth?.message, year: errors.birthYear?.message }}
              />
            </>
          )}
        </FormSection>
        {mode === "nik" && (
          <p className="flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs text-pretty text-muted-foreground dark:bg-input/20">
            <DatabaseZapIcon aria-hidden className="mt-px size-3.5 shrink-0 text-primary" />
            Bila NIK ini ada di tabel practitioner SIMGOS dan belum ber-ID, hasil pencarian melengkapi kolom yang masih
            kosong (ID, nama, kualifikasi, dst.) — tidak pernah menimpa data yang sudah ada.
          </p>
        )}
        <SubmitBar method="GET" endpoint={ENDPOINT} loading={loading} />
      </form>
    </search>
  );
}
