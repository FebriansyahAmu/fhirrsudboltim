import type { DestaleInfo } from "@/app/lib/ihs/sync-client";
import type { HttpMethod } from "@/app/lib/types/api";

/** Payload yang di-autofill dari panel SIMGOS (JSON mentah); nonce baru = isi ulang. */
export type AutofillRaw = {
  json: string;
  nonce: number;
  /** Composition: info rakit-ulang section (untuk tampilan Lengkap/Ringkas/Asli). */
  destale?: DestaleInfo | null;
} | null;

/** Asal payload "Gunakan di form": baris staging SIMGOS + info tambahan server. */
export interface PayloadSource {
  module: string;
  key: string;
  destale?: DestaleInfo | null;
  /**
   * "Gunakan untuk PUT" (baris terkirim): form beralih ke PUT dan body sudah
   * berisi `id` Satu Sehat. Bawaan POST.
   */
  method?: "POST" | "PUT";
}

export interface ResourceSubmitParams<P> {
  payload?: P;
  resourceId?: string;
  queryParams?: Record<string, string | undefined>;
}

/** Kontrak form Kirim manual sebuah resource (dipakai ResourceModuleView). */
export interface ResourceFormProps<P> {
  method: HttpMethod;
  onSubmit: (params: ResourceSubmitParams<P>) => void;
  loading: boolean;
  /** Bila di-set (nonce berubah), form beralih ke JSON mentah & terisi payload. */
  autofillRaw?: AutofillRaw;
}
