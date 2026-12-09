"use client";

import { CircleAlertIcon, ScanSearchIcon } from "lucide-react";
import { CopyButton } from "@/app/components/common/CopyButton";
import { MarkBadge, isMark } from "@/app/components/common/MarkBadge";
import { MethodBadge } from "@/app/components/common/MethodBadge";
import type { RowNote } from "@/app/lib/ihs/sync-client";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SyncResolve } from "./extension";

interface ResolveDialogProps {
  /** Kunci baris belum ber-ID yang dibuka; null = tertutup. */
  resolveKey: string | null;
  keyLabel: string;
  resourceType: string;
  resolve: SyncResolve;
  note: RowNote | null;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/**
 * Mode cari: baris belum ber-ID tidak punya payload untuk dikirim. Dialog ini
 * menampilkan permintaan GET yang dijalankan Cari antrian / Auto cari, status
 * kunci (valid atau tidak), dan catatan hasil cari terakhir. Hanya tampilan.
 */
export function ResolveDialog({
  resolveKey,
  keyLabel,
  resourceType,
  resolve,
  note,
  onClose,
  onCloseAutoFocus,
}: ResolveDialogProps) {
  const key = resolveKey ?? "";
  const valid = resolve.keyPattern.test(key);
  const query = `/${resourceType}?identifier=${resolve.identifierSystem}|${key}`;
  const mark = note?.mark && isMark(note.mark) ? note.mark : null;

  return (
    <Dialog open={resolveKey !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        // Dialog baca saja: fokus awal di kontainer (bukan tombol Salin ber-tooltip,
        // yang membuat Esc pertama hanya menutup tooltip).
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
        }}
        className="gap-3 outline-hidden sm:max-w-xl max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanSearchIcon aria-hidden className="size-4 text-primary" />
            Permintaan cari {resourceType}
          </DialogTitle>
          <DialogDescription className="font-mono text-xs">
            {keyLabel} {key}
          </DialogDescription>
        </DialogHeader>

        {!valid && (
          <Alert className="border-warning/30 bg-warning-muted/60 py-2 text-warning">
            <CircleAlertIcon aria-hidden />
            <AlertTitle>{resolve.invalidLabel}</AlertTitle>
            <AlertDescription className="text-pretty text-foreground/80">
              {key.length} digit — bukan {resolve.noun} 16 digit, jadi tidak bisa dicari dan dilewati Cari antrian.
              Perbaiki nomor KTP pegawai di SIMGOS; baris baru dibuat otomatis oleh sinkron master pegawai.
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Permintaan ke Satu Sehat</p>
          <div className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 dark:bg-input/20">
            <MethodBadge method="GET" className="mt-0.5 shrink-0" />
            <code className="min-w-0 flex-1 font-mono text-xs break-all">{query}</code>
            <CopyButton value={query} label="Salin permintaan" size="icon-xs" className="-my-0.5 shrink-0" />
          </div>
        </div>

        <p className="text-sm text-pretty text-muted-foreground">
          Belum punya ID — tidak ada payload untuk dikirim. {resourceType} adalah data master nasional; faskes hanya
          mencarinya by {resolve.noun}. {resolve.foundNote}
        </p>

        {note && (note.note || mark) && (
          <div className="space-y-1 rounded-lg bg-muted/40 px-3 py-2 dark:bg-input/15">
            <p className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
              Catatan baris
              {mark && <MarkBadge mark={mark} />}
            </p>
            {note.note && <p className="text-xs text-pretty">{note.note}</p>}
          </div>
        )}

        <DialogFooter className="text-xs text-muted-foreground sm:justify-start">
          Membuka dialog ini tidak menjalankan pencarian. Gunakan Cari antrian, Auto cari, atau tab Cari manual.
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
