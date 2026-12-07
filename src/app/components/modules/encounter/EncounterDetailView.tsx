"use client";

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import Link from "next/link";
import {
  ActivityIcon,
  AppleIcon,
  ArrowLeftIcon,
  BedDoubleIcon,
  BrainIcon,
  CalendarCheckIcon,
  CalendarClockIcon,
  CalendarDaysIcon,
  CalendarRangeIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  CircleCheckIcon,
  ClipboardListIcon,
  ClipboardPenIcon,
  ClockIcon,
  FileChartColumnIcon,
  FileCheckIcon,
  FileIcon,
  FileTextIcon,
  FlaskConicalIcon,
  FrownIcon,
  HashIcon,
  HeartPulseIcon,
  HistoryIcon,
  HospitalIcon,
  LayersIcon,
  ListChecksIcon,
  MessageSquareTextIcon,
  MessagesSquareIcon,
  MicroscopeIcon,
  NotebookPenIcon,
  PackageIcon,
  PillIcon,
  RefreshCwIcon,
  RulerIcon,
  ScanIcon,
  SearchIcon,
  SearchXIcon,
  SendIcon,
  ShieldAlertIcon,
  StethoscopeIcon,
  SyringeIcon,
  TestTubeIcon,
  TriangleAlertIcon,
  UserRoundIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Toggle } from "@/components/ui/toggle";
import { CopyButton } from "@/app/components/common/CopyButton";
import { StatusBadge } from "@/app/components/common/StatusBadge";
import { SCROLL_ROW } from "@/app/components/common/scroll-row";
import { cn } from "@/lib/utils";
import { EncounterClassBadge, EncounterStatusBadge } from "./EncounterChips";
import { classMeta } from "./encounter-options";

// ── Tipe respons (selaras dengan lib/ihs/encounter-detail.ts) ──────────────
interface DetailMeta {
  label: string;
  value: string;
  type?: string;
}
interface DetailItem {
  sent: boolean;
  satuSehatId: string | null;
  primary: string | null;
  meta: DetailMeta[];
}
interface DetailGroup {
  key: string;
  label: string;
  family: string;
  resourceType: string;
  icon: string;
  total: number;
  sent: number;
  truncated: boolean;
  items: DetailItem[];
}
interface EncounterHead {
  refId: string;
  found: boolean;
  sent: boolean;
  satuSehatId: string | null;
  status: string | null;
  className: string | null;
  classCode: string | null;
  start: string | null;
  end: string | null;
  patient: string | null;
  patientRef: string | null;
}
interface EncounterDetail {
  encounter: EncounterHead;
  groups: DetailGroup[];
}

type LoadError = { status: number; message: string };

// ── Ikon: kunci kebab dari server → komponen Lucide ────────────────────────
const GROUP_ICON: Record<string, LucideIcon> = {
  stethoscope: StethoscopeIcon,
  brain: BrainIcon,
  "message-square-text": MessageSquareTextIcon,
  "notebook-pen": NotebookPenIcon,
  history: HistoryIcon,
  microscope: MicroscopeIcon,
  "shield-alert": ShieldAlertIcon,
  activity: ActivityIcon,
  "triangle-alert": TriangleAlertIcon,
  ruler: RulerIcon,
  frown: FrownIcon,
  apple: AppleIcon,
  "messages-square": MessagesSquareIcon,
  "heart-pulse": HeartPulseIcon,
  syringe: SyringeIcon,
  pill: PillIcon,
  package: PackageIcon,
  "clipboard-list": ClipboardListIcon,
  "clipboard-pen": ClipboardPenIcon,
  "calendar-clock": CalendarClockIcon,
  "bed-double": BedDoubleIcon,
  "test-tube": TestTubeIcon,
  scan: ScanIcon,
  "calendar-check": CalendarCheckIcon,
  "calendar-days": CalendarDaysIcon,
  "file-text": FileTextIcon,
  "file-check": FileCheckIcon,
  "list-checks": ListChecksIcon,
  "file-chart-column": FileChartColumnIcon,
};

const FAMILY_ICON: Record<string, LucideIcon> = {
  "Kondisi & Diagnosis": StethoscopeIcon,
  Observasi: ActivityIcon,
  "Tindakan & Obat": PillIcon,
  "Permintaan Layanan & Lab": FlaskConicalIcon,
  Radiologi: ScanIcon,
  "Rencana Perawatan": CalendarCheckIcon,
  "Dokumen & Laporan": FileTextIcon,
};

