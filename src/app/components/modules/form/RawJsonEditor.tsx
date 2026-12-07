"use client";

import { forwardRef, useId } from "react";
import { RefreshCcwIcon, WandIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";

interface RawJsonEditorProps {
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  label?: string;
  hint?: string;
  placeholder?: string;
  /** Isi ulang dari nilai form (mode Form). */
  onSyncFromForm?: () => void;
}

/**
 * Editor JSON mentah: teks monospace tanpa koreksi otomatis, tombol rapikan,
 * sinkron dari form, dan galat yang ditautkan ke textarea.
 */
export const RawJsonEditor = forwardRef<HTMLTextAreaElement, RawJsonEditorProps>(function RawJsonEditor(
  { value, onChange, error, label = "Payload JSON", hint, placeholder = '{ "resourceType": "…", … }', onSyncFromForm },
  ref,
) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  const tidy = () => {
    try {
      onChange(JSON.stringify(JSON.parse(value), null, 2));
    } catch {
      // Biarkan apa adanya; galat parse ditampilkan saat kirim.
    }
  };

  return (
    <Field data-invalid={error ? true : undefined} className="gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FieldLabel htmlFor={id} className="text-xs">
          {label}
        </FieldLabel>
        <div className="flex items-center gap-1">
          <Button type="button" variant="ghost" size="xs" onClick={tidy} disabled={!value.trim()}>
            <WandIcon aria-hidden data-icon="inline-start" />
            Rapikan
          </Button>
          {onSyncFromForm && (
            <Button type="button" variant="ghost" size="xs" onClick={onSyncFromForm}>
              <RefreshCcwIcon aria-hidden data-icon="inline-start" />
              Isi dari form
            </Button>
          )}
        </div>
      </div>
      <Textarea
        ref={ref}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={18}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        autoComplete="off"
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined}
        className="field-sizing-fixed max-h-[60dvh] min-h-64 resize-y bg-muted/30 font-mono text-xs/5 md:text-xs/5"
      />
      {hint && (
        <FieldDescription id={hintId} className="text-xs">
          {hint}
        </FieldDescription>
      )}
      {error && (
        <FieldError id={errorId} className="text-xs">
          {error}
        </FieldError>
      )}
    </Field>
  );
});
