"use client";

import { useState } from "react";
import { CircleCheckIcon, CircleXIcon, InboxIcon } from "lucide-react";
import { MethodBadge } from "@/app/components/common/MethodBadge";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { formatDateTime, formatDuration, formatRelative } from "./format";
import { LogDetailSheet } from "./LogDetailSheet";
import { MODULE_BY_RESOURCE } from "./lookup";
import type { ActivityRow } from "./types";

// Saat kartu < 36rem, tabel menjadi daftar bertumpuk:
//   baris 1: resource (+ pesan gagal) ........ status
//   baris 2: metode · respons · waktu
// Kepala kolom disembunyikan; label disisipkan lewat ::before khusus pembaca layar.
const STACK = {
  table: "@max-xl/aktivitas:block",
  head: "@max-xl/aktivitas:hidden",
  body: "@max-xl/aktivitas:block",
  row: "@max-xl/aktivitas:grid @max-xl/aktivitas:grid-cols-[auto_auto_1fr_auto] @max-xl/aktivitas:items-center @max-xl/aktivitas:gap-x-3 @max-xl/aktivitas:gap-y-1.5 @max-xl/aktivitas:px-4 @max-xl/aktivitas:py-3",
  cell: "@max-xl/aktivitas:block @max-xl/aktivitas:p-0",
  resource: "@max-xl/aktivitas:col-span-3 @max-xl/aktivitas:w-auto @max-xl/aktivitas:max-w-none @max-xl/aktivitas:min-w-0",
  status: "@max-xl/aktivitas:col-start-4 @max-xl/aktivitas:row-start-1 @max-xl/aktivitas:self-start @max-xl/aktivitas:justify-self-end",
} as const;

type Filter = "semua" | "gagal";

interface RecentActivityProps {
  activity: ActivityRow[];
  avgMs: number | null;
}