// Status FHIR di meta item → nada. Sengaja sedikit: hanya "beres" (hijau) dan
// "salah input" (merah); sisanya netral agar kartu tidak ramai warna.
const OK_STATUS = new Set([
  "final",
  "completed",
  "active",
  "finished",
  "confirmed",
  "fulfilled",
  "available",
  "amended",
]);
const BAD_STATUS = new Set(["entered-in-error", "refuted"]);
const codeTone = (v: string) => {
  const s = v.trim().toLowerCase();
  if (OK_STATUS.has(s)) return "bg-success-muted text-success";
  if (BAD_STATUS.has(s)) return "bg-danger-muted text-destructive";
  return null;
};

const ITEM_CAP = 5; // item tampil per kartu sebelum "Tampilkan N lainnya"
const nf = new Intl.NumberFormat("id-ID");
const fmt = (n: number) => nf.format(n);
const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

function itemMatches(it: DetailItem, q: string): boolean {
  if (!q) return true;
  const hay = [it.primary ?? "", it.satuSehatId ?? "", ...it.meta.map((m) => `${m.label} ${m.value}`)]
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

/** Sorot kata kunci di teks (tanpa regex → aman untuk karakter khusus). */
function Hl({ text, q }: { text: string; q: string }) {
  if (!q) return text;
  const lower = text.toLowerCase();
  const parts: ReactNode[] = [];
  let i = 0;
  for (let j = lower.indexOf(q); j >= 0; j = lower.indexOf(q, i)) {
    if (j > i) parts.push(text.slice(i, j));
    parts.push(
      <mark key={j} className="rounded-xs bg-warning-muted text-foreground">
        {text.slice(j, j + q.length)}
      </mark>,
    );
    i = j + q.length;
  }
  if (parts.length === 0) return text;
  parts.push(text.slice(i));
  return <>{parts}</>;
}

// ── Scroll-spy ───────────────────────────────────────────────────────────────
// Bawaan: `scroll-target-group: auto` pada <nav> + `:target-current` (Chrome/Edge
// 140+). Cadangan: IntersectionObserver garis tengah viewport → kelas
// `.target-current`. Gaya keduanya disatukan lewat `:is()` — selektor yang
// tidak dikenal di dalam `:is()` diabaikan, bukan membatalkan seluruh aturan.
// Kelas ditulis utuh (bukan dirakit) agar terbaca pemindai Tailwind.
const NAV_LINK = cn(
  "relative flex shrink-0 items-center gap-2 rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap text-muted-foreground outline-none transition-colors",
  "hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/80",
  // Layar sempit: sub-menu bergaris bawah.
  "after:pointer-events-none after:absolute after:inset-x-2.5 after:-bottom-1 after:h-0.5 after:rounded-full after:bg-transparent",
  "[&:is(:target-current,.target-current)]:font-medium [&:is(:target-current,.target-current)]:text-foreground [&:is(:target-current,.target-current)]:after:bg-primary",
  // Rel lebar: sorotan latar + bilah kiri (bukan warna saja).
  "@4xl/page:hover:bg-muted @4xl/page:after:inset-x-auto @4xl/page:after:inset-y-1.5 @4xl/page:after:bottom-auto @4xl/page:after:left-0 @4xl/page:after:h-auto @4xl/page:after:w-0.5",
  "@4xl/page:[&:is(:target-current,.target-current)]:bg-accent @4xl/page:[&:is(:target-current,.target-current)]:text-accent-foreground",
);

type SpyMode = "native" | "fallback" | null;

function useScrollSpy(navRef: RefObject<HTMLElement | null>, ids: string[]) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mode, setMode] = useState<SpyMode>(null);
  const idsKey = ids.join("|");

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || ids.length === 0) return;
    const native = CSS.supports("scroll-target-group", "auto");
    setMode(native ? "native" : "fallback");

    if (native) {
      // :target-current mengurus tampilan; aria-current disinkronkan saat gulir
      // berhenti. Target aktif baru diperbarui pada frame render berikutnya →
      // baca setelah dua frame agar tidak tertinggal satu bagian.
      let frame = 0;
      const sync = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            const cur = nav.querySelector<HTMLAnchorElement>("a:target-current");
            setActiveId(cur ? cur.hash.slice(1) : null);
          });
        });
      };
      sync();
      document.addEventListener("scrollend", sync);
      return () => {
        document.removeEventListener("scrollend", sync);
        cancelAnimationFrame(frame);
      };
    }

    const sections = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActiveId(e.target.id);
      },
      { rootMargin: "-50% 0px -50% 0px", threshold: 0 },
    );
    sections.forEach((s) => io.observe(s));
    // Bagian terakhir yang pendek tidak pernah melewati garis tengah → aktifkan
    // saat halaman sudah mentok bawah.
    let frame = 0;
    const atBottom = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const doc = document.documentElement;
        if (window.innerHeight + window.scrollY >= doc.scrollHeight - 2) {
          setActiveId(ids[ids.length - 1]);
        }
      });
    };
    window.addEventListener("scroll", atBottom, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", atBottom);
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- idsKey mewakili ids
  }, [navRef, idsKey]);

  // Baris mendatar (layar sempit): geser tautan aktif ke tengah baris.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || !activeId || nav.scrollWidth <= nav.clientWidth) return;
    const link = nav.querySelector<HTMLAnchorElement>(`a[href="#${activeId}"]`);
    if (!link) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    nav.scrollTo({
      left: link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2,
      behavior: reduce ? "auto" : "smooth",
    });
  }, [navRef, activeId]);

  return { activeId, mode };
}

