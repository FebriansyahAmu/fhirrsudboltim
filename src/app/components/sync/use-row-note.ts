"use client";

import { useCallback, useState } from "react";
import type { RowNote, SyncRow } from "@/app/lib/ihs/sync-client";
import type { SyncList } from "./use-sync-list";

export interface NoteDraft {
  key: string;
  mark: string;
  note: string;
  nik: string | null;
  /** Baris sudah bercatatan sebelum dibuka (tombol Hapus tampil). */
  existing: boolean;
}

export interface RowNoteEditor {
  draft: NoteDraft | null;
  saving: boolean;
  error: string | null;
  openFor: (row: SyncRow) => void;
  setMark: (mark: string) => void;
  setNote: (note: string) => void;
  close: () => void;
  /** Simpan (atau hapus bila `clear`); resolve dengan pesan sukses / null. */
  submit: (clear?: boolean) => Promise<string | null>;
}

/**
 * Editor catatan operator per baris (tabel lokal ihs_row_notes — tidak
 * menyentuh SIMGOS). Hasil simpan langsung memperbarui peta catatan daftar.
 */
export function useRowNote(module: string, list: SyncList): RowNoteEditor {
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { notes, setNotes } = list;

  const openFor = useCallback(
    (row: SyncRow) => {
      const current = notes[row.key];
      const nikCell = row.cells.find((c) => c.label.toUpperCase() === "NIK");
      setDraft({
        key: row.key,
        mark: current?.mark ?? "",
        note: current?.note ?? "",
        nik: current?.nik ?? nikCell?.value ?? null,
        existing: Boolean(current),
      });
      setError(null);
    },
    [notes],
  );

  const setMark = useCallback(
    (mark: string) => setDraft((d) => (d ? { ...d, mark } : d)),
    [],
  );
  const setNote = useCallback(
    (note: string) => setDraft((d) => (d ? { ...d, note } : d)),
    [],
  );
  const close = useCallback(() => {
    setDraft(null);
    setError(null);
  }, []);

  const submit = useCallback(
    async (clear = false) => {
      if (!draft) return null;
      setSaving(true);
      setError(null);
      try {
        const res = await fetch(`/api/ihs/${encodeURIComponent(module)}/notes`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(
            clear
              ? { key: draft.key, mark: "", note: "" }
              : { key: draft.key, mark: draft.mark, note: draft.note, nik: draft.nik },
          ),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error ?? "Gagal menyimpan catatan");
        const key = draft.key;
        setNotes((m) => {
          const next = { ...m };
          if (json.note) next[key] = json.note as RowNote;
          else delete next[key];
          return next;
        });
        setDraft(null);
        return json.note ? `Catatan #${key} disimpan` : `Catatan #${key} dihapus`;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal menyimpan catatan");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [draft, module, setNotes],
  );

  return { draft, saving, error, openFor, setMark, setNote, close, submit };
}
