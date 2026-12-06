"use client";

import { ListChecksIcon, ZapIcon } from "lucide-react";
import { SYNC_BATCH } from "@/app/lib/ihs/sync-client";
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
import type { RunMode } from "./use-sync-runner";

const fmt = (n: number) => n.toLocaleString("id-ID");

interface RunConfirmDialogProps {
  mode: RunMode | null;
  /** Kirim antrian: baris eligible di halaman ini. */
  queueCount: number;
  /** Auto kirim: perkiraan baris belum terkirim pada saringan aktif. */
  autoEstimate: number;
  /** Ringkasan saringan aktif, mis. "status Belum · 1–7 Des". */
  scope: string;
  onConfirm: (mode: RunMode) => void;
  onCancel: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/**
 * Konfirmasi sebelum POST massal ke Satu Sehat (tidak bisa dibatalkan per
 * baris setelah terkirim). Fokus awal di "Batal" (bawaan AlertDialog).
 */
export function RunConfirmDialog({
  mode,
  queueCount,
  autoEstimate,
  scope,
  onConfirm,
  onCancel,
  onCloseAutoFocus,
}: RunConfirmDialogProps) {
  const isQueue = mode === "queue";
  return (
    <AlertDialog open={mode !== null} onOpenChange={(o) => !o && onCancel()}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-accent text-accent-foreground">
            {isQueue ? <ListChecksIcon aria-hidden /> : <ZapIcon aria-hidden />}
          </AlertDialogMedia>
          <AlertDialogTitle>
            {isQueue ? `Kirim ${fmt(queueCount)} baris ke Satu Sehat?` : "Jalankan auto kirim?"}
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-left">
              <p>
                {isQueue
                  ? "Baris siap di halaman ini dikirim satu per satu, lalu ID Satu Sehat ditulis balik ke SIMGOS."
                  : `Semua baris belum terkirim di seluruh halaman (${scope}) dikirim berurutan — hingga ${fmt(autoEstimate)} baris.`}
              </p>
              <ul className="list-disc space-y-1 pl-4 text-xs">
                <li>Baris bercatatan dan yang masih menunggu Encounter dilewati.</li>
                {!isQueue && (
                  <li>
                    Jeda {SYNC_BATCH.pauseSecs} detik setiap {SYNC_BATCH.size} entri; menunggu otomatis bila
                    kena batas laju.
                  </li>
                )}
                <li>Bisa dihentikan kapan saja; baris yang sudah terkirim tetap terkirim.</li>
              </ul>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel size="sm">Batal</AlertDialogCancel>
          <AlertDialogAction size="sm" onClick={() => mode && onConfirm(mode)}>
            {isQueue ? `Kirim ${fmt(queueCount)} baris` : "Mulai auto kirim"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
