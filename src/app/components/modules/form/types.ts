import type { HttpMethod } from "@/app/lib/types/api";

/** Payload yang di-autofill dari panel SIMGOS (JSON mentah); nonce baru = isi ulang. */
export type AutofillRaw = { json: string; nonce: number } | null;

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
