"use client";

import { useMemo } from "react";
import { FileInputIcon, FilePenLineIcon, RotateCcwIcon, TriangleAlertIcon, WandSparklesIcon } from "lucide-react";
import { CopyButton } from "@/app/components/common/CopyButton";
import { JsonView, toPrettyJson } from "@/app/components/common/JsonView";
import { ENRICHED_LABEL, type DestaleInfo } from "@/app/lib/ihs/sync-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { DestaleSummary } from "./DestaleSummary";
import type { PayloadState } from "./use-payload";

interface PayloadDialogProps {
  payload: PayloadState;
  keyLabel: string;
  resourceType: string;
  /** Muat payload ke form Kirim manual (POST, atau PUT untuk baris terkirim). */
  onUse?: (payload: unknown, source: { key: string; destale?: DestaleInfo | null; method?: "POST" | "PUT" }) => void;
  /**
   * ID Satu Sehat baris terkirim → tampilkan "Gunakan untuk PUT" (body diberi
   * `id` ini). Hanya untuk modul yang mengaktifkannya.
   */
  putId?: string | null;
  onCloseAutoFocus?: (event: Event) => void;
}

/**
 * Pratinjau payload FHIR dari SIMGOS (read-only). Bisa ditutup dengan klik
 * di luar / Esc — isinya tidak bisa hilang karena hanya tampilan.
 */
export function PayloadDialog({ payload, keyLabel, resourceType, onUse, putId, onCloseAutoFocus }: PayloadDialogProps) {
  const { key, data, loading, error } = payload;
  const json = useMemo(() => (data ? toPrettyJson(data.payload) : ""), [data]);
  const title = `Payload ${data?.resourceType ?? resourceType}`;
  // Rakit-ulang section punya ringkasan sendiri → tidak diulang di badge.
  const enriched = (data?.destale ? data.enriched?.filter((f) => f !== "section") : data?.enriched) ?? [];

  return (
    <Dialog open={key !== null} onOpenChange={(o) => !o && payload.close()}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        className="flex max-h-[min(90dvh,48rem)] flex-col gap-3 sm:max-w-2xl max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="font-mono text-xs">
            {keyLabel} {key}
          </DialogDescription>
        </DialogHeader>

        {data && (data.missing?.length || enriched.length) ? (
          <div className="flex flex-wrap gap-1.5">
            {data.missing && data.missing.length > 0 && (
              <Badge variant="outline" className="h-auto border-current/20 bg-warning-muted py-0.5 whitespace-normal text-warning">
                <TriangleAlertIcon aria-hidden data-icon="inline-start" />
                Wajib kosong: {data.missing.join(", ")}
              </Badge>
            )}
            {enriched.length > 0 && (
              <Badge variant="outline" className="h-auto border-current/20 bg-info-muted py-0.5 whitespace-normal text-info">
                <WandSparklesIcon aria-hidden data-icon="inline-start" />
                Dilengkapi otomatis: {enriched.map((f) => ENRICHED_LABEL[f] ?? f).join(", ")}
              </Badge>
            )}
          </div>
        ) : null}

        {data?.destale && <DestaleSummary info={data.destale} />}

        <div className="min-h-40 flex-1 overflow-hidden rounded-lg border bg-muted/30">
          {loading ? (
            <div className="space-y-2 p-4" aria-label="Memuat payload">
              {[70, 45, 60, 35, 55, 40].map((w, i) => (
                <Skeleton key={i} className="h-3" style={{ width: `${w}%` }} />
              ))}
            </div>
          ) : error ? (
            <div className="flex flex-col items-start gap-2 p-4">
              <p className="text-sm text-destructive">{error}</p>
              {key && (
                <Button variant="outline" size="xs" onClick={() => payload.open(key)}>
                  <RotateCcwIcon aria-hidden data-icon="inline-start" />
                  Coba lagi
                </Button>
              )}
            </div>
          ) : (
            <JsonView code={json} label={title} className="h-full max-h-[60dvh] p-3" />
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          Draf dari SIMGOS — tinjau sebelum dikirim. Membuka payload tidak mengubah data apa pun.
        </p>

        <DialogFooter className="sm:justify-between">
          <CopyButton value={json} text="Salin JSON" className={!data ? "invisible" : undefined} />
          {onUse && (
            <div className="flex flex-wrap justify-end gap-2">
              {putId && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!data}
                  title={`PUT ke ${data?.resourceType ?? resourceType} ${putId} yang sudah ada di Satu Sehat`}
                  onClick={() => {
                    if (!data || !key) return;
                    const body = data.payload && typeof data.payload === "object" ? data.payload : {};
                    onUse({ ...body, id: putId }, { key, destale: data.destale ?? null, method: "PUT" });
                    payload.close();
                  }}
                >
                  <FilePenLineIcon aria-hidden data-icon="inline-start" />
                  Gunakan untuk PUT
                </Button>
              )}
              <Button
                size="sm"
                disabled={!data}
                onClick={() => {
                  if (!data || !key) return;
                  onUse(data.payload, { key, destale: data.destale ?? null });
                  payload.close();
                }}
              >
                <FileInputIcon aria-hidden data-icon="inline-start" />
                Gunakan di form
              </Button>
            </div>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
