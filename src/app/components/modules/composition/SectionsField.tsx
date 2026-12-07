"use client";

import { useId } from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import {
  useFieldArray,
  useWatch,
  type Control,
  type FieldErrors,
  type UseFormRegister,
  type UseFormSetFocus,
} from "react-hook-form";
import { FormField } from "@/app/components/modules/form/FormField";
import { NARRATIVE_MAX, type CompositionFormValues } from "@/app/lib/schemas/composition.schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export const EMPTY_SECTION = { title: "", code: "", display: "", narrative: "" } as const;

const fmt = (n: number) => n.toLocaleString("id-ID");

const ID_INPUT = { autoComplete: "off", autoCorrect: "off", autoCapitalize: "off", spellCheck: false } as const;

interface SectionsFieldProps {
  control: Control<CompositionFormValues>;
  register: UseFormRegister<CompositionFormValues>;
  setFocus: UseFormSetFocus<CompositionFormValues>;
  errors: FieldErrors<CompositionFormValues>;
}

/** Panjang narasi saat ini — dipisah agar hanya penghitung yang dirender ulang saat mengetik. */
function NarrativeHint({ control, index }: { control: Control<CompositionFormValues>; index: number }) {
  const value = useWatch({ control, name: `sections.${index}.narrative` }) ?? "";
  const over = value.length > NARRATIVE_MAX;
  return (
    <span className="flex flex-wrap justify-between gap-x-3">
      <span>Teks biasa — dikirim sebagai narasi bagian ini.</span>
      <span className={cn("tabular-nums", over && "text-destructive")}>
        {fmt(value.length)} / {fmt(NARRATIVE_MAX)}
      </span>
    </span>
  );
}

/**
 * Daftar bagian dokumen (section): judul, kode LOINC opsional, dan narasi.
 * Minimal satu bagian; menambah memfokuskan judul bagian baru, menghapus
 * memindahkan fokus ke bagian sebelumnya agar fokus tidak jatuh ke <body>.
 */
export function SectionsField({ control, register, setFocus, errors }: SectionsFieldProps) {
  const { fields, append, remove } = useFieldArray({ control, name: "sections" });
  const baseId = useId();
  const only = fields.length <= 1;
  const listError = errors.sections?.root?.message ?? errors.sections?.message;

  const removeAt = (index: number) => {
    if (only) return;
    remove(index);
    // Tunggu daftar dirender ulang (indeks bergeser) sebelum memindah fokus.
    window.setTimeout(() => setFocus(`sections.${Math.max(0, index - 1)}.title`), 0);
  };

  return (
    <div className="space-y-3">
      <ol className="space-y-3">
        {fields.map((field, index) => {
          const err = errors.sections?.[index];
          // Berbasis indeks (field.id acak → beda antara server & klien saat hidrasi).
          const headingId = `${baseId}-bagian-${index}`;
          return (
            <li
              key={field.id}
              role="group"
              aria-labelledby={headingId}
              className="space-y-3 rounded-lg bg-muted/40 p-3 dark:bg-input/15"
            >
              <div className="flex items-center justify-between gap-2">
                <span id={headingId} className="inline-flex items-center gap-2 text-xs font-medium">
                  <span
                    aria-hidden
                    className="inline-flex size-5 items-center justify-center rounded-md bg-primary/10 font-mono text-[11px] text-primary tabular-nums"
                  >
                    {index + 1}
                  </span>
                  Bagian {index + 1}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Hapus bagian ${index + 1}`}
                  aria-disabled={only || undefined}
                  title={only ? "Dokumen minimal berisi satu bagian" : `Hapus bagian ${index + 1}`}
                  onClick={() => removeAt(index)}
                  className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground"
                >
                  <Trash2Icon aria-hidden />
                </Button>
              </div>

              <FormField label="Judul bagian" required error={err?.title?.message}>
                {(a) => (
                  <Input
                    {...a}
                    {...register(`sections.${index}.title`)}
                    autoComplete="off"
                    placeholder="mis. Edukasi diet"
                    className="bg-card dark:bg-input/30"
                  />
                )}
              </FormField>

              <div className="grid gap-3 @md/form:grid-cols-[9rem_1fr]">
                <FormField label="Kode LOINC" hint="Opsional" error={err?.code?.message}>
                  {(a) => (
                    <Input
                      {...a}
                      {...ID_INPUT}
                      {...register(`sections.${index}.code`, {
                        setValueAs: (v: unknown) => (typeof v === "string" ? v.trim().toUpperCase() : v),
                      })}
                      placeholder="42344-2"
                      className="bg-card font-mono text-xs md:text-xs dark:bg-input/30"
                    />
                  )}
                </FormField>
                <FormField label="Nama kode" hint="Wajib bila kode diisi" error={err?.display?.message}>
                  {(a) => (
                    <Input
                      {...a}
                      {...register(`sections.${index}.display`)}
                      autoComplete="off"
                      placeholder="Discharge diet (narrative)"
                      className="bg-card dark:bg-input/30"
                    />
                  )}
                </FormField>
              </div>

              <FormField
                label="Isi bagian"
                required
                hint={<NarrativeHint control={control} index={index} />}
                error={err?.narrative?.message}
              >
                {(a) => (
                  <Textarea
                    {...a}
                    {...register(`sections.${index}.narrative`)}
                    rows={3}
                    placeholder="mis. Rekomendasi diet rendah lemak, rendah kalori."
                    // Tumbuh mengikuti isi (field-sizing) dengan batas atas; lebar tetap penuh.
                    className="max-h-72 min-h-20 bg-card dark:bg-input/30"
                  />
                )}
              </FormField>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => append({ ...EMPTY_SECTION }, { shouldFocus: true, focusName: `sections.${fields.length}.title` })}
        >
          <PlusIcon aria-hidden data-icon="inline-start" />
          Tambah bagian
        </Button>
        <span className="text-xs text-muted-foreground">
          {fields.length} bagian · tiap bagian wajib berisi teks (aturan cmp-1)
        </span>
      </div>
      {listError && <p className="text-xs text-destructive">{listError}</p>}
    </div>
  );
}
