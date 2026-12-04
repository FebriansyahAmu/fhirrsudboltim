"use client";

import { useMemo } from "react";
import { CircleCheckIcon, CircleXIcon, TimerIcon } from "lucide-react";
import type { DeliveryLog } from "@/app/lib/types/api";
import { CopyButton } from "@/app/components/common/CopyButton";
import { JsonView, toPrettyJson } from "@/app/components/common/JsonView";
import { MethodBadge } from "@/app/components/common/MethodBadge";
import { OutcomeIssueList } from "@/app/components/common/OutcomeIssueList";
import { formatDateTime, formatDuration, formatRelative } from "@/app/components/dashboard/format";
import { readOutcomeIssues } from "@/app/components/dashboard/issue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

interface DeliveryLogSheetProps {
  log: DeliveryLog | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** Detail satu kiriman dari riwayat: ringkasan, pesan Satu Sehat, payload & respons. */
export function DeliveryLogSheet({ log, open, onOpenChange, onCloseAutoFocus }: DeliveryLogSheetProps) {
  const issues = useMemo(() => (log ? readOutcomeIssues(log.response) : []), [log]);
  const responseJson = useMemo(() => (log ? toPrettyJson(log.response) : ""), [log]);
  const payloadJson = useMemo(
    () => (log && log.payload != null ? toPrettyJson(log.payload) : ""),
    [log],
  );
  const ok = log?.status === "success";
  const StatusIcon = ok ? CircleCheckIcon : CircleXIcon;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="w-full gap-0 sm:max-w-lg"
        // Fokus awal di panel (bukan tombol salin pertama → tooltip tak muncul sendiri).
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      >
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

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className={cn(
                    "border-current/20 tabular-nums",
                    ok ? "bg-success-muted text-success" : "bg-danger-muted text-destructive",
                  )}
                >
                  <StatusIcon aria-hidden data-icon="inline-start" />
                  {ok ? "Berhasil" : "Gagal"} · {log.statusCode || "tanpa kode"}
                </Badge>
                <Badge variant="outline" className="font-normal text-muted-foreground tabular-nums">
                  <TimerIcon aria-hidden data-icon="inline-start" />
                  {formatDuration(log.timeMs)}
                </Badge>
              </div>

              <dl className="grid gap-3 text-sm">
                <Fact label="Endpoint" value={log.endpoint} copy="Salin endpoint" />
                <Fact
                  label="ID resource"
                  value={log.resourceId ?? null}
                  copy="Salin ID resource"
                  empty="Belum ada ID (kiriman gagal atau tanpa ID)"
                />
              </dl>

              {issues.length > 0 && (
                <section aria-labelledby="log-issues" className="space-y-2">
                  <h3 id="log-issues" className="text-sm font-medium">
                    Pesan dari Satu Sehat
                  </h3>
                  <OutcomeIssueList issues={issues} />
                </section>
              )}

              <Tabs defaultValue="respons" className="gap-0 rounded-lg border">
                <div className="flex items-center gap-2 border-b pr-2">
                  <TabsList variant="line" aria-label="Isi kiriman" className="h-9 px-2">
                    <TabsTrigger value="respons" className="flex-none px-2 text-xs">
                      Respons
                    </TabsTrigger>
                    <TabsTrigger value="payload" className="flex-none px-2 text-xs" disabled={!payloadJson}>
                      Payload
                    </TabsTrigger>
                  </TabsList>
                </div>
                <TabsContent value="respons" className="relative">
                  <CopyButton
                    value={responseJson}
                    label="Salin respons JSON"
                    size="icon-xs"
                    className="absolute top-2 right-2 z-10 bg-card"
                  />
                  <JsonView code={responseJson} label="Respons JSON" className="max-h-96 p-3 pr-10" />
                </TabsContent>
                <TabsContent value="payload" className="relative">
                  {payloadJson && (
                    <>
                      <CopyButton
                        value={payloadJson}
                        label="Salin payload JSON"
                        size="icon-xs"
                        className="absolute top-2 right-2 z-10 bg-card"
                      />
                      <JsonView code={payloadJson} label="Payload JSON" className="max-h-96 p-3 pr-10" />
                    </>
                  )}
                </TabsContent>
              </Tabs>
            </div>

            <SheetFooter className="flex-row justify-end border-t">
              <SheetClose asChild>
                <Button variant="outline" size="sm">
                  Tutup
                </Button>
              </SheetClose>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Fact({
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
