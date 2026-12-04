"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, ChevronDownIcon, CircleCheckIcon, CircleXIcon } from "lucide-react";
import { CopyButton } from "@/app/components/common/CopyButton";
import { MethodBadge } from "@/app/components/common/MethodBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatDateTime, formatDuration, formatRelative } from "./format";
import { readOutcomeIssues, type OutcomeIssue } from "./issue";
import { MODULE_BY_RESOURCE } from "./lookup";
import type { ActivityRow } from "./types";

type Detail =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; issues: OutcomeIssue[]; json: string };

interface LogDetailSheetProps {
  log: ActivityRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Panel detail satu kiriman: ringkasan, pesan Satu Sehat, respons JSON.
 * Induk memberi `key={log.id}`, jadi state detail mulai bersih untuk tiap log
 * dan respons yang sudah dimuat tidak diambil ulang saat panel dibuka lagi.
 */
export function LogDetailSheet({ log, open, onOpenChange }: LogDetailSheetProps) {
  const [detail, setDetail] = useState<Detail>({ status: "loading" });
  const logId = log?.id;
  const loaded = detail.status === "ready";

  useEffect(() => {
    if (!open || !logId || loaded) return;
    const ctrl = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/logs/${logId}`, { signal: ctrl.signal, cache: "no-store" });
        const body = (await res.json().catch(() => null)) as { response?: unknown; error?: string } | null;
        if (!res.ok || !body) throw new Error(body?.error ?? `HTTP ${res.status}`);
        setDetail({
          status: "ready",
          issues: readOutcomeIssues(body.response),
          json: JSON.stringify(body.response, null, 2),
        });
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setDetail({ status: "error", message: e instanceof Error ? e.message : "Gagal memuat" });
      }
    })();
    return () => ctrl.abort();
  }, [open, logId, loaded]);

  const mod = log ? MODULE_BY_RESOURCE.get(log.resourceType) : undefined;
  const StatusIcon = log?.ok ? CircleCheckIcon : CircleXIcon;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        {log && (
          <>
            <SheetHeader className="border-b">
              <SheetTitle className="flex items-center gap-2">
                <MethodBadge method={log.method} />
                {log.resourceType}
              </SheetTitle>
              <SheetDescription>
                {formatDateTime(log.sentAt)} WITA · {formatRelative(log.sentAt)}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-5 overflow-y-auto p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className={cn(
                    "border-current/20 tabular-nums",
                    log.ok ? "bg-success-muted text-success" : "bg-danger-muted text-destructive",
                  )}
                >
                  <StatusIcon aria-hidden data-icon="inline-start" />
                  {log.ok ? "Berhasil" : "Gagal"} · {log.statusCode}
                </Badge>
                <Badge variant="outline" className="text-muted-foreground tabular-nums">
                  {formatDuration(log.timeMs)}
                </Badge>
              </div>

              <dl className="grid gap-3 text-sm">
                <Field label="Endpoint" value={log.endpoint} copy="Salin endpoint" />
                <Field
                  label="ID resource"
                  value={log.resourceId}
                  copy="Salin ID resource"
                  empty="Belum ada ID (kiriman gagal atau tanpa ID)"
                />
              </dl>

              {!log.ok && (
                <section aria-labelledby="pesan-satu-sehat" className="space-y-2">
                  <h3 id="pesan-satu-sehat" className="text-sm font-medium">
                    Pesan dari Satu Sehat
                  </h3>
                  <Issues detail={detail} fallback={log} />
                </section>
              )}

              <Collapsible className="rounded-lg border">
                <CollapsibleTrigger className="group/json flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium outline-hidden hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/80">
                  Respons JSON
                  <ChevronDownIcon
                    aria-hidden
                    className="size-4 text-muted-foreground transition-transform group-data-[state=open]/json:rotate-180 motion-reduce:transition-none"
                  />
                </CollapsibleTrigger>
                <CollapsibleContent className="border-t">
                  {detail.status === "ready" ? (
                    <div className="relative">
                      <CopyButton
                        value={detail.json}
                        label="Salin respons JSON"
                        size="icon-xs"
                        className="absolute top-2 right-2"
                      />
                      <pre
                        tabIndex={0}
                        aria-label="Respons JSON"
                        className="max-h-80 overflow-auto p-3 pr-10 font-mono text-xs/5 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/80 focus-visible:ring-inset"
                      >
                        {detail.json}
                      </pre>
                    </div>
                  ) : detail.status === "error" ? (
                    <p className="p-3 text-xs text-destructive">{detail.message}</p>
                  ) : (
                    <div className="space-y-2 p-3">
                      <Skeleton className="h-3 w-3/4" />
                      <Skeleton className="h-3 w-1/2" />
                      <Skeleton className="h-3 w-2/3" />
                    </div>
                  )}
                </CollapsibleContent>
              </Collapsible>
            </div>

            <SheetFooter className="flex-row justify-end border-t">
              <SheetClose asChild>
                <Button variant="outline" size="sm">
                  Tutup
                </Button>
              </SheetClose>
              {mod && (
                <Button size="sm" asChild>
                  <Link href={mod.path}>
                    Buka {mod.name}
                    <ArrowRightIcon aria-hidden data-icon="inline-end" />
                  </Link>
                </Button>
              )}
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Field({
  label,
  value,
  copy,
  empty = "—",
}: {
  label: string;
  value: string | null;
  copy: string;
  empty?: string;
}) {
  return (
    <div className="space-y-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex items-start gap-1">
        {value ? (
          <>
            <span className="min-w-0 flex-1 font-mono text-xs/5 break-all">{value}</span>
            <CopyButton value={value} label={copy} size="icon-xs" />
          </>
        ) : (
          <span className="text-xs text-muted-foreground">{empty}</span>
        )}
      </dd>
    </div>
  );
}

function Issues({ detail, fallback }: { detail: Detail; fallback: ActivityRow }) {
  // Ringkasan dari daftar sudah ada sebelum detail termuat.
  if (detail.status !== "ready") {
    return fallback.message ? (
      <ol role="list">
        <IssueItem
          issue={{ severity: "error", code: null, message: fallback.message, rule: fallback.rule, expression: [] }}
        />
      </ol>
    ) : detail.status === "error" ? (
      <p className="text-xs text-destructive">{detail.message}</p>
    ) : (
      <Skeleton className="h-12 w-full" />
    );
  }
  if (detail.issues.length === 0) {
    return <p className="text-xs text-muted-foreground">Respons tidak memuat OperationOutcome.</p>;
  }
  return (
    <ol role="list" className="space-y-2">
      {detail.issues.map((issue, i) => (
        <IssueItem key={i} issue={issue} />
      ))}
    </ol>
  );
}

function IssueItem({ issue }: { issue: OutcomeIssue }) {
  return (
    <li className="space-y-1.5 rounded-lg border border-destructive/20 bg-danger-muted/60 p-3">
      <p className="text-sm/5 text-pretty">{issue.message ?? "Tanpa pesan"}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {issue.severity && (
          <Badge variant="outline" className="border-current/20 text-destructive">
            {issue.severity}
          </Badge>
        )}
        {issue.code && (
          <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">
            {issue.code}
          </Badge>
        )}
        {issue.rule && (
          <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">
            Aturan {issue.rule}
          </Badge>
        )}
      </div>
      {issue.expression.length > 0 && (
        <p className="font-mono text-xs break-all text-muted-foreground">{issue.expression.join(", ")}</p>
      )}
    </li>
  );
}
