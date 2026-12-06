"use client";

import { useId } from "react";
import { CircleDashedIcon, Trash2Icon } from "lucide-react";
import { MARKS, MARK_META } from "@/app/components/common/MarkBadge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { RowNoteEditor } from "./use-row-note";

const NOTE_MAX = 2000;

const CHOICES = [
  { value: "", label: "Tanpa tanda", icon: CircleDashedIcon, tone: "text-muted-foreground" },
  ...MARKS.map((m) => ({
    value: m as string,
    label: MARK_META[m].label,
    icon: MARK_META[m].icon,
    tone: MARK_META[m].className,
  })),
];

interface NoteDialogProps {
  editor: RowNoteEditor;
  keyLabel: string;
  /** Dipanggil dengan pesan sukses setelah dialog tertutup. */
  onSaved: (message: string) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/**
 * Catatan operator per baris (disimpan di DB aplikasi, bukan SIMGOS). Tidak
 * tertutup oleh klik di luar agar ketikan tidak hilang — hanya Esc/tombol.
 */
export function NoteDialog({ editor, keyLabel, onSaved, onCloseAutoFocus }: NoteDialogProps) {
  const noteId = useId();
  const hintId = useId();
  const errorId = useId();
  const { draft, saving, error } = editor;

  const submit = async (clear = false) => {
    const msg = await editor.submit(clear);
    if (msg) onSaved(msg);
  };

  return (
    <Dialog open={draft !== null} onOpenChange={(o) => !o && !saving && editor.close()}>
      <DialogContent
        className="sm:max-w-md"
        onInteractOutside={(e) => e.preventDefault()}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            void submit(false);
          }}
        >
          <DialogHeader>
            <DialogTitle>Catatan baris</DialogTitle>
            <DialogDescription className="font-mono text-xs">
              {keyLabel} {draft?.key}
            </DialogDescription>
          </DialogHeader>

          <FieldSet className="gap-2">
            <FieldLegend variant="label">Tanda</FieldLegend>
            <RadioGroup
              value={draft?.mark ?? ""}
              onValueChange={editor.setMark}
              className="flex flex-wrap gap-1.5"
            >
              {CHOICES.map((c) => {
                const Icon = c.icon;
                const id = `${noteId}-mark-${c.value || "none"}`;
                return (
                  <FieldLabel
                    key={c.value || "none"}
                    htmlFor={id}
                    className="w-auto cursor-pointer items-center rounded-md border py-1.5 pr-3 pl-2 font-normal whitespace-nowrap transition-colors hover:bg-muted/60 has-focus-visible:border-ring has-focus-visible:ring-2 has-focus-visible:ring-ring/80 has-data-checked:border-primary/50 has-data-checked:bg-accent/60 has-data-checked:font-medium motion-reduce:transition-none"
                  >
                    <RadioGroupItem
                      value={c.value}
                      id={id}
                      // `sr-only` kalah oleh `relative size-4` bawaan → ganti kelas yang di-merge.
                      className="pointer-events-none absolute size-px opacity-0"
                    />
                    <span
                      className={cn(
                        "flex size-5 shrink-0 items-center justify-center rounded-full",
                        c.value ? c.tone : "bg-muted text-muted-foreground",
                      )}
                    >
                      <Icon aria-hidden className="size-3" />
                    </span>
                    <span className="text-xs">{c.label}</span>
                  </FieldLabel>
                );
              })}
            </RadioGroup>
          </FieldSet>

          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor={noteId}>Isi catatan</FieldLabel>
            <Textarea
              id={noteId}
              value={draft?.note ?? ""}
              onChange={(e) => editor.setNote(e.target.value)}
              maxLength={NOTE_MAX}
              rows={4}
              placeholder="Mis. NIK pasien belum terdaftar di Satu Sehat"
              aria-describedby={error ? `${hintId} ${errorId}` : hintId}
              className="min-h-24 resize-y text-sm"
            />
            <FieldDescription id={hintId} className="flex justify-between gap-2 text-xs">
              <span>Baris bercatatan dilewati oleh Kirim antrian & Auto kirim.</span>
              <span className="shrink-0 tabular-nums">
                {(draft?.note.length ?? 0).toLocaleString("id-ID")}/{NOTE_MAX.toLocaleString("id-ID")}
              </span>
            </FieldDescription>
            {error && (
              <p id={errorId} role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}
          </Field>

          <DialogFooter className="sm:justify-between">
            {draft?.existing ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:bg-danger-muted hover:text-destructive"
                disabled={saving}
                onClick={() => void submit(true)}
              >
                <Trash2Icon aria-hidden data-icon="inline-start" />
                Hapus catatan
              </Button>
            ) : (
              <span className="max-sm:hidden" />
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" size="sm" disabled={saving} onClick={editor.close}>
                Batal
              </Button>
              <Button type="submit" size="sm" disabled={saving}>
                {saving && <Spinner data-icon="inline-start" />}
                Simpan
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