export function RecentActivity({ activity, avgMs }: RecentActivityProps) {
  const [selected, setSelected] = useState<ActivityRow | null>(null);
  const [open, setOpen] = useState(false);
  const failed = activity.filter((a) => !a.ok);

  function show(row: ActivityRow) {
    setSelected(row);
    setOpen(true);
  }

  return (
    <Card className="gap-0 pb-0">
      <Tabs defaultValue="semua" className="gap-0">
        <CardHeader className="border-b">
          <CardTitle>
            <h2 id="aktivitas-terakhir">Aktivitas terakhir</h2>
          </CardTitle>
          <CardDescription className="col-start-1 text-pretty">
            {activity.length > 0 ? (
              <>
                {activity.length} kiriman terbaru pada periode ini
                {avgMs !== null && <> · rata-rata respons {formatDuration(avgMs)}</>}
                . Pilih baris untuk detail.
              </>
            ) : (
              "Kiriman terbaru pada periode ini"
            )}
          </CardDescription>
          {/* Header sempit (< 28rem): tab turun ke baris sendiri agar deskripsi tidak terjepit. */}
          <CardAction className="@max-md/card-header:col-start-1 @max-md/card-header:row-span-1 @max-md/card-header:row-start-3 @max-md/card-header:mt-2 @max-md/card-header:justify-self-start">
            <TabsList aria-label="Saring aktivitas">
              <TabsTrigger value="semua">
                Semua
                <Badge variant="secondary" className="h-4 px-1.5 tabular-nums">
                  {activity.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="gagal">
                Gagal
                <Badge
                  variant="secondary"
                  className={cn("h-4 px-1.5 tabular-nums", failed.length > 0 && "bg-danger-muted text-destructive")}
                >
                  {failed.length}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </CardAction>
        </CardHeader>

        <CardContent className="@container/aktivitas px-0">
          {(["semua", "gagal"] as Filter[]).map((f) => {
            const rows = f === "semua" ? activity : failed;
            return (
              <TabsContent key={f} value={f}>
                {rows.length === 0 ? (
                  <Empty className="py-10">
                    <EmptyHeader>
                      <EmptyMedia variant="icon" className={cn(f === "gagal" && "bg-success-muted text-success")}>
                        {f === "gagal" ? <CircleCheckIcon aria-hidden /> : <InboxIcon aria-hidden />}
                      </EmptyMedia>
                      <EmptyTitle>{f === "gagal" ? "Tidak ada kiriman gagal" : "Belum ada kiriman"}</EmptyTitle>
                      <EmptyDescription>
                        {f === "gagal"
                          ? "Kiriman terbaru pada periode ini semuanya berhasil."
                          : "Kiriman ke Satu Sehat pada periode ini akan tampil di sini."}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <ActivityTable rows={rows} onShow={show} />
                )}
              </TabsContent>
            );
          })}
        </CardContent>
      </Tabs>

      <LogDetailSheet key={selected?.id ?? "kosong"} log={selected} open={open} onOpenChange={setOpen} />
    </Card>
  );
}

function ActivityTable({ rows, onShow }: { rows: ActivityRow[]; onShow: (row: ActivityRow) => void }) {
  return (
    <Table aria-labelledby="aktivitas-terakhir" className={STACK.table}>
      <TableHeader className={cn("bg-muted/40", STACK.head)}>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col" className="pl-4 text-xs text-muted-foreground">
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
          <TableHead scope="col" className="pr-4 text-right text-xs text-muted-foreground">
            Waktu
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className={STACK.body}>
        {rows.map((row) => {
          const mod = MODULE_BY_RESOURCE.get(row.resourceType);
          const Icon = mod?.icon;
          const StatusIcon = row.ok ? CircleCheckIcon : CircleXIcon;
          return (
            <TableRow
              key={row.id}
              // Klik di mana saja pada baris (pointer); keyboard memakai tombol di sel pertama.
              onClick={() => onShow(row)}
              className={cn("cursor-pointer has-[button:focus-visible]:bg-muted/50", STACK.row)}
            >
              <TableHead
                scope="row"
                // w-full + max-w-0: kolom ini mengambil sisa lebar & isinya terpotong rapi.
                className={cn("h-auto w-full max-w-0 py-2.5 pl-4 font-normal whitespace-normal", STACK.cell, STACK.resource)}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onShow(row);
                  }}
                  className="inline-flex max-w-full items-center gap-2 rounded-sm text-left font-medium underline-offset-4 outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring/80"
                >
                  {Icon && <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
                  <span className="truncate">
                    <span className="sr-only">Detail kiriman </span>
                    {row.resourceType}
                  </span>
                </button>
                {row.message && (
                  <p className="mt-0.5 truncate pl-6 text-xs text-muted-foreground" title={row.message}>
                    {row.message}
                  </p>
                )}
              </TableHead>
              <TableCell
                className={cn(
                  STACK.cell,
                  "@max-xl/aktivitas:before:sr-only @max-xl/aktivitas:before:content-['Metode:_']",
                )}
              >
                <MethodBadge method={row.method} />
              </TableCell>
              <TableCell className={cn(STACK.cell, STACK.status)}>
                <Badge
                  variant="outline"
                  className={cn(
                    "border-current/20 tabular-nums",
                    row.ok ? "bg-success-muted text-success" : "bg-danger-muted text-destructive",
                  )}
                >
                  <StatusIcon aria-hidden data-icon="inline-start" />
                  <span className="sr-only">{row.ok ? "Berhasil" : "Gagal"}, kode </span>
                  {row.statusCode}
                </Badge>
              </TableCell>
              <TableCell
                className={cn(
                  "text-right font-mono text-xs text-muted-foreground tabular-nums",
                  STACK.cell,
                  "@max-xl/aktivitas:text-left @max-xl/aktivitas:before:sr-only @max-xl/aktivitas:before:content-['Respons:_']",
                )}
              >
                {formatDuration(row.timeMs)}
              </TableCell>
              <TableCell
                className={cn(
                  "pr-4 text-right text-xs text-muted-foreground",
                  STACK.cell,
                  "@max-xl/aktivitas:text-left @max-xl/aktivitas:before:sr-only @max-xl/aktivitas:before:content-['Dikirim:_']",
                )}
              >
                <time
                  dateTime={row.sentAt}
                  title={`${formatDateTime(row.sentAt)} WITA`}
                  // Waktu relatif bisa bergeser satu menit antara render server & klien.
                  suppressHydrationWarning
                >
                  {formatRelative(row.sentAt)}
                </time>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

