"use client";

import { useDeferredValue, useMemo, type ReactNode } from "react";
import {
  ChevronRightIcon,
  CircleAlertIcon,
  CircleDashedIcon,
  ListChecksIcon,
  ListTreeIcon,
  TextIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react";
import { APP_TIME_ZONE, APP_TIME_ZONE_LABEL } from "@/app/lib/datetime-wita";
import { safeJsonParse } from "@/app/lib/utils/security";
import { cn } from "@/lib/utils";
import { analyzeComposition, type CompositionOutline, type OutlineNode } from "./composition-doc";
import { STATUS_LABEL } from "./composition-options";

type Tone = "success" | "info" | "muted" | "warning" | "destructive";

const TONE: Record<Tone, string> = {
  success: "bg-success-muted text-success",
  info: "bg-info-muted text-info",
  muted: "bg-muted text-muted-foreground dark:bg-input/40",
  warning: "bg-warning-muted text-warning",
  destructive: "bg-destructive/10 text-destructive",
};

function Chip({ icon: Icon, tone, children }: { icon: LucideIcon; tone: Tone; children: ReactNode }) {
  return (
    <span className={cn("inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium whitespace-nowrap", TONE[tone])}>
      <Icon aria-hidden className="size-3 shrink-0" />
      {children}
    </span>
  );
}

// Penanda buka/tutup tepat di depan label (bukan di tepi seberang); diputar, bukan ditukar.
const MARKER =
  "size-3.5 shrink-0 text-muted-foreground motion-safe:transition-transform [details[open]>summary>&]:rotate-90";
const SUMMARY =
  "flex cursor-pointer list-none items-center gap-1.5 rounded-md outline-hidden select-none focus-visible:ring-2 focus-visible:ring-ring/80 [&::-webkit-details-marker]:hidden";

const dateFmt = new Intl.DateTimeFormat("id-ID", { timeZone: APP_TIME_ZONE, dateStyle: "medium" });
const dateTimeFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: APP_TIME_ZONE,
  dateStyle: "medium",
  timeStyle: "short",
});

/** Tanggal FHIR → teks WITA; tanggal saja tidak digeser zona waktunya. */
function formatFhirDate(v: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split("-").map(Number);
    return dateFmt.format(new Date(Date.UTC(y, m - 1, d, 12)));
  }
  const t = Date.parse(v);
  return Number.isNaN(t) ? v : `${dateTimeFmt.format(t)} ${APP_TIME_ZONE_LABEL}`;
}

function NodeState({ node }: { node: OutlineNode }) {
  return (
    <>
      {node.entries > 0 && (
        <Chip icon={ListChecksIcon} tone="success">
          {node.entries} entri
        </Chip>
      )}
      {node.text === "real" && (
        <Chip icon={TextIcon} tone="info">
          teks
        </Chip>
      )}
      {node.text === "placeholder" && node.entries === 0 && (
        <Chip icon={CircleDashedIcon} tone="muted">
          placeholder
        </Chip>
      )}
      {node.violation && (
        <Chip icon={CircleAlertIcon} tone="destructive">
          kosong · cmp-1
        </Chip>
      )}
      {node.nullRefs > 0 && (
        <Chip icon={TriangleAlertIcon} tone="warning">
          {node.nullRefs} ref. null
        </Chip>
      )}
    </>
  );
}

function NodeLabel({ node }: { node: OutlineNode }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{node.path}</span>
      <span className={cn("min-w-0 break-words", node.violation && "text-destructive")}>{node.title}</span>
      {node.code && <span className="font-mono text-[11px] text-muted-foreground">{node.code}</span>}
      <NodeState node={node} />
    </span>
  );
}

function OutlineItem({ node }: { node: OutlineNode }) {
  if (!node.children.length) {
    return (
      <li className="py-0.5 pl-5">
        <NodeLabel node={node} />
      </li>
    );
  }
  return (
    <li>
      <details open>
        <summary className={cn(SUMMARY, "py-0.5")}>
          <ChevronRightIcon aria-hidden className={MARKER} />
          <NodeLabel node={node} />
          <span className="shrink-0 text-muted-foreground">· {node.children.length} sub-bagian</span>
        </summary>
        <ul className="mt-0.5 ml-[0.4375rem] space-y-0.5 border-l border-border/70 pl-2.5">
          {node.children.map((c) => (
            <OutlineItem key={c.path} node={c} />
          ))}
        </ul>
      </details>
    </li>
  );
}

