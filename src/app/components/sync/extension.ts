import type { ComponentType, Dispatch, ReactNode, SetStateAction } from "react";
import type { LucideIcon } from "lucide-react";
import type { ListQuery, SyncListResponse, SyncRow } from "@/app/lib/ihs/sync-client";
import type { RowRunState } from "./use-sync-runner";

/** Satu pilihan sub-saringan `jenis` (diteruskan ke server sebagai `jenis=`). */
export interface SyncJenisOption {
  /** "" = semua jenis. */
  value: string;
  label: string;
  hint: string;
  icon?: LucideIcon;
  /**
   * Saringan tampilan tambahan yang hanya berlaku untuk jenis ini (di halaman
   * yang tampil; tidak mengubah hitungan server), mis. "Belum diperbaiki".
   */
  rowFilter?: { label: string; hint: string; test: (row: SyncRow) => boolean };
}

/** Konteks yang diterima alat tambahan sebuah modul (bagian "Alat perbaikan data"). */
export interface SyncToolsProps {
  module: string;
  query: ListQuery;
  data: SyncListResponse | null;
  loading: boolean;
  /** Kirim antrian / Auto kirim sedang berjalan → alat tidak boleh dimulai. */
  sendBusy: boolean;
  /** Tandai alat sedang berjalan → saringan, kirim & pemilih jenis dikunci. */
  setBusy: (busy: boolean) => void;
  reload: () => Promise<void>;
  update: (patch: Partial<ListQuery>) => Promise<void>;
  /** Tampilkan respons daftar yang diambil alat (loop lintas halaman). */
  apply: (resp: SyncListResponse) => void;
  /** Status per baris di tabel (mis. PUT ulang berjalan). */
  setRowStates: Dispatch<SetStateAction<Record<string, RowRunState>>>;
  /** Buka dialog Payload satu baris (mis. dari daftar tinjauan alat). */
  openPayload: (key: string) => void;
}

/** Aksi tambahan per baris, di samping tombol Payload. */
export interface SyncRowActionProps {
  module: string;
  row: SyncRow;
  /** Proses lain berjalan → aksi dikunci. */
  locked: boolean;
  reload: () => Promise<void>;
}

/**
 * Mode CARI (resource master nasional, mis. Practitioner): baris tidak dikirim
 * (POST) melainkan dicari by identifier — GET `<resourceType>?identifier=
 * <system>|<key>`. Server menulis balik ID bila ditemukan dan memberi catatan
 * kuning otomatis bila tidak, agar antrian tidak mencarinya berulang.
 */
export interface SyncResolve {
  /** Sistem identifier pencarian, mis. `https://fhir.kemkes.go.id/id/nik`. */
  identifierSystem: string;
  /** Kunci yang bisa dicari (mis. NIK 16 digit); baris lain dilewati antrian. */
  keyPattern: RegExp;
  /** Status baris belum ber-ID yang kuncinya tidak lolos pola, mis. "NIK tidak valid". */
  invalidLabel: string;
  /** Kata benda baris untuk tombol & dialog, mis. "NIK". */
  noun: string;
  /** Penjelasan singkat di dialog cari (apa yang terjadi bila ditemukan). */
  foundNote: string;
}

/**
 * Perluasan opsional panel sinkron untuk modul dengan alat khusus (mis.
 * Observation). Semua bagian opsional; panel tanpa perluasan tidak berubah.
 */
export interface SyncExtension {
  /** Mode cari (GET by identifier) menggantikan kirim (POST). */
  resolve?: SyncResolve;
  /** Sub-saringan jenis bersegmen di baris saringan. */
  jenis?: { label: string; options: readonly SyncJenisOption[] };
  /**
   * Sakelar kueri rakitan payload (`<param>=1`) — berlaku sama untuk
   * pratinjau Payload, Kirim antrian, dan Auto kirim.
   */
  payloadSwitch?: { param: string; label: string; hint: string; icon: LucideIcon };
  /** Alat perbaikan data (bagian lipat, tertutup secara bawaan). */
  tools?: { title: string; description: string; count: number; Component: ComponentType<SyncToolsProps> };
  RowAction?: ComponentType<SyncRowActionProps>;
  /** Lencana tambahan di kolom status untuk baris terkirim. */
  sentBadge?: (row: SyncRow) => ReactNode;
  /**
   * Dialog Payload baris terkirim menawarkan "Gunakan untuk PUT": form Kirim
   * manual beralih ke PUT dengan `id` Satu Sehat di body.
   */
  putAutofill?: boolean;
  /**
   * Sel wajib per label kolom (mis. `{ Petugas: "performer wajib (Rule 10377)" }`).
   * Sel yang kosong pada baris belum terkirim tampil sebagai chip peringatan
   * "Kosong"; nilainya alasan singkat untuk pembaca layar. Penjelasan lengkap
   * ditulis di deskripsi jenis (inline, bukan tooltip).
   */
  requiredCells?: Readonly<Record<string, string>>;
}
