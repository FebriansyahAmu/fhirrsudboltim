// Klien sinkron SIMGOS → Satu Sehat (dipakai di browser).
// Tipe respons `/api/ihs/[module]`, aturan antrian, dan pengiriman satu baris.
// Diporting apa adanya dari ModuleSyncPanel agar perilaku kirim identik.

export type SyncFilter = "semua" | "terkirim" | "belum" | "siap";

/**
 * Batch kirim berurutan (Auto Kirim, re-PUT LAB, re-PUT Encounter): jeda
 * `pauseSecs` detik setiap `size` entri. Selaras RATE_LIMITS.sync di server
 * (120/menit per jalur) → satu batch penuh muat tanpa 429.
 */
export const SYNC_BATCH = { size: 100, pauseSecs: 50 } as const;

/** Ukuran halaman daftar (sama dengan PAGE_SIZE di route `/api/ihs/[module]`). */
export const SYNC_PAGE_SIZE = 10;

export interface SummaryCounts {
  total: number;
  terkirim: number;
  belum: number;
  siap: number;
  menunggu: number;
}

export interface SyncCell {
  label: string;
  value: string | null;
  type: string;
}

export interface SyncRow {
  key: string;
  sent: boolean;
  ready: boolean;
  attempted: boolean;
  waitingRef: boolean;
  waitingFor?: string[];
  satuSehatId: string | null;
  reputDone?: boolean;
  cells: SyncCell[];
  hint?: { name?: string; nik?: string };
}

export interface NoteCounts {
  total: number;
  merah: number;
  kuning: number;
  hijau: number;
  biru: number;
}

export interface RowNote {
  mark: string | null;
  note: string | null;
  nik: string | null;
  updatedAt: string;
}

export interface SyncListResponse {
  module?: string;
  resourceType?: string;
  keyLabel: string;
  searchLabel?: string;
  columns: { label: string; type: string }[];
  summary: SummaryCounts;
  filter: SyncFilter;
  page: number;
  totalRows: number;
  totalPages: number;
  rows: SyncRow[];
  createFromMaster?: boolean;
  dependsOnLabel?: string | null;
  dependsOnLabels?: string[];
  detailBase?: string | null;
  notes?: Record<string, RowNote>;
  noteCounts?: NoteCounts;
  noteFilter?: string;
  /** Server menyembunyikan baris bercatatan (noted=exclude). */
  hideNoted?: boolean;
  /** Hitungan baris bercatatan yang disembunyikan; null bila tidak. */
  notedHidden?: SummaryCounts | null;
  supportsDate?: boolean;
  dateFrom?: string | null;
  dateTo?: string | null;
}

export interface PayloadResponse {
  resourceType: string;
  payload: unknown;
  /** Field wajib yang kosong di sumber (hanya saat source=master). */
  missing?: string[];
  /** Field yang dilengkapi otomatis server-side (mis. Encounter.participant/DPJP). */
  enriched?: string[];
  /** Composition: `section` dirakit ulang dari id terkini (lihat composition-section.ts). */
  destale?: DestaleInfo;
}

/**
 * Info de-stale Composition: `section` dirakit ulang dari id terkini (buang
 * entry null / section kosong). `original` = section tersimpan apa adanya, agar
 * form bisa kembali ke versi asli tanpa fetch ulang.
 */
export interface DestaleInfo {
  original: unknown;
  /** Ringkasan perubahan berbahasa Indonesia dari server. */
  changes: string[];
  /** Judul section yang pulih (kosong di asli → berisi). */
  recovered: string[];
  /** Judul section yang tetap kosong (diisi placeholder / dibuang). */
  emptied: string[];
  nullRefsRemoved: number;
}

/** Label ramah untuk field yang dilengkapi otomatis server-side (enriched). */
export const ENRICHED_LABEL: Record<string, string> = {
  subject: "Pasien (subject)",
  patient: "Pasien (patient)",
  participant: "DPJP (participant)",
  encounter: "Encounter (ranap)",
  section: "Section (dirakit ulang)",
  master: "Dirakit dari master pasien",
  "address.village": "Kode desa ditolak dibuang",
};

/** Jumlah baris untuk filter aktif (cermin countForFilter di server). */
export function countForFilter(c: SummaryCounts | null | undefined, f: SyncFilter): number {
  if (!c) return 0;
  if (f === "terkirim") return c.terkirim;
  if (f === "belum") return c.belum;
  if (f === "siap") return c.siap;
  return c.total;
}

/** Jumlah baris BELUM terkirim yang ikut filter aktif (untuk "dilewati"). */
export function unsentForFilter(c: SummaryCounts | null | undefined, f: SyncFilter): number {
  if (!c || f === "terkirim") return 0;
  return f === "siap" ? c.siap : c.belum;
}

/**
 * Baris boleh masuk Kirim Antrian: belum terkirim, tidak menunggu referensi
 * (mis. "Menunggu Encounter"), dan tidak bercatatan (warna apa pun, termasuk
 * kuning otomatis dari kiriman gagal sebelumnya).
 */
export function isQueueEligible(row: SyncRow, notes: Record<string, RowNote>): boolean {
  return !row.sent && !row.waitingRef && !notes[row.key];
}

export interface ListQuery {
  filter: SyncFilter;
  page: number;
  /** Filter catatan: "" | "ada" | merah | kuning | hijau | biru. */
  note: string;
  from: string | null;
  to: string | null;
  hideNoted: boolean;
  /**
   * Cari awalan key/kolom cari (mis. No. Pendaftaran), alfanumerik. Server
   * mengabaikan saringan catatan selama pencarian aktif.
   */
  key: string;
  /**
   * Sub-saringan jenis di server (mis. Observation `lab` / `ttv`); "" = semua.
   * Hanya untuk modul yang mendukungnya (lihat `SyncExtension.jenis`).
   */
  jenis: string;
}