const HEADER_ROWS: { key: keyof CompositionOutline["header"]; label: string; required: boolean }[] = [
  { key: "title", label: "Judul", required: true },
  { key: "type", label: "Jenis", required: true },
  { key: "status", label: "Status", required: true },
  { key: "date", label: "Tanggal", required: true },
  { key: "subject", label: "Pasien", required: true },
  { key: "author", label: "Penulis", required: true },
  { key: "encounter", label: "Kunjungan", required: false },
];

function headerValue(key: keyof CompositionOutline["header"], v: string): ReactNode {
  if (key === "status") return STATUS_LABEL[v] ? `${STATUS_LABEL[v]} (${v})` : v;
  if (key === "date") return formatFhirDate(v);
  return v;
}

export interface OutlineState {
  /** null = editor kosong. `value` null = JSON tidak valid. */
  parsed: { value: unknown } | null;
  outline: CompositionOutline | null;
}

/**
 * Urai isi editor JSON menjadi struktur dokumen. Memakai nilai tertunda agar
 * mengetik di editor tetap ringan pada resume yang panjang.
 */
export function useCompositionOutline(json: string): OutlineState {
  const deferred = useDeferredValue(json);
  return useMemo(() => {
    if (!deferred.trim()) return { parsed: null, outline: null };
    const value = safeJsonParse(deferred);
    return { parsed: { value }, outline: analyzeComposition(value) };
  }, [deferred]);
}

/**
 * Ringkasan "Struktur dokumen": identitas dokumen dan pohon bagian beserta
 * keadaannya (berisi / placeholder / kosong). Hanya-baca, tanpa jaringan.
 */
export function DocumentOutline({ state }: { state: OutlineState }) {
  const { parsed, outline } = state;
  if (!parsed) return null;
  if (!outline) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground dark:bg-input/20">
        <ListTreeIcon aria-hidden className="size-3.5 shrink-0" />
        {parsed.value === null
          ? "Struktur dokumen belum bisa dibaca — JSON belum valid."
          : "Struktur dokumen hanya tersedia untuk payload Composition."}
      </p>
    );
  }

  const { header, nodes, stats } = outline;
  return (
    <details className="rounded-lg bg-muted/50 text-xs dark:bg-input/20">
      <summary className={cn(SUMMARY, "flex-wrap gap-y-1 px-3 py-2")}>
        <ChevronRightIcon aria-hidden className={MARKER} />
        <ListTreeIcon aria-hidden className="size-3.5 shrink-0 text-primary" />
        <span className="font-medium text-foreground">Struktur dokumen</span>
        <span className="text-muted-foreground">· {stats.total} bagian</span>
        <span className="flex flex-wrap items-center gap-1">
          {stats.filled > 0 && (
            <Chip icon={ListChecksIcon} tone="success">
              {stats.filled} berisi
            </Chip>
          )}
          {stats.placeholder > 0 && (
            <Chip icon={CircleDashedIcon} tone="muted">
              {stats.placeholder} placeholder
            </Chip>
          )}
          {stats.empty > 0 && (
            <Chip icon={CircleAlertIcon} tone="destructive">
              {stats.empty} kosong
            </Chip>
          )}
          {stats.nullRefs > 0 && (
            <Chip icon={TriangleAlertIcon} tone="warning">
              {stats.nullRefs} ref. null
            </Chip>
          )}
        </span>
      </summary>

      <div className="space-y-3 px-3 pt-1 pb-3">
        <dl className="grid gap-x-4 gap-y-1 @md/form:grid-cols-2">
          {HEADER_ROWS.map(({ key, label, required }) => {
            const v = header[key];
            return (
              <div key={key} className="flex min-w-0 gap-2">
                <dt className="w-16 shrink-0 text-muted-foreground">{label}</dt>
                <dd className="min-w-0 break-words">
                  {v ? (
                    headerValue(key, v)
                  ) : required ? (
                    <span className="inline-flex items-center gap-1 text-destructive">
                      <CircleAlertIcon aria-hidden className="size-3" />
                      kosong (wajib)
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>

        {nodes.length ? (
          <ul aria-label="Bagian dokumen" className="space-y-0.5 border-t border-border/70 pt-2">
            {nodes.map((n) => (
              <OutlineItem key={n.path} node={n} />
            ))}
          </ul>
        ) : (
          <p className="inline-flex items-center gap-1 text-destructive">
            <CircleAlertIcon aria-hidden className="size-3" />
            Dokumen belum punya bagian (section).
          </p>
        )}
        {stats.empty > 0 && (
          <p className="text-pretty text-muted-foreground">
            Bagian <span className="text-destructive">kosong</span> tidak punya teks, entri, maupun sub-bagian — Satu
            Sehat menolaknya (aturan cmp-1). Isi teksnya, atau pilih tampilan Lengkap / Ringkas bila tersedia.
          </p>
        )}
      </div>
    </details>
  );
}