// ── Sub-komponen ───────────────────────────────────────────────────────────
function Fact({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="mt-0.5 flex min-w-0 items-center gap-1 text-sm">{children}</dd>
      </div>
    </div>
  );
}

function Coverage({ sent, total }: { sent: number; total: number }) {
  const labelId = useId();
  const pct = total ? Math.round((sent / total) * 100) : 0;
  const unsent = total - sent;
  return (
    <div className="rounded-lg bg-muted/50 p-3 @3xl/page:w-72 @3xl/page:shrink-0">
      <div className="flex items-baseline justify-between gap-2">
        <p id={labelId} className="text-xs text-muted-foreground">
          Resource klinis terkirim
        </p>
        <p className="text-lg/6 font-semibold tabular-nums">
          {total ? `${pct}%` : "—"}
        </p>
      </div>
      <Progress
        value={pct}
        aria-labelledby={labelId}
        aria-valuetext={total ? `${pct}% — ${fmt(sent)} dari ${fmt(total)}` : "Belum ada resource"}
        className={cn("mt-2 h-1.5", total === 0 && "opacity-50")}
      />
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
        {total === 0 ? (
          <span>Belum ada resource klinis untuk kunjungan ini.</span>
        ) : (
          <>
            <span className="inline-flex items-center gap-1">
              <CircleCheckIcon aria-hidden className="size-3.5 text-success" />
              {fmt(sent)} terkirim
            </span>
            <span className="inline-flex items-center gap-1">
              <ClockIcon aria-hidden className="size-3.5" />
              {unsent ? `${fmt(unsent)} belum` : "Semua terkirim"}
            </span>
          </>
        )}
      </p>
    </div>
  );
}

function SentPill({ sent, total }: { sent: number; total: number }) {
  if (total === 0) {
    return <span className="text-xs text-muted-foreground">Kosong</span>;
  }
  const done = sent === total;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums",
        done ? "bg-success-muted text-success" : "bg-muted text-muted-foreground",
      )}
    >
      {done ? <CircleCheckIcon aria-hidden className="size-3" /> : <ClockIcon aria-hidden className="size-3" />}
      {fmt(sent)}/{fmt(total)}
      <span className="sr-only"> terkirim</span>
    </span>
  );
}

