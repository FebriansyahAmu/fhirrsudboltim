import Link from "next/link";
import {
  ChartColumnIncreasingIcon,
  CircleCheckIcon,
  CircleXIcon,
  InboxIcon,
} from "lucide-react";
import { FHIR_MODULES } from "@/app/lib/constants/modules";
import type { RecentLog } from "@/app/lib/dal/fhir.dal";
import { MethodBadge } from "@/app/components/common/MethodBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  formatDateTime,
  formatDuration,
  formatRelative,
} from "./format";

const MODULE_BY_RESOURCE = new Map(FHIR_MODULES.map((m) => [m.name, m]));

// Saat kontainer kartu < 36rem, tabel berubah menjadi daftar bertumpuk:
//   baris 1: resource ................ status
//   baris 2: metode · respons · waktu
// Kepala kolom disembunyikan, jadi tiap sel menyisipkan labelnya lewat
// ::before yang hanya terbaca pembaca layar.
const STACK = {
  table: "@max-xl/aktivitas:block",
  head: "@max-xl/aktivitas:hidden",
  body: "@max-xl/aktivitas:block",
  row: "@max-xl/aktivitas:grid @max-xl/aktivitas:grid-cols-[auto_auto_1fr_auto] @max-xl/aktivitas:items-center @max-xl/aktivitas:gap-x-3 @max-xl/aktivitas:gap-y-1.5 @max-xl/aktivitas:px-4 @max-xl/aktivitas:py-3",
  cell: "@max-xl/aktivitas:block @max-xl/aktivitas:p-0",
  resource: "@max-xl/aktivitas:col-span-3 @max-xl/aktivitas:h-auto @max-xl/aktivitas:min-w-0",
  status: "@max-xl/aktivitas:col-start-4 @max-xl/aktivitas:row-start-1 @max-xl/aktivitas:justify-self-end",
} as const;

// Padding tepi eksplisit (bukan first:/last:) agar p-0 mode bertumpuk menang.
const EDGE_START = "pl-4";
const EDGE_END = "pr-4";

interface RecentActivityCardProps {
  logs: RecentLog[];
  avgResponseMs: number | null;
  lastActivityAt: Date | null;
}

export function RecentActivityCard({
  logs,
  avgResponseMs,
  lastActivityAt,
}: RecentActivityCardProps) {
  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="border-b">
        <CardTitle>
          <h2 id="aktivitas-terakhir">Aktivitas terakhir</h2>
        </CardTitle>
        <CardDescription className="text-pretty">
          {logs.length > 0 ? (
            <>
              {logs.length} kiriman terbaru dari akun Anda
              {avgResponseMs !== null && (
                <> · rata-rata respons {formatDuration(avgResponseMs)}</>
              )}
              {lastActivityAt && (
                <span className="sr-only">
                  . Terakhir dikirim {formatDateTime(lastActivityAt)}
                </span>
              )}
            </>
          ) : (
            "Riwayat kiriman dari akun Anda"
          )}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/analytics">
              <ChartColumnIncreasingIcon aria-hidden data-icon="inline-start" />
              Lihat tren
            </Link>
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="@container/aktivitas px-0">
        {logs.length === 0 ? (
          <Empty className="py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <InboxIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>Belum ada kiriman</EmptyTitle>
              <EmptyDescription>
                Kiriman ke Satu Sehat dari akun Anda akan tampil di sini.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="outline" size="sm" asChild>
                <Link href="/ihs/patient">Buka Monitor SIMGOS</Link>
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <Table aria-labelledby="aktivitas-terakhir" className={STACK.table}>
            <TableHeader className={cn("bg-muted/40", STACK.head)}>
              <TableRow className="hover:bg-transparent">
                <TableHead scope="col" className={cn(EDGE_START, "text-xs text-muted-foreground")}>
                  Resource
                </TableHead>
                <TableHead scope="col" className="text-xs text-muted-foreground">
                  Metode
                </TableHead>
                <TableHead scope="col" className="text-xs text-muted-foreground">
                  Status
                </TableHead>
                <TableHead scope="col" className="text-right text-xs text-muted-foreground">
                  Respons
                </TableHead>
                <TableHead scope="col" className={cn(EDGE_END, "text-right text-xs text-muted-foreground")}>
                  Waktu
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className={STACK.body}>
              {logs.map((log) => {
                const ok = log.status_code >= 200 && log.status_code < 300;
                const mod = MODULE_BY_RESOURCE.get(log.resource_type);
                const StatusIcon = ok ? CircleCheckIcon : CircleXIcon;
                return (
                  <TableRow key={log.id} className={STACK.row}>
                    <TableHead
                      scope="row"
                      className={cn(EDGE_START, "h-11 font-normal", STACK.cell, STACK.resource)}
                    >
                      {mod ? (
                        <Link
                          href={mod.path}
                          className="inline-flex max-w-full items-center gap-2 rounded-sm font-medium underline-offset-4 outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring/80"
                        >
                          <mod.icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                          <span className="truncate">{log.resource_type}</span>
                        </Link>
                      ) : (
                        <span className="font-medium">{log.resource_type}</span>
                      )}
                    </TableHead>
                    <TableCell
                      className={cn(
                        STACK.cell,
                        "@max-xl/aktivitas:before:sr-only @max-xl/aktivitas:before:content-['Metode:_']",
                      )}
                    >
                      <MethodBadge method={log.method} />
                    </TableCell>
                    <TableCell className={cn(STACK.cell, STACK.status)}>
                      <Badge
                        variant="outline"
                        className={cn(
                          "border-current/20 tabular-nums",
                          ok
                            ? "bg-success-muted text-success"
                            : "bg-danger-muted text-destructive",
                        )}
                      >
                        <StatusIcon aria-hidden data-icon="inline-start" />
                        <span className="sr-only">{ok ? "Berhasil" : "Gagal"}, kode </span>
                        {log.status_code}
                      </Badge>
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-mono text-xs text-muted-foreground tabular-nums",
                        STACK.cell,
                        "@max-xl/aktivitas:text-left @max-xl/aktivitas:before:sr-only @max-xl/aktivitas:before:content-['Respons:_']",
                      )}
                    >
                      {formatDuration(log.time_ms)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        EDGE_END,
                        "text-right text-xs text-muted-foreground",
                        STACK.cell,
                        "@max-xl/aktivitas:text-left @max-xl/aktivitas:before:sr-only @max-xl/aktivitas:before:content-['Dikirim:_']",
                      )}
                    >
                      <time
                        dateTime={log.sent_at.toISOString()}
                        title={formatDateTime(log.sent_at)}
                      >
                        {formatRelative(log.sent_at)}
                      </time>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
