"use client";

import { ListChecksIcon, ScanSearchIcon, ZapIcon } from "lucide-react";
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
import type { SyncResolve } from "./extension";
import type { RunMode } from "./use-sync-runner";
import { SEND_WORDING, type SyncWording } from "./wording";

const fmt = (n: number) => n.toLocaleString("id-ID");

interface RunConfirmDialogProps {
  mode: RunMode | null;
  /** Kirim antrian: baris eligible di halaman ini. */
  queueCount: number;
  /** Auto kirim: perkiraan baris belum terkirim pada saringan aktif. */
  autoEstimate: number;
  /** Ringkasan saringan aktif, mis. "status Belum · 1–7 Des". */
  scope: string;
  words?: SyncWording;
  /** Mode cari (GET by identifier) — teks menjelaskan pencarian, bukan kiriman. */
  resolve?: SyncResolve;
  /** Label prasyarat yang dilewati antrean (mis. "Encounter", "Kamar"); kosong = tanpa prasyarat. */
  dependsOn?: string;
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
  words = SEND_WORDING,
  resolve,
  dependsOn = "Encounter",
  onConfirm,
  onCancel,
  onCloseAutoFocus,
}: RunConfirmDialogProps) {
  const isQueue = mode === "queue";
  if (resolve) {
    return (
      <AlertDialog open={mode !== null} onOpenChange={(o) => !o && onCancel()}>
        <AlertDialogContent className="data-[size=default]:sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-accent text-accent-foreground">
              {isQueue ? <ScanSearchIcon aria-hidden /> : <ZapIcon aria-hidden />}
            </AlertDialogMedia>
            <AlertDialogTitle>
              {isQueue ? `Cari ${fmt(queueCount)} ${resolve.noun} di Satu Sehat?` : `Jalankan ${words.auto.toLowerCase()}?`}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-left">
                <p>
                  {isQueue
                    ? `${resolve.noun} siap di halaman ini dicari satu per satu (GET by ${resolve.noun}). ${resolve.foundNote}`
                    : `Semua ${resolve.noun} siap di seluruh halaman (${scope}) dicari berurutan — hingga ${fmt(autoEstimate)} baris. ${resolve.foundNote}`}
                </p>
                <ul className="list-disc space-y-1 pl-4 text-xs">
                  <li>Hanya mencari — tidak membuat data baru di Satu Sehat.</li>
                  <li>
                    Baris bercatatan dan ber-{resolve.invalidLabel} dilewati; yang tidak ditemukan diberi catatan
                    kuning otomatis.
                  </li>
                  {!isQueue && (
                    <li>
                      Jeda {SYNC_BATCH.pauseSecs} detik setiap {SYNC_BATCH.size} entri; menunggu otomatis bila kena batas
                      laju.
                    </li>
                  )}
                  <li>Bisa dihentikan kapan saja.</li>
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="sm">Batal</AlertDialogCancel>
            <AlertDialogAction size="sm" onClick={() => mode && onConfirm(mode)}>
              {isQueue ? `Cari ${fmt(queueCount)} ${resolve.noun}` : `Mulai ${words.auto.toLowerCase()}`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }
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
                <li>
                  {dependsOn
                    ? `Baris bercatatan dan yang masih menunggu ${dependsOn} dilewati.`
                    : "Baris bercatatan dilewati."}
                </li>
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