export function listUrl(module: string, q: ListQuery): string {
  const sp = new URLSearchParams({ filter: q.filter, page: String(q.page) });
  if (q.note) sp.set("note", q.note);
  if (q.from) sp.set("from", q.from);
  if (q.to) sp.set("to", q.to);
  if (q.hideNoted) sp.set("noted", "exclude");
  if (q.key) sp.set("key", q.key);
  if (q.jenis) sp.set("jenis", q.jenis);
  return `/api/ihs/${encodeURIComponent(module)}?${sp}`;
}

/**
 * URL payload satu baris. `params` = kueri tambahan yang memengaruhi rakitan
 * payload (mis. `performerDefault=1`), dipakai sama oleh pratinjau & kirim.
 */
export function payloadUrl(module: string, key: string, params = ""): string {
  const base = `/api/ihs/${encodeURIComponent(module)}/${encodeURIComponent(key)}`;
  return params ? `${base}?${params}` : base;
}

export type SendOutcome = "ok" | "fail" | "stopped";

interface SendRowOptions {
  shouldStop: () => boolean;
  /**
   * Dipanggil saat respons 429. Kembalikan true untuk mengulang baris yang
   * sama (setelah menunggu), false bila dihentikan. Tanpa backoff: 429 = gagal.
   */
  backoff?: (res: Response) => Promise<boolean>;
  /** Kueri tambahan untuk rakitan payload (lihat `payloadUrl`). */
  payloadParams?: string;
}

/**
 * Kirim satu baris: rakit payload dari SIMGOS (GET, read-only), lalu POST ke
 * Satu Sehat lewat proxy. `module` + `key` diteruskan agar server bisa
 * write-back id/subject/encounter ke baris staging yang tepat.
 */
export async function sendRow(
  module: string,
  key: string,
  { shouldStop, backoff, payloadParams }: SendRowOptions,
): Promise<SendOutcome> {
  for (;;) {
    if (shouldStop()) return "stopped";

    let pres: Response;
    try {
      pres = await fetch(payloadUrl(module, key, payloadParams), { credentials: "same-origin" });
    } catch {
      return "fail";
    }
    if (pres.status === 429 && backoff) {
      if (!(await backoff(pres))) return "stopped";
      continue;
    }
    let pjson: { resourceType?: string; payload?: unknown };
    try {
      pjson = await pres.json();
    } catch {
      return "fail";
    }
    if (!pres.ok || !pjson.resourceType) return "fail";

    let sres: Response;
    try {
      sres = await fetch(
        `/api/fhir/${encodeURIComponent(pjson.resourceType)}?module=${encodeURIComponent(module)}&key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(pjson.payload),
        },
      );
    } catch {
      return "fail";
    }
    if (sres.status === 429 && backoff) {
      if (!(await backoff(sres))) return "stopped";
      continue;
    }
    await sres.text().catch(() => null);
    return sres.ok ? "ok" : "fail";
  }
}

/** Sasaran mode cari: GET `<resourceType>?identifier=<system>|<key>`. */
export interface ResolveTarget {
  resourceType: string;
  identifierSystem: string;
}

/** URL proksi GET mode cari untuk satu baris (`module`+`key` = penanda catatan). */
export function resolveUrl(module: string, key: string, t: ResolveTarget): string {
  const sp = new URLSearchParams({ identifier: `${t.identifierSystem}|${key}`, module, key });
  return `/api/fhir/${encodeURIComponent(t.resourceType)}?${sp}`;
}

/** Bundle searchset berisi minimal satu resource ber-`id`. */
function bundleHasEntry(json: unknown): boolean {
  if (!json || typeof json !== "object") return false;
  const entry = (json as { entry?: unknown }).entry;
  return (
    Array.isArray(entry) &&
    entry.some((e) => {
      const r = e && typeof e === "object" ? (e as { resource?: { id?: unknown } }).resource : null;
      return typeof r?.id === "string" && r.id.length > 0;
    })
  );
}

/**
 * Cari satu baris (mode cari): GET by identifier lewat proksi. "ok" bila
 * ditemukan — server menulis balik ID ke SIMGOS & menyelesaikan catatan; tidak
 * ditemukan / galat = "fail" (server memberi catatan kuning otomatis).
 */
export async function resolveRow(
  module: string,
  key: string,
  target: ResolveTarget,
  { shouldStop, backoff }: Omit<SendRowOptions, "payloadParams">,
): Promise<SendOutcome> {
  for (;;) {
    if (shouldStop()) return "stopped";
    let res: Response;
    try {
      res = await fetch(resolveUrl(module, key, target), {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      });
    } catch {
      return "fail";
    }
    if (res.status === 429 && backoff) {
      if (!(await backoff(res))) return "stopped";
      continue;
    }
    const json = await res.json().catch(() => null);
    return res.ok && bundleHasEntry(json) ? "ok" : "fail";
  }
}

/** Detik tunggu dari header Retry-After (default 60, maks 120) + buffer 1 dtk. */
export function retryAfterSecs(res: Response): number {
  const raw = Number(res.headers.get("Retry-After"));
  const secs = Number.isFinite(raw) && raw > 0 ? Math.ceil(raw) : 60;
  return Math.min(secs, 120) + 1;
}
