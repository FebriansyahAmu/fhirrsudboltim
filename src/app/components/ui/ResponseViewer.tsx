"use client";

import { useMemo, useState } from "react";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleXIcon,
  InboxIcon,
  TimerIcon,
} from "lucide-react";
import type { ApiResponse } from "@/app/lib/types/api";
import { CopyButton } from "@/app/components/common/CopyButton";
import { JsonView, toPrettyJson } from "@/app/components/common/JsonView";
import { OutcomeIssueList } from "@/app/components/common/OutcomeIssueList";
import { formatDateTime, formatDuration } from "@/app/components/dashboard/format";
import { readOutcomeIssues } from "@/app/components/dashboard/issue";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const STATUS_TEXT: Record<number, string> = {
  200: "OK",
  201: "Created",
  204: "No Content",
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  412: "Precondition Failed",
  422: "Unprocessable",
  429: "Too Many Requests",
  500: "Server Error",
  502: "Bad Gateway",
  503: "Unavailable",
};

function statusTone(status: number) {
  if (status >= 200 && status < 300)
    return { icon: CircleCheckIcon, className: "bg-success-muted text-success" };
  if (status >= 400 && status < 500)
    return { icon: CircleAlertIcon, className: "bg-warning-muted text-warning" };
  return { icon: CircleXIcon, className: "bg-danger-muted text-destructive" };
}

interface Facts {
  resourceType: string | null;
  id: string | null;
  lastUpdated: string | null;
  bundleTotal: number | null;
  entries: number | null;
}

function readFacts(data: unknown): Facts {
  const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const meta = (o.meta ?? {}) as { lastUpdated?: unknown };
  return {
    resourceType: typeof o.resourceType === "string" ? o.resourceType : null,
    id: typeof o.id === "string" ? o.id : null,
    lastUpdated: typeof meta.lastUpdated === "string" ? meta.lastUpdated : null,
    bundleTotal: typeof o.total === "number" ? o.total : null,
    entries: Array.isArray(o.entry) ? o.entry.length : null,
  };
}

/**
 * Penampil respons Satu Sehat: status + waktu, tab Ringkasan (issue
 * OperationOutcome, ID resource, total Bundle) dan JSON berwarna. Mengisi
 * tinggi induknya (`h-full`).
 */
export default function ResponseViewer({
  response,
  className,
}: {
  response: ApiResponse;
  className?: string;
}) {
  const [tab, setTab] = useState("ringkasan");
  const json = useMemo(() => (response.data != null ? toPrettyJson(response.data) : ""), [response.data]);
  const issues = useMemo(() => readOutcomeIssues(response.data), [response.data]);
  const facts = useMemo(() => readFacts(response.data), [response.data]);
  const hasData = response.data != null && json !== "";
  const tone = response.status ? statusTone(response.status) : null;
  const StatusIcon = tone?.icon;

  return (
    <section
      aria-label="Respons"
      className={cn("flex h-full min-h-72 flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10", className)}
    >
      <header className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <h2 className="font-heading text-sm font-medium">Respons</h2>
        {response.status != null && tone && StatusIcon && !response.loading && (
          <Badge variant="outline" className={cn("border-current/20 tabular-nums", tone.className)}>
            <StatusIcon aria-hidden data-icon="inline-start" />
            {response.status}
            {STATUS_TEXT[response.status] && (
              <span className="font-normal opacity-80">{STATUS_TEXT[response.status]}</span>
            )}
          </Badge>
        )}
        {response.timeMs != null && !response.loading && (
          <Badge variant="outline" className="font-normal text-muted-foreground tabular-nums">
            <TimerIcon aria-hidden data-icon="inline-start" />
            {formatDuration(response.timeMs)}
          </Badge>
        )}
        {hasData && !response.loading && (
          <CopyButton value={json} label="Salin respons JSON" size="icon-xs" className="ml-auto" />
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-hidden" aria-live="polite" aria-busy={response.loading || undefined}>
        {response.loading ? (
          <div className="flex h-full items-center justify-center gap-2 p-6 text-sm text-muted-foreground">
            <Spinner />
            Mengirim permintaan…
          </div>
        ) : response.error && !hasData ? (
          <div className="p-4">
            <Alert variant="destructive">
              <CircleXIcon aria-hidden />
              <AlertTitle>Gagal mengirim permintaan</AlertTitle>
              <AlertDescription className="font-mono text-xs break-all">{response.error}</AlertDescription>
            </Alert>
          </div>
        ) : !hasData ? (
          <Empty className="h-full">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <InboxIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>Belum ada respons</EmptyTitle>
              <EmptyDescription>Kirim permintaan untuk melihat hasilnya di sini.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Tabs value={tab} onValueChange={setTab} className="h-full gap-0">
            <TabsList variant="line" aria-label="Tampilan respons" className="h-9 w-full justify-start border-b px-3">
              <TabsTrigger value="ringkasan" className="flex-none px-2 text-xs">
                Ringkasan
                {issues.length > 0 && (
                  <Badge variant="secondary" className="h-4 min-w-4 px-1 text-[10px] tabular-nums">
                    {issues.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="json" className="flex-none px-2 text-xs">
                JSON
              </TabsTrigger>
            </TabsList>
            <TabsContent value="ringkasan" className="min-h-0 overflow-y-auto p-4">
              <Summary facts={facts} issues={issues} ok={Boolean(response.status && response.status < 300)} />
            </TabsContent>
            <TabsContent value="json" className="min-h-0 overflow-hidden">
              <JsonView code={json} label="Respons JSON" className="h-full p-3" />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </section>
  );
}

function Summary({
  facts,
  issues,
  ok,
}: {
  facts: Facts;
  issues: ReturnType<typeof readOutcomeIssues>;
  ok: boolean;
}) {
  const isBundle = facts.resourceType === "Bundle";
  const rows: { label: string; value: string; copy?: boolean }[] = [];
  if (facts.resourceType) rows.push({ label: "Resource", value: facts.resourceType });
  if (facts.id && !isBundle) rows.push({ label: "ID resource", value: facts.id, copy: true });
  if (isBundle && facts.bundleTotal != null)
    rows.push({ label: "Total cocok", value: facts.bundleTotal.toLocaleString("id-ID") });
  if (isBundle && facts.entries != null)
    rows.push({ label: "Entri di halaman ini", value: facts.entries.toLocaleString("id-ID") });
  if (facts.lastUpdated) rows.push({ label: "Terakhir diperbarui", value: `${formatDateTime(facts.lastUpdated)} WITA` });

  return (
    <div className="space-y-4">
      {rows.length > 0 && (
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.label} className="min-w-0 space-y-0.5">
              <dt className="text-xs text-muted-foreground">{r.label}</dt>
              <dd className="flex items-center gap-1">
                <span className={cn("min-w-0 break-all", r.copy && "font-mono text-xs")}>{r.value}</span>
                {r.copy && <CopyButton value={r.value} label={`Salin ${r.label}`} size="icon-xs" />}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {issues.length > 0 ? (
        <section aria-label="Pesan dari Satu Sehat" className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">Pesan dari Satu Sehat</h3>
          <OutcomeIssueList issues={issues} />
        </section>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {ok ? "Permintaan berhasil." : "Respons tidak memuat ringkasan."} Lihat tab JSON untuk isi lengkap.
        </p>
      ) : null}
    </div>
  );
}