function ItemRow({ item, q }: { item: DetailItem; q: string }) {
  return (
    <li className="flex gap-2.5 py-2.5 first:pt-1 last:pb-1">
      <span
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
          item.sent ? "bg-success-muted text-success" : "bg-muted text-muted-foreground",
        )}
      >
        {item.sent ? <CheckIcon aria-hidden className="size-3" /> : <ClockIcon aria-hidden className="size-3" />}
        <span className="sr-only">{item.sent ? "Terkirim" : "Belum terkirim"}</span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm wrap-anywhere">
          {item.primary ? <Hl text={item.primary} q={q} /> : <span className="text-muted-foreground">Tanpa judul</span>}
        </p>
        {item.meta.length > 0 && (
          <dl className="mt-1.5 flex flex-wrap gap-1">
            {item.meta.map((m, i) => {
              const tone = m.type === "code" && m.label === "Status" ? codeTone(m.value) : null;
              return (
                <div
                  key={`${m.label}-${i}`}
                  className={cn(
                    "inline-flex max-w-full items-baseline gap-1 rounded-md px-1.5 py-0.5 text-xs",
                    tone ?? "bg-muted/70",
                  )}
                >
                  <dt className={cn("shrink-0", tone ? "opacity-80" : "text-muted-foreground")}>{m.label}</dt>
                  <dd className={cn("min-w-0 wrap-anywhere", m.type === "code" && "font-mono text-[11px]")}>
                    <Hl text={m.value} q={q} />
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
        {item.sent && item.satuSehatId && (
          <p className="mt-1 flex min-w-0 items-center gap-0.5 text-xs text-muted-foreground">
            <span className="sr-only">ID Satu Sehat </span>
            <span className="truncate font-mono text-[11px]">
              <Hl text={item.satuSehatId} q={q} />
            </span>
            <CopyButton value={item.satuSehatId} size="icon-xs" label="Salin ID Satu Sehat" />
          </p>
        )}
      </div>
    </li>
  );
}

interface GroupView {
  g: DetailGroup;
  items: DetailItem[];
}

function GroupCard({
  view,
  open,
  onOpenChange,
  q,
}: {
  view: GroupView;
  open: boolean;
  onOpenChange: (key: string, open: boolean) => void;
  q: string;
}) {
  const { g, items } = view;
  const Icon = GROUP_ICON[g.icon] ?? FileIcon;
  const filtered = items.length !== g.items.length;
  // Saat mencari: tampilkan semua yang cocok. Selebihnya → <details> bertingkat
  // agar item tersembunyi tetap bisa ditemukan lewat Find in page.
  const head = q ? items : items.slice(0, ITEM_CAP);
  const rest = q ? [] : items.slice(ITEM_CAP);
  return (
    <details
      open={open}
      onToggle={(e) => onOpenChange(g.key, e.currentTarget.open)}
      className="group/card rounded-xl bg-card ring-1 ring-foreground/10"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl px-3 py-2.5 outline-none select-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/80 group-open/card:rounded-b-none [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg",
            g.total ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground",
          )}
        >
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{g.label}</span>
          <span className="block truncate font-mono text-[11px] text-muted-foreground">{g.resourceType}</span>
        </span>
        <SentPill sent={g.sent} total={g.total} />
        <ChevronDownIcon
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open/card:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="px-3 pb-3">
        {g.total === 0 ? (
          <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            Tidak ada data {g.label.toLowerCase()} untuk kunjungan ini.
          </p>
        ) : items.length === 0 ? (
          <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            Tidak ada item yang cocok dengan saringan.
          </p>
        ) : (
          <>
            {filtered && (
              <p className="mb-1 text-xs text-muted-foreground tabular-nums">
                {fmt(items.length)} dari {fmt(g.items.length)} item cocok
              </p>
            )}
            <ul className="divide-y divide-border/60">
              {head.map((it, i) => (
                <ItemRow key={i} item={it} q={q} />
              ))}
            </ul>
            {rest.length > 0 && (
              <details className="group/more">
                <summary className="mt-1 inline-flex cursor-pointer list-none items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-primary outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/80 [&::-webkit-details-marker]:hidden">
                  <ChevronDownIcon
                    aria-hidden
                    className="size-3.5 transition-transform group-open/more:rotate-180 motion-reduce:transition-none"
                  />
                  <span className="group-open/more:hidden">Tampilkan {fmt(rest.length)} lainnya</span>
                  <span className="hidden group-open/more:inline">Sembunyikan {fmt(rest.length)} item</span>
                </summary>
                <ul className="divide-y divide-border/60">
                  {rest.map((it, i) => (
                    <ItemRow key={i} item={it} q={q} />
                  ))}
                </ul>
              </details>
            )}
            {g.truncated && (
              <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-warning-muted px-2.5 py-1.5 text-xs text-warning">
                <TriangleAlertIcon aria-hidden className="mt-px size-3.5 shrink-0" />
                Hanya {fmt(g.items.length)} item pertama yang dimuat dari {fmt(g.total)}.
              </p>
            )}
          </>
        )}
      </div>
    </details>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
        <div className="flex gap-3">
          <Skeleton className="size-10 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-6 w-64 max-w-full" />
            <Skeleton className="h-5 w-48" />
          </div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </div>
      </div>
      <Skeleton className="h-9 w-full rounded-lg" />
      <div className="grid gap-3 md:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-36 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

// ── Halaman ─────────────────────────────────────────────────────────────────
/**
 * Rincian satu kunjungan: kepala (pasien, kelas, status, status kirim, cakupan
 * resource terkirim), saringan lokal, navigasi bagian ber-scroll-spy, dan
 * kartu resource per grup. Data dibaca dari SIMGOS (read-only).
 */
export function EncounterDetailView({ refId }: { refId: string }) {
  const [data, setData] = useState<EncounterDetail | null>(null);
  const [error, setError] = useState<LoadError | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  const [query, setQuery] = useState("");
  const q = useDeferredValue(query.trim().toLowerCase());
  const [onlyUnsent, setOnlyUnsent] = useState(false);
  const [hideEmpty, setHideEmpty] = useState(true);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const searchId = useId();
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    fetch(`/api/encounter/${encodeURIComponent(refId)}/detail`, {
      cache: "no-store",
      signal: ctrl.signal,
    })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          throw { status: res.status, message: json?.error ?? `Gagal memuat (HTTP ${res.status})` };
        }
        return json as EncounterDetail;
      })
      .then((d) => {
        setData(d);
        // Grup berisi terbuka; grup kosong tertutup.
        setOpen(new Set(d.groups.filter((g) => g.total > 0).map((g) => g.key)));
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        const err = e as Partial<LoadError> & { message?: string };
        setError({ status: err.status ?? 0, message: err.message ?? "Gagal memuat rincian kunjungan" });
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [refId, reloadTick]);

  const reload = useCallback(() => setReloadTick((n) => n + 1), []);

  const onOpenChange = useCallback((key: string, isOpen: boolean) => {
    setOpen((prev) => {
      if (prev.has(key) === isOpen) return prev;
      const next = new Set(prev);
      if (isOpen) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  // Saringan → grup yang tampil, dikelompokkan per keluarga (urutan server).
  const families = useMemo(() => {
    if (!data) return [];
    const order: string[] = [];
    const map = new Map<string, GroupView[]>();
    for (const g of data.groups) {
      const items = g.items.filter((it) => (!onlyUnsent || !it.sent) && itemMatches(it, q));
      const filtering = onlyUnsent || q;
      if (filtering ? items.length === 0 : hideEmpty && g.total === 0) continue;
      if (!map.has(g.family)) {
        map.set(g.family, []);
        order.push(g.family);
      }
      map.get(g.family)!.push({ g, items });
    }
    return order.map((family) => {
      // Grup kosong selalu di belakang dalam satu keluarga.
      const rows = map.get(family)!.sort((a, b) => Number(b.g.total > 0) - Number(a.g.total > 0));
      const total = rows.reduce((n, r) => n + r.g.total, 0);
      const sent = rows.reduce((n, r) => n + r.g.sent, 0);
      const matched = rows.reduce((n, r) => n + r.items.length, 0);
      return { family, id: `fam-${slugify(family)}`, rows, total, sent, matched };
    });
  }, [data, onlyUnsent, hideEmpty, q]);

  // Kata kunci baru → buka grup yang punya hasil.
  useEffect(() => {
    if (!q) return;
    const keys = families.flatMap((f) => f.rows.filter((r) => r.items.length > 0).map((r) => r.g.key));
    setOpen((prev) => (keys.every((k) => prev.has(k)) ? prev : new Set([...prev, ...keys])));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat kata kunci berubah
  }, [q]);

  const ids = useMemo(() => families.map((f) => f.id), [families]);
  const { activeId, mode } = useScrollSpy(navRef, ids);

  const totals = useMemo(() => {
    const groups = data?.groups ?? [];
    return {
      total: groups.reduce((n, g) => n + g.total, 0),
      sent: groups.reduce((n, g) => n + g.sent, 0),
      empty: groups.filter((g) => g.total === 0).length,
    };
  }, [data]);

  const visibleKeys = families.flatMap((f) => f.rows.map((r) => r.g.key));
  const allOpen = visibleKeys.length > 0 && visibleKeys.every((k) => open.has(k));
  const toggleAll = () =>
    setOpen((prev) => {
      const next = new Set(prev);
      for (const k of visibleKeys) {
        if (allOpen) next.delete(k);
        else next.add(k);
      }
      return next;
    });

  const shownItems = families.reduce((n, f) => n + f.rows.reduce((m, r) => m + r.items.length, 0), 0);
  const filtering = !!q || onlyUnsent;

  const topBar = (
    <div className="flex items-center justify-between gap-2">
      <Button asChild variant="ghost" size="xs">
        <Link href="/encounter">
          <ArrowLeftIcon data-icon="inline-start" aria-hidden />
          Encounter
        </Link>
      </Button>
      <Button variant="ghost" size="xs" onClick={reload} disabled={loading}>
        <RefreshCwIcon
          data-icon="inline-start"
          aria-hidden
          className={cn(loading && "animate-spin motion-reduce:[animation-duration:6s]")}
        />
        Muat ulang
      </Button>
    </div>
  );

  if (loading && !data) {
    return (
      <div className="space-y-4" aria-busy>
        {topBar}
        <p role="status" className="sr-only">
          Memuat rincian kunjungan {refId}…
        </p>
        <DetailSkeleton />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        {topBar}
        {error.status === 404 ? (
          <Empty className="rounded-xl bg-card ring-1 ring-foreground/10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchXIcon />
              </EmptyMedia>
              <EmptyTitle>Kunjungan tidak ditemukan</EmptyTitle>
              <EmptyDescription>
                No. Pendaftaran <span className="font-mono">{refId}</span> tidak ada di tabel Encounter SIMGOS.
                Untuk rawat inap tanpa Encounter, buat dulu dari halaman Encounter.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild size="sm" variant="secondary">
                <Link href="/encounter">Kembali ke Encounter</Link>
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <Alert variant="destructive">
            <TriangleAlertIcon aria-hidden />
            <AlertTitle>Gagal memuat rincian kunjungan</AlertTitle>
            <AlertDescription>{error.message}</AlertDescription>
            <AlertAction>
              <Button size="xs" variant="outline" onClick={reload}>
                Coba lagi
              </Button>
            </AlertAction>
          </Alert>
        )}
      </div>
    );
  }

  if (!data) return null;
  const enc = data.encounter;
  const cls = classMeta(enc.classCode);
  const ClassIcon = cls?.icon ?? HospitalIcon;
  const period = enc.start
    ? enc.end
      ? `${enc.start} – ${enc.end}`
      : `Sejak ${enc.start}`
    : null;

  return (
    <div className="@container/page space-y-4">
      {topBar}

      {error && (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>Gagal memuat ulang</AlertTitle>
          <AlertDescription>{error.message} — data di bawah dari pemuatan sebelumnya.</AlertDescription>
        </Alert>
      )}

      {/* Kepala kunjungan */}
      <section aria-labelledby="enc-title" className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 @xl/page:p-5">
        <div className="flex flex-col gap-4 @3xl/page:flex-row @3xl/page:items-start">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground ring-1 ring-primary/15 ring-inset">
              <ClassIcon aria-hidden className="size-5" />
            </span>
            <div className="min-w-0 space-y-1.5">
              <p className="text-xs text-muted-foreground">
                Rincian kunjungan{enc.className ? ` · ${enc.className}` : ""}
              </p>
              <h1 id="enc-title" className="font-heading text-xl/7 font-semibold tracking-tight text-balance">
                {enc.patient ?? <span className="text-muted-foreground">Pasien belum tercatat</span>}
              </h1>
              <div className="flex flex-wrap items-center gap-1.5">
                <EncounterClassBadge value={enc.classCode} />
                <EncounterStatusBadge value={enc.status} />
                {enc.sent ? (
                  <StatusBadge status="sent" />
                ) : enc.patientRef ? (
                  <StatusBadge status="pending" />
                ) : (
                  <StatusBadge status="waiting" label="Menunggu Patient" />
                )}
              </div>
            </div>
          </div>
          <Coverage sent={totals.sent} total={totals.total} />
        </div>

        <dl className="mt-4 grid gap-3 border-t border-border/60 pt-4 @lg/page:grid-cols-2 @4xl/page:grid-cols-4">
          <Fact icon={HashIcon} label="No. Pendaftaran">
            <span className="truncate font-mono text-[13px]">{enc.refId}</span>
            <CopyButton value={enc.refId} size="icon-xs" label="Salin No. Pendaftaran" />
          </Fact>
          <Fact icon={CalendarRangeIcon} label="Periode (WITA)">
            <span className={cn("tabular-nums", !period && "text-muted-foreground")}>{period ?? "Belum tercatat"}</span>
          </Fact>
          <Fact icon={SendIcon} label="ID Encounter Satu Sehat">
            {enc.satuSehatId ? (
              <>
                <span className="truncate font-mono text-[13px]">{enc.satuSehatId}</span>
                <CopyButton value={enc.satuSehatId} size="icon-xs" label="Salin ID Encounter" />
              </>
            ) : (
              <span className="text-muted-foreground">Belum terkirim</span>
            )}
          </Fact>
          <Fact icon={UserRoundIcon} label="Pasien Satu Sehat">
            {enc.patientRef ? (
              <>
                <span className="truncate font-mono text-[13px]">{enc.patientRef}</span>
                <CopyButton value={enc.patientRef} size="icon-xs" label="Salin referensi pasien" />
              </>
            ) : (
              <span className="text-waiting">Belum ada — kirim Patient dulu</span>
            )}
          </Fact>
        </dl>
      </section>

      {totals.total === 0 ? (
        <Empty className="rounded-xl bg-card ring-1 ring-foreground/10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LayersIcon />
            </EmptyMedia>
            <EmptyTitle>Belum ada resource klinis</EmptyTitle>
            <EmptyDescription>
              SIMGOS belum membentuk resource apa pun (diagnosis, observasi, tindakan, obat, dst.) untuk kunjungan ini.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          {/* Saringan lokal — instan, tidak memuat ulang data */}
          <search className="flex flex-col gap-2 @2xl/page:flex-row @2xl/page:items-center">
            <label htmlFor={searchId} className="sr-only">
              Cari di resource kunjungan ini
            </label>
            <InputGroup className="min-w-0 @2xl/page:max-w-sm @2xl/page:flex-1">
              <InputGroupAddon>
                <SearchIcon aria-hidden className="size-3.5" />
              </InputGroupAddon>
              <InputGroupInput
                id={searchId}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && query) {
                    e.preventDefault();
                    setQuery("");
                  }
                }}
                placeholder="Cari nama, kode, status, atau ID…"
                enterKeyHint="search"
                autoComplete="off"
                spellCheck={false}
                className="text-sm [&::-webkit-search-cancel-button]:appearance-none"
              />
              {query && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label="Hapus pencarian"
                    title="Hapus pencarian (Esc)"
                    onClick={() => setQuery("")}
                  >
                    <XIcon aria-hidden />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>
            <div className="flex flex-wrap items-center gap-1.5">
              <FilterChip pressed={onlyUnsent} onPressedChange={setOnlyUnsent}>
                Belum terkirim
                <span className="tabular-nums opacity-80">{fmt(totals.total - totals.sent)}</span>
              </FilterChip>
              <FilterChip pressed={hideEmpty} onPressedChange={setHideEmpty} disabled={filtering}>
                Sembunyikan kosong
                <span className="tabular-nums opacity-80">{fmt(totals.empty)}</span>
              </FilterChip>
              <Button
                variant="ghost"
                size="xs"
                onClick={toggleAll}
                disabled={visibleKeys.length === 0}
                className="@2xl/page:ml-auto"
              >
                {allOpen ? (
                  <ChevronsDownUpIcon data-icon="inline-start" aria-hidden />
                ) : (
                  <ChevronsUpDownIcon data-icon="inline-start" aria-hidden />
                )}
                {allOpen ? "Tutup semua" : "Buka semua"}
              </Button>
            </div>
          </search>
          <p role="status" className="-mt-2 text-xs text-muted-foreground tabular-nums">
            {filtering
              ? shownItems
                ? `${fmt(shownItems)} item cocok di ${fmt(visibleKeys.length)} grup`
                : "Tidak ada item yang cocok dengan saringan."
              : `${fmt(visibleKeys.length)} grup resource · ${fmt(totals.total)} item`}
          </p>

          {families.length === 0 ? (
            <Empty className="rounded-xl bg-card ring-1 ring-foreground/10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  {onlyUnsent && !q ? <CircleCheckIcon /> : <SearchXIcon />}
                </EmptyMedia>
                <EmptyTitle>
                  {onlyUnsent && !q ? "Semua resource sudah terkirim" : "Tidak ada yang cocok"}
                </EmptyTitle>
                <EmptyDescription>
                  {onlyUnsent && !q
                    ? "Tidak ada resource klinis kunjungan ini yang tertinggal."
                    : "Ubah kata kunci atau matikan saringan Belum terkirim."}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setQuery("");
                    setOnlyUnsent(false);
                  }}
                >
                  Hapus saringan
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <div className="grid gap-4 @4xl/page:grid-cols-[13.5rem_minmax(0,1fr)] @4xl/page:gap-6">
              {/* Navigasi bagian: baris bergaris bawah (sempit) / rel lengket (lebar) */}
              <nav
                ref={navRef}
                aria-label="Bagian rincian"
                className={cn(
                  "sticky top-14 z-10 -mx-4 bg-background/95 px-4 py-1.5 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:-mx-6 md:px-6",
                  SCROLL_ROW,
                  "[scroll-target-group:auto]",
                  "@4xl/page:top-20 @4xl/page:mx-0 @4xl/page:self-start @4xl/page:overflow-visible @4xl/page:bg-transparent @4xl/page:p-0 @4xl/page:backdrop-blur-none @4xl/page:[--scroll-fade-mask:none]",
                )}
              >
                <p className="mb-1.5 hidden px-2.5 text-xs font-medium text-muted-foreground @4xl/page:block">
                  Bagian
                </p>
                <ul className="flex gap-1 @4xl/page:flex-col @4xl/page:gap-0.5">
                  {families.map((f) => {
                    const Icon = FAMILY_ICON[f.family] ?? LayersIcon;
                    const unsent = f.total - f.sent;
                    const active = activeId === f.id;
                    return (
                      <li key={f.id}>
                        <a
                          href={`#${f.id}`}
                          aria-current={active ? "true" : undefined}
                          className={cn(NAV_LINK, mode === "fallback" && active && "target-current")}
                        >
                          <Icon aria-hidden className="size-3.5 shrink-0" />
                          <span className="@4xl/page:flex-1 @4xl/page:whitespace-normal">{f.family}</span>
                          <span className="text-xs text-muted-foreground tabular-nums">{fmt(f.total)}</span>
                          {unsent > 0 && (
                            <span
                              className="size-1.5 shrink-0 rounded-full bg-warning"
                              title={`${fmt(unsent)} belum terkirim`}
                            >
                              <span className="sr-only">, {fmt(unsent)} belum terkirim</span>
                            </span>
                          )}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </nav>

              <div className="@container/fam min-w-0 space-y-6 pb-8">
                {families.map((f) => {
                  const Icon = FAMILY_ICON[f.family] ?? LayersIcon;
                  const unsent = f.total - f.sent;
                  return (
                    <section
                      key={f.id}
                      id={f.id}
                      tabIndex={-1}
                      aria-labelledby={`${f.id}-h`}
                      className="scroll-mt-28 outline-none @4xl/page:scroll-mt-20"
                    >
                      <header className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <h2 id={`${f.id}-h`} className="flex items-center gap-2 text-sm font-semibold">
                          <Icon aria-hidden className="size-4 text-primary" />
                          {f.family}
                        </h2>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {fmt(f.rows.length)} grup ·{" "}
                          {filtering ? `${fmt(f.matched)} dari ${fmt(f.total)} item cocok` : `${fmt(f.total)} item`}
                          {unsent > 0 && <span className="text-warning"> · {fmt(unsent)} belum terkirim</span>}
                        </p>
                      </header>
                      <div className="grid grid-cols-1 items-start gap-3 @3xl/fam:grid-cols-2">
                        {f.rows.map((r) => (
                          <GroupCard
                            key={r.g.key}
                            view={r}
                            open={open.has(r.g.key)}
                            onOpenChange={onOpenChange}
                            q={q}
                          />
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Chip saringan aktif/nonaktif (aria-pressed) — sorotan aksen + ikon centang. */
function FilterChip({
  pressed,
  onPressedChange,
  disabled,
  children,
}: {
  pressed: boolean;
  onPressedChange: (v: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Toggle
      size="sm"
      pressed={pressed}
      onPressedChange={onPressedChange}
      disabled={disabled}
      className="bg-muted/60 px-2 font-normal text-muted-foreground data-[state=on]:bg-accent data-[state=on]:font-medium data-[state=on]:text-accent-foreground"
    >
      {pressed && <CheckIcon aria-hidden className="size-3.5" />}
      {children}
    </Toggle>
  );
}
