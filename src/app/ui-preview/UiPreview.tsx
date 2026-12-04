"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ActivityIcon,
  CircleCheckIcon,
  ClockIcon,
  DatabaseIcon,
  EllipsisIcon,
  FileJsonIcon,
  InboxIcon,
  PaletteIcon,
  RefreshCwIcon,
  SendIcon,
  StickyNoteIcon,
  Trash2Icon,
  UserRoundXIcon,
  ZapIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { PageHeader } from "@/app/components/common/PageHeader";
import { StatCard } from "@/app/components/common/StatCard";
import { StatusBadge, type SyncStatus } from "@/app/components/common/StatusBadge";
import { MarkBadge, MARKS } from "@/app/components/common/MarkBadge";
import { CopyButton } from "@/app/components/common/CopyButton";
import { RecentActivityCard } from "@/app/components/dashboard/RecentActivityCard";
import { ModuleSection } from "@/app/components/dashboard/ModuleSection";
import { SplitBar } from "@/app/components/dashboard/SplitBar";
import { FHIR_MODULES, MODULE_GROUP_DESC } from "@/app/lib/constants/modules";
import type { RecentLog } from "@/app/lib/dal/fhir.dal";

/** Token warna + kontras terhitung (palet Tailwind v4, lihat globals.css). */
const SWATCHES: { name: string; bg: string; fg: string; ratio: string }[] = [
  { name: "primary", bg: "bg-primary", fg: "text-primary-foreground", ratio: "5,39" },
  { name: "accent", bg: "bg-accent", fg: "text-accent-foreground", ratio: "7,23" },
  { name: "muted", bg: "bg-muted", fg: "text-muted-foreground", ratio: "6,90" },
  { name: "success", bg: "bg-success-muted", fg: "text-success", ratio: "5,09" },
  { name: "warning", bg: "bg-warning-muted", fg: "text-warning", ratio: "4,87" },
  { name: "waiting", bg: "bg-waiting-muted", fg: "text-waiting", ratio: "4,93" },
  { name: "danger", bg: "bg-danger-muted", fg: "text-destructive", ratio: "5,88" },
  { name: "info", bg: "bg-info-muted", fg: "text-info", ratio: "5,49" },
  { name: "running", bg: "bg-running-muted", fg: "text-running", ratio: "6,64" },
];

const STATUSES: SyncStatus[] = [
  "sent",
  "ready",
  "pending",
  "waiting",
  "attempted",
  "queued",
  "sending",
  "failed",
];

/** Data tiruan untuk pratinjau dashboard (Fase 3). */
const MOCK_LOGS: RecentLog[] = [
  { id: "1", method: "POST", resource_type: "Encounter", status_code: 201, status: "success", time_ms: 412, sent_at: new Date("2026-12-04T02:10:00Z") },
  { id: "2", method: "POST", resource_type: "Observation", status_code: 400, status: "error", time_ms: 238, sent_at: new Date("2026-12-04T01:55:00Z") },
  { id: "3", method: "PUT", resource_type: "Condition", status_code: 200, status: "success", time_ms: 1240, sent_at: new Date("2026-12-03T23:40:00Z") },
  { id: "4", method: "GET", resource_type: "Practitioner", status_code: 200, status: "success", time_ms: 96, sent_at: new Date("2026-12-03T09:12:00Z") },
  { id: "5", method: "POST", resource_type: "QuestionnaireResponse", status_code: 201, status: "success", time_ms: 530, sent_at: new Date("2026-12-02T07:30:00Z") },
  { id: "6", method: "PATCH", resource_type: "Bundle", status_code: 422, status: "error", time_ms: 310, sent_at: new Date("2026-11-20T04:00:00Z") },
];

