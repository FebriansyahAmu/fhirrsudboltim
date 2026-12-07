"use client";

import { useDeferredValue, useMemo, type ReactNode } from "react";
import { CircleAlertIcon, InfoIcon, TriangleAlertIcon, type LucideIcon } from "lucide-react";
import { APP_TIME_ZONE, APP_TIME_ZONE_LABEL } from "@/app/lib/datetime-wita";
import { safeJsonParse } from "@/app/lib/utils/security";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type DigestObj = Record<string, unknown>;
export const isDigestObj = (v: unknown): v is DigestObj => typeof v === "object" && v !== null && !Array.isArray(v);
/** String terpangkas; null bila bukan string atau kosong. */
export const digestStr = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
/** Coding pertama dari CodeableConcept. */
export const firstCoding = (cc: unknown): DigestObj | null => {
  const coding = isDigestObj(cc) && Array.isArray(cc.coding) ? cc.coding : [];
  return coding.find(isDigestObj) ?? null;
};
/** Referensi FHIR ({ reference }) → teks referensi. */
export const refOf = (v: unknown) => (isDigestObj(v) ? digestStr(v.reference) : null);

const timeFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: APP_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** dateTime FHIR → "7 Des 2026, 10.20 WITA"; teks asli bila tidak terurai. */
export function fmtDigestTime(v: string | null): string | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? v : `${timeFmt.format(t)} ${APP_TIME_ZONE_LABEL}`;
}

// Intl.DurationFormat (Baseline 2025) belum ada di lib TypeScript proyek.
type DurationFormatCtor = new (locale: string, opts: { style: "short" }) => {
  format(d: { days?: number; hours?: number; minutes?: number }): string;
};
const DurationFormat = (Intl as unknown as { DurationFormat?: DurationFormatCtor }).DurationFormat;
const durationFmt = DurationFormat ? new DurationFormat("id-ID", { style: "short" }) : null;

/** Selisih menit → "1 j, 30 mnt" (cadangan sederhana bila DurationFormat tidak ada). */
export function fmtDigestDuration(totalMinutes: number): string {
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (totalMinutes === 0) return "< 1 mnt";
  const parts = { ...(days ? { days } : {}), ...(hours ? { hours } : {}), ...(minutes ? { minutes } : {}) };
  if (durationFmt) return durationFmt.format(parts);
  return [days && `${days} hr`, hours && `${hours} j`, minutes && `${minutes} mnt`].filter(Boolean).join(" ");
}

/**
 * Ringkasan JSON mentah: diurai tertunda (`useDeferredValue`) agar mengetik
 * tetap ringan. Masalah parse/resourceType dikembalikan sebagai `problem`.
 */
export function useJsonDigest<T>(json: string, resourceType: string, digest: (obj: DigestObj) => T) {
  const deferred = useDeferredValue(json);
  return useMemo(() => {
    if (!deferred.trim()) return { digest: null, problem: null };
    const parsed = safeJsonParse(deferred);
    if (!isDigestObj(parsed)) {
      return { digest: null, problem: "JSON belum valid — ringkasan muncul setelah JSON bisa dibaca." };
    }
    if (parsed.resourceType !== resourceType) {
      return { digest: null, problem: `Bukan resource ${resourceType} (resourceType).` };
    }
    return { digest: digest(parsed), problem: null };
    // `digest` fungsi modul yang stabil.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deferred, resourceType]);
}

/** Pengganti kartu saat JSON belum bisa diringkas. */
export function DigestProblem({ problem, className }: { problem: string; className?: string }) {
  return (
    <p className={cn("flex items-center gap-1.5 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground", className)}>
      <CircleAlertIcon aria-hidden className="size-3.5 shrink-0" />
      {problem}
    </p>
  );
}

export interface DigestCardProps {
  /** Nama aksesibel kartu, mis. "Ringkasan observasi". */
  label: string;
  icon: LucideIcon;
  title: string;
  /** Kode (mono), mis. "LOINC 8867-4". */
  code?: string | null;
  badge?: string | null;
  /** Sisi kanan kepala kartu (nilai utama, status, durasi). */
  aside?: ReactNode;
  meta: readonly (readonly [string, string | null])[];
  /** Hal yang membuat kiriman kemungkinan ditolak. */
  warnings?: readonly string[];
  /** Keterangan netral (bukan masalah). */
  notes?: readonly string[];
  /** Isi tambahan antara kepala dan metadata (mis. linimasa status). */
  children?: ReactNode;
  className?: string;
}

/**
 * Kartu ringkasan resource: kepala (ikon, judul, kode, badge) + sisi kanan,
 * daftar metadata, lalu peringatan & keterangan. Status ditandai ikon + teks.
 */
export function DigestCard({
  label,
  icon: Icon,
  title,
  code,
  badge,
  aside,
  meta,
  warnings = [],
  notes = [],
  children,
  className,
}: DigestCardProps) {
  return (
    <section aria-label={label} className={cn("@container/digest rounded-lg bg-muted/50 p-3 dark:bg-input/20", className)}>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
            <Icon className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-pretty">{title}</p>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {code && <span className="font-mono text-[11px]">{code}</span>}
              {badge && (
                <Badge variant="secondary" className="font-normal">
                  {badge}
                </Badge>
              )}
            </p>
          </div>
        </div>
        {aside && <div className="text-right">{aside}</div>}
      </div>

      {children}

      <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 border-t border-foreground/5 pt-2.5 text-xs @sm/digest:grid-cols-2 @xl/digest:grid-cols-3">
        {meta.map(([name, v]) => (
          <div key={name} className="flex min-w-0 items-baseline gap-2">
            <dt className="shrink-0 text-muted-foreground">{name}</dt>
            <dd className={cn("min-w-0 truncate", !v && "text-muted-foreground")} title={v ?? undefined}>
              {v ?? "—"}
            </dd>
          </div>
        ))}
      </dl>

      {(warnings.length > 0 || notes.length > 0) && (
        <ul className="mt-2.5 space-y-1 text-xs">
          {warnings.map((w) => (
            <li key={w} className="flex items-start gap-1.5 text-warning">
              <TriangleAlertIcon aria-hidden className="mt-px size-3.5 shrink-0" />
              {w}
            </li>
          ))}
          {notes.map((n) => (
            <li key={n} className="flex items-start gap-1.5 text-muted-foreground">
              <InfoIcon aria-hidden className="mt-px size-3.5 shrink-0" />
              {n}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
