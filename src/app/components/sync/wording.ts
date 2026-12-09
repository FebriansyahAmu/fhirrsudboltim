import type { SyncStatus } from "@/app/components/common/StatusBadge";
import type { SyncFilter } from "@/app/lib/ihs/sync-client";
import type { SyncResolve } from "./extension";

/**
 * Kata-kata panel sinkron. Mode kirim (POST, bawaan) vs mode cari (GET by
 * identifier, resource master seperti Practitioner) — satu sumber agar tombol,
 * status, dialog, dan ringkasan selalu konsisten.
 */
export interface SyncWording {
  resolve: boolean;
  queue: string;
  auto: string;
  queueRunning: string;
  autoRunning: string;
  queueDone: string;
  autoDone: string;
  autoStopped: string;
  /** Hasil sukses / gagal per baris, huruf kecil (mis. "terkirim" / "ditemukan"). */
  ok: string;
  fail: string;
  /** Kata cakupan di meter, mis. "terkirim" / "punya ID". */
  coverage: string;
  /** Judul kolom status. */
  statusHeader: string;
  status: Partial<Record<SyncStatus, string>>;
  filters: Record<SyncFilter, { label: string; hint: string }>;
  /** Kalimat ringkasan bila ada yang gagal. */
  failNote: string;
}

const SEND_FILTERS: SyncWording["filters"] = {
  semua: { label: "Semua", hint: "Semua baris" },
  belum: { label: "Belum", hint: "Belum terkirim ke Satu Sehat" },
  siap: { label: "Siap", hint: "Belum terkirim dan ditandai siap kirim di SIMGOS" },
  terkirim: { label: "Terkirim", hint: "Sudah punya ID Satu Sehat" },
};

export const SEND_WORDING: SyncWording = {
  resolve: false,
  queue: "Kirim antrian",
  auto: "Auto kirim",
  queueRunning: "Kirim antrian berjalan",
  autoRunning: "Auto kirim berjalan",
  queueDone: "Kirim antrian selesai",
  autoDone: "Auto kirim selesai",
  autoStopped: "Auto kirim dihentikan",
  ok: "terkirim",
  fail: "gagal",
  coverage: "terkirim",
  statusHeader: "Status kirim",
  status: {},
  filters: SEND_FILTERS,
  failNote: "Baris yang ditolak Satu Sehat diberi catatan kuning otomatis — penyebabnya ada di Riwayat kirim.",
};

export function resolveWording(r: SyncResolve): SyncWording {
  return {
    resolve: true,
    queue: "Cari antrian",
    auto: "Auto cari",
    queueRunning: "Cari antrian berjalan",
    autoRunning: "Auto cari berjalan",
    queueDone: "Cari antrian selesai",
    autoDone: "Auto cari selesai",
    autoStopped: "Auto cari dihentikan",
    ok: "ditemukan",
    fail: "tidak ditemukan",
    coverage: "punya ID",
    statusHeader: "Status ID",
    status: {
      sent: "Punya ID",
      ready: "Siap dicari",
      pending: r.invalidLabel,
      sending: "Mencari…",
      failed: "Tidak ditemukan",
    },
    filters: {
      semua: SEND_FILTERS.semua,
      belum: { label: "Belum", hint: "Belum punya ID Satu Sehat" },
      siap: { label: "Siap", hint: `Belum punya ID dan ${r.noun}-nya bisa dicari` },
      terkirim: { label: "Punya ID", hint: "Sudah punya ID Satu Sehat" },
    },
    failNote: `${r.noun} yang tidak ditemukan diberi catatan kuning otomatis agar tidak dicari ulang — hapus catatannya untuk mencoba lagi.`,
  };
}