const ROWS = [
  { key: "2611030012", name: "Pasien contoh A", status: "sent" as const, id: "a1b2c3d4-…" },
  { key: "2611030013", name: "Pasien contoh B", status: "ready" as const, id: null },
  { key: "2611030014", name: "Pasien contoh C", status: "waiting" as const, id: null },
  { key: "2611030015", name: "Pasien contoh D", status: "failed" as const, id: null },
];

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-heading text-base/6 font-semibold">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export default function UiPreview() {
  const [hideNoted, setHideNoted] = useState(true);
  const [filter, setFilter] = useState("siap");

  return (
    <main className="mx-auto max-w-6xl space-y-10 px-4 py-6 md:px-6">
      <PageHeader
        icon={PaletteIcon}
        title="Pratinjau design system"
        description="Fondasi Fase 1: token warna, tipografi Geist, tombol kecil, badge status, dan pola dialog. Hanya tersedia di development."
        badge={<StatusBadge status="ready" label="Fase 1" />}
        actions={
          <>
            <Button variant="outline" onClick={() => toast("Contoh notifikasi ringan", { description: "Toast hanya untuk info non-kritis." })}>
              <RefreshCwIcon data-icon="inline-start" aria-hidden />
              Tampilkan toast
            </Button>
            <Button>
              <ZapIcon data-icon="inline-start" aria-hidden />
              Auto Kirim
            </Button>
          </>
        }
      />

      <Section title="Warna dan kontras" description="Proporsi 60/30/10: permukaan netral, struktur, aksen teal. Angka = rasio kontras teks terhadap latarnya.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {SWATCHES.map((s) => (
            <div key={s.name} className={`rounded-lg border border-current/15 px-3 py-2.5 ${s.bg} ${s.fg}`}>
              <div className="text-sm font-medium">{s.name}</div>
              <div className="font-mono text-xs tabular-nums">{s.ratio}:1</div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Tipografi" description="Geist Sans untuk teks, Geist Mono untuk ID dan JSON.">
        <Card>
          <CardContent className="space-y-2">
            <p className="font-heading text-xl/7 font-semibold">Judul halaman 20/28</p>
            <p className="font-heading text-base/6 font-semibold">Judul seksi 16/24</p>
            <p className="text-sm">Isi 14/20 — Sinkronisasi data SIMGOS ke Satu Sehat.</p>
            <p className="text-xs text-muted-foreground">Keterangan 12/16 — slate-600 di atas putih, 7,56:1.</p>
            <p className="font-mono text-xs">Encounter/ba4e09a0-6f2c-4d1e-9a3b-2c7d5e8f1a90</p>
          </CardContent>
        </Card>
      </Section>

      <Section title="Tombol" description="Ukuran nova: default 32 px (toolbar), sm 28 px (aksi baris), xs 24 px (chip). Di layar sentuh minimal 44 px.">
        <div className="flex flex-wrap items-center gap-2">
          <Button>
            <SendIcon data-icon="inline-start" aria-hidden />
            Kirim
          </Button>
          <Button variant="outline">Outline</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">
            <Trash2Icon data-icon="inline-start" aria-hidden />
            Hapus
          </Button>
          <Button variant="link">Tautan</Button>
          <Button disabled>
            <Spinner />
            Memproses
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline">
            <FileJsonIcon data-icon="inline-start" aria-hidden />
            Payload
          </Button>
          <Button size="xs" variant="secondary">xs</Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label="Lihat payload">
                <FileJsonIcon aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Lihat payload</TooltipContent>
          </Tooltip>
          <CopyButton value="ba4e09a0-6f2c-4d1e-9a3b-2c7d5e8f1a90" label="Salin ID" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon-sm" variant="outline" aria-label="Aksi lainnya">
                <EllipsisIcon aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>Alat data</DropdownMenuLabel>
              <DropdownMenuItem>
                <DatabaseIcon aria-hidden />
                Bangun Medication
              </DropdownMenuItem>
              <DropdownMenuItem>
                <StickyNoteIcon aria-hidden />
                Tambah catatan
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">
                <Trash2Icon aria-hidden />
                Hapus catatan
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <span className="text-sm text-muted-foreground">
            Cari modul <Kbd>Ctrl</Kbd> <Kbd>K</Kbd>
          </span>
        </div>
      </Section>

      <Section title="Badge status dan tanda catatan" description="Selalu ikon + teks + warna.">
        <div className="flex flex-wrap gap-2">
          {STATUSES.map((s) => (
            <StatusBadge key={s} status={s} />
          ))}
          <StatusBadge status="waiting" label="Menunggu Patient" />
        </div>
        <div className="flex flex-wrap gap-2">
          {MARKS.map((m, i) => (
            <MarkBadge key={m} mark={m} count={[191, 5245, 421, 4][i]} />
          ))}
        </div>
      </Section>

      <Section title="Kartu ringkasan">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Total" value={14461} icon={ActivityIcon} hint="Nov 2026" />
          <StatCard label="Terkirim" value={11896} icon={CircleCheckIcon} tone="success" />
          <StatCard label="Siap kirim" value={708} icon={SendIcon} tone="primary" active hint="Filter aktif" />
          <StatCard label="Menunggu" value={785} icon={UserRoundXIcon} tone="waiting" />
        </div>
      </Section>

      <Section title="Filter, form, dan progres">
        <Card>
          <CardHeader>
            <CardTitle>Filter sinkronisasi</CardTitle>
            <CardDescription>ToggleGroup untuk status, Switch untuk opsi.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={filter}
              onValueChange={(v) => v && setFilter(v)}
              aria-label="Filter status"
            >
              <ToggleGroupItem value="semua">Semua</ToggleGroupItem>
              <ToggleGroupItem value="siap">Siap</ToggleGroupItem>
              <ToggleGroupItem value="belum">Belum</ToggleGroupItem>
              <ToggleGroupItem value="terkirim">Terkirim</ToggleGroupItem>
            </ToggleGroup>
            <FieldGroup className="grid gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="pv-key">No. pendaftaran</FieldLabel>
                <Input id="pv-key" placeholder="2611030012" inputMode="numeric" />
                <FieldDescription>Pencarian awalan, alfanumerik.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="pv-jenis">Jenis</FieldLabel>
                <Select defaultValue="lab">
                  <SelectTrigger id="pv-jenis" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="lab">Laboratorium</SelectItem>
                    <SelectItem value="ttv">Tanda vital</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field orientation="horizontal">
                <Switch id="pv-hide" checked={hideNoted} onCheckedChange={setHideNoted} />
                <FieldLabel htmlFor="pv-hide">Sembunyikan bercatatan</FieldLabel>
              </Field>
              <Field orientation="horizontal">
                <Checkbox id="pv-perf" defaultChecked />
                <FieldLabel htmlFor="pv-perf">Performer default (2026+)</FieldLabel>
              </Field>
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="pv-note">Catatan</FieldLabel>
                <Textarea id="pv-note" placeholder="Tulis tindak lanjut…" />
              </Field>
            </FieldGroup>
            <Separator />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">Auto Kirim</span>
                <span className="text-muted-foreground tabular-nums">37 / 100 · jeda 50 dtk</span>
              </div>
              <Progress value={37} aria-label="Progres batch Auto Kirim" />
            </div>
          </CardContent>
        </Card>
      </Section>

      <Section title="Tabel" description="Region bergulir yang bisa difokus keyboard.">
        <Card className="py-0">
          <div role="region" aria-label="Contoh tabel sinkronisasi" tabIndex={0} className="rounded-xl focus-visible:ring-2 focus-visible:ring-ring/80">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>No. pendaftaran</TableHead>
                  <TableHead>Pasien</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ROWS.map((r) => (
                  <TableRow key={r.key}>
                    <TableCell className="font-mono text-xs">{r.key}</TableCell>
                    <TableCell>{r.name}</TableCell>
                    <TableCell>
                      <StatusBadge status={r.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost">
                        <FileJsonIcon data-icon="inline-start" aria-hidden />
                        Payload
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      </Section>

      <Section title="Dialog" description="Dialog baca bisa ditutup klik di luar; konfirmasi tulis memakai AlertDialog dengan fokus awal di Batal.">
        <Tabs defaultValue="dialog">
          <TabsList>
            <TabsTrigger value="dialog">Dialog</TabsTrigger>
            <TabsTrigger value="empty">Data kosong</TabsTrigger>
          </TabsList>
          <TabsContent value="dialog" className="flex flex-wrap gap-2 pt-2">
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">
                  <FileJsonIcon data-icon="inline-start" aria-hidden />
                  Lihat payload
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                  <DialogTitle>Payload Encounter</DialogTitle>
                  <DialogDescription>Dirakit dari baris staging SIMGOS (read-only).</DialogDescription>
                </DialogHeader>
                <pre className="max-h-64 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs">
                  {JSON.stringify({ resourceType: "Encounter", status: "finished", class: { code: "AMB" } }, null, 2)}
                </pre>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="outline">Tutup</Button>
                  </DialogClose>
                  <Button>
                    <SendIcon data-icon="inline-start" aria-hidden />
                    Kirim
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive">
                  <DatabaseIcon data-icon="inline-start" aria-hidden />
                  Sesuaikan SIMGOS
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Tulis ke SIMGOS?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Aksi ini mengubah 1 baris staging. Uji 1 baris dulu, cek hasilnya, lalu jalankan sisanya.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Batal</AlertDialogCancel>
                  <AlertDialogAction>Ya, uji 1 baris</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </TabsContent>
          <TabsContent value="empty" className="pt-2">
            <Card>
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <InboxIcon aria-hidden />
                  </EmptyMedia>
                  <EmptyTitle>Tidak ada baris siap kirim</EmptyTitle>
                  <EmptyDescription>
                    Ubah rentang tanggal atau matikan &quot;Sembunyikan bercatatan&quot;.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </Card>
          </TabsContent>
        </Tabs>
      </Section>

      <Section title="Dashboard" description="Fase 3: bar proporsi, aktivitas terakhir (bertumpuk saat kartu < 36rem), dan kartu modul. Data tiruan.">
        <div className="@container/dash space-y-6">
          <div className="grid gap-3 @xl/dash:grid-cols-2">
            <StatCard
              label="Total kiriman"
              value={48213}
              icon={SendIcon}
              tone="primary"
              hint={
                <div className="space-y-2">
                  <SplitBar success={47310} failed={903} total={48213} />
                  <p>Terakhir 5 menit yang lalu</p>
                </div>
              }
            />
          </div>
          <RecentActivityCard logs={MOCK_LOGS} avgResponseMs={412} lastActivityAt={MOCK_LOGS[0].sent_at} />
          <RecentActivityCard logs={[]} avgResponseMs={null} lastActivityAt={null} />
          <ModuleSection
            id="pratinjau-prasyarat"
            title="Prasyarat"
            description={MODULE_GROUP_DESC["Resources - Prerequisites"]}
            modules={FHIR_MODULES.filter((m) => m.group === "Resources - Prerequisites" || m.name === "AllergyIntolerance")}
            headingLevel="h3"
          />
        </div>
      </Section>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ClockIcon aria-hidden className="size-3.5" />
        Halaman ini tidak tersedia di build production.
      </p>
    </main>
  );
}
