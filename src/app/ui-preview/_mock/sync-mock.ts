// Fetch tiruan generik untuk pratinjau halaman resource — HANYA dipakai di
// /ui-preview/* (development). Mencegat /api/ihs/*, /api/fhir/<Resource>* dan
// /api/logs agar alur sinkron, catatan, kirim manual & riwayat bisa dicoba
// tanpa DB dan tanpa mengirim apa pun ke Satu Sehat.

import type { RowNote, SummaryCounts, SyncListResponse, SyncRow } from "@/app/lib/ihs/sync-client";

type State = "sent" | "waiting" | "attempted" | "ready" | "pending";

export interface MockRow {
  key: string;
  nopen: string;
  /** Indeks baris dalam modulnya (untuk variasi teks). */
  index: number;
  patient: string;
  dateLabel: string;
  state: State;
  id: string | null;
  /** Tanda tambahan per baris (mis. `put` = pernah di-PUT ulang). */
  extra: Record<string, unknown>;
}

export interface MockModuleConfig {
  /** Awalan key baris (mis. "K" untuk jadwal kontrol). */
  prefix: string;
  count: number;
  /** Geser pola status/nama agar tiap modul berbeda. */
  offset: number;
}

type MockColumns = { label: string; type: string }[];

export interface MockResourceConfig {
  resourceType: string;
  /** Label kunci — sama untuk semua modul, atau per modul. */
  keyLabel: string | ((module: string) => string);
  /** Kolom pencarian (seperti `searchCol` registry); default key baris. */
  search?: { label: string; by: "key" | "nopen" };
  /** Kolom tabel — sama untuk semua modul, atau per modul. */
  columns: MockColumns | ((module: string) => MockColumns);
  modules: Record<string, MockModuleConfig>;
  /** Nilai sel per kolom (urutan sama dengan `columns`). */
  cells: (row: MockRow, module: string) => (string | null)[];
  /** Payload FHIR untuk pratinjau/autofill baris (`params` = kueri rakitan, mis. performerDefault). */
  payload: (row: MockRow, module: string, params: URLSearchParams) => Record<string, unknown>;
  /** Key baris dari No. Pendaftaran (bawaan: prefix + nopen). */
  keyOf?: (nopen: string, index: number, module: string) => string;
  /** Sub-saringan `jenis=` (bawaan: diabaikan). */
  jenisFilter?: (row: MockRow, module: string, jenis: string) => boolean;
  /** Field baris tambahan (mis. reputDone). */
  rowExtra?: (row: MockRow, module: string) => Partial<SyncRow> | undefined;
  /** Rute tambahan modul (mis. reconcile/rebuild) — dicoba lebih dulu. */
  routes?: (url: URL, method: string, init: RequestInit | undefined) => Promise<Response | null>;
  /** Field tambahan respons payload (mis. `destale`, `enriched`) — menimpa bawaan. */
  payloadExtra?: (row: MockRow, module: string) => Record<string, unknown> | undefined;
  /** Isi ringkas payload log riwayat. */
  logPayload: (i: number) => Record<string, unknown>;
  /** Query contoh untuk log GET, mis. "status=active". */
  getQuery: string;
  /** Galat validasi Satu Sehat tiruan untuk kiriman yang gagal. */
  failure: { text: string; expression: string };
  /** Resource prasyarat (label "Menunggu …"); bawaan "Encounter"; `null` = tanpa prasyarat; bisa per modul. */
  dependsOnLabel?: string | null | ((module: string) => string | null);
  /** Awalan tautan Rincian per baris (`${detailBase}/${key}`), seperti registry. */
  detailBase?: string;
  /** Catatan awal: [modul, indeks baris, tanda, isi]. */
  seedNotes?: [string, number, string, string][];
  /** Ubah baris tiruan setelah dibuat (mis. status siap = kunci valid). */
  prepareRows?: (rows: MockRow[], module: string) => void;
  /**
   * Mode cari (GET by identifier + `module`/`key`): true = ditemukan (baris
   * jadi ber-ID), false = bundle kosong + catatan kuning otomatis.
   */
  resolveFound?: (row: MockRow) => boolean;
}

const NAMES = [
  "Siti Rahma Mokodompit",
  "Hendra Paputungan",
  "Nur Aini Lamaluta",
  "Fransiskus Mamonto",
  "Dewi Lestari Damopolii",
  "Yusuf Pontoh",
  "Maria Ratulangi",
  "Arief Gobel",
];
const STATES: State[] = ["sent", "sent", "pending", "ready", "waiting", "sent", "attempted", "ready", "pending", "sent"];
const PAGE = 10;

export const mockUuid = (n: number) =>
  `${(0x3f2a0000 + n).toString(16)}-7c1e-4b2a-9d3f-${(0x1000000000 + n * 7919).toString(16).padStart(12, "0")}`;

const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });

function buildRows(
  { prefix, count, offset }: MockModuleConfig,
  keyOf?: (nopen: string, index: number) => string,
): MockRow[] {
  const today = new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - Math.floor(i / 3));
    const yymmdd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const nopen = `${yymmdd}${String(1000 + i).slice(-4)}`;
    const state = STATES[(i + offset) % STATES.length];
    return {
      key: keyOf ? keyOf(nopen, i) : `${prefix}${nopen}`,
      nopen,
      index: i,
      patient: NAMES[(i + offset) % NAMES.length],
      dateLabel: dateFmt.format(d),
      state,
      id: state === "sent" ? mockUuid(i + offset * 100) : null,
      extra: {},
    };
  });
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function count(rows: MockRow[]): SummaryCounts {
  const sent = rows.filter((r) => r.state === "sent").length;
  return {
    total: rows.length,
    terkirim: sent,
    belum: rows.length - sent,
    siap: rows.filter((r) => r.state === "ready").length,
    menunggu: rows.filter((r) => r.state === "waiting").length,
  };
}

/** Buat fungsi pemasang fetch tiruan untuk satu resource. */
export function createSyncMock(cfg: MockResourceConfig): () => void {
  const DB: Record<string, { rows: MockRow[]; notes: Record<string, RowNote> }> = {};
  const depOf = (mod: string): string | null => {
    const d = typeof cfg.dependsOnLabel === "function" ? cfg.dependsOnLabel(mod) : cfg.dependsOnLabel;
    return d === null ? null : (d ?? "Encounter");
  };
  const keyLabelOf = (mod: string) => (typeof cfg.keyLabel === "function" ? cfg.keyLabel(mod) : cfg.keyLabel);
  for (const [mod, m] of Object.entries(cfg.modules)) {
    const keyOf = cfg.keyOf;
    const rows = buildRows(m, keyOf ? (n, i) => keyOf(n, i, mod) : undefined);
    // Tanpa prasyarat (mis. Medication) → tidak ada baris "Menunggu …".
    if (depOf(mod) === null) for (const r of rows) if (r.state === "waiting") r.state = "pending";
    cfg.prepareRows?.(rows, mod);
    DB[mod] = { rows, notes: {} };
  }
  const at = new Date().toISOString();
  for (const [mod, i, mark, note] of cfg.seedNotes ?? []) {
    const row = DB[mod]?.rows[i];
    if (row) DB[mod].notes[row.key] = { mark, note, nik: null, updatedAt: at };
  }

  const operationOutcome = {
    resourceType: "OperationOutcome",
    issue: [{ severity: "error", code: "value", details: { text: cfg.failure.text }, expression: [cfg.failure.expression] }],
  };
  const firstModule = Object.keys(cfg.modules)[0];

  const LOGS: Record<string, unknown>[] = Array.from({ length: 23 }, (_, i) => {
    const ok = i % 4 !== 1;
    const isGet = i % 6 === 3;
    const sentAt = new Date(Date.now() - i * 47 * 60_000);
    return {
      id: `log-${cfg.resourceType}-${i}`,
      method: isGet ? "GET" : "POST",
      endpoint: isGet
        ? `/api/fhir/${cfg.resourceType}?${cfg.getQuery}`
        : `/api/fhir/${cfg.resourceType}?module=${firstModule}&key=26120${4000 + i}`,
      statusCode: ok ? (isGet ? 200 : 201) : 400,
      status: ok ? "success" : "error",
      payload: isGet ? null : { resourceType: cfg.resourceType, ...cfg.logPayload(i) },
      response: ok
        ? { resourceType: cfg.resourceType, id: mockUuid(500 + i), meta: { lastUpdated: sentAt.toISOString() } }
        : operationOutcome,
      sentAt: sentAt.toISOString(),
      timeMs: 180 + ((i * 137) % 900),
      resourceType: cfg.resourceType,
      resourceId: ok ? mockUuid(500 + i) : undefined,
    };
  });

  const columnsOf = (mod: string) => (typeof cfg.columns === "function" ? cfg.columns(mod) : cfg.columns);

  const toRow = (r: MockRow, mod: string): SyncRow => {
    const values = cfg.cells(r, mod);
    return {
      key: r.key,
      sent: r.state === "sent",
      ready: r.state === "ready",
      attempted: r.state === "attempted",
      waitingRef: r.state === "waiting",
      waitingFor: r.state === "waiting" ? [depOf(mod) ?? "Encounter"] : undefined,
      satuSehatId: r.id,
      cells: columnsOf(mod).map((c, i) => ({ label: c.label, value: values[i] ?? null, type: c.type })) as SyncRow["cells"],
      ...cfg.rowExtra?.(r, mod),
    };
  };

  function list(mod: string, sp: URLSearchParams): SyncListResponse {
    const db = DB[mod];
    const filter = (sp.get("filter") ?? "semua") as SyncListResponse["filter"];
    const page = Math.max(1, Number(sp.get("page") ?? 1));
    const key = sp.get("key") ?? "";
    // Seperti server: pencarian key mengabaikan mode bercatatan.
    const note = key ? "" : (sp.get("note") ?? "");
    const excl = sp.get("noted") === "exclude";
    const searchBy = cfg.search?.by ?? "key";
    const from = sp.get("from")?.replace(/-/g, "").slice(2);
    const to = (sp.get("to") ?? sp.get("from"))?.replace(/-/g, "").slice(2);
    const jenis = sp.get("jenis") ?? "";

    let rows = db.rows.filter((r) => {
      const d = r.nopen.slice(0, 6);
      return (
        (!from || d >= from) &&
        (!to || d <= to) &&
        (!key || r[searchBy].startsWith(key)) &&
        (!jenis || !cfg.jenisFilter || cfg.jenisFilter(r, mod, jenis))
      );
    });
    const notedRows = rows.filter((r) => db.notes[r.key]);
    if (excl) rows = rows.filter((r) => !db.notes[r.key]);
    if (note === "ada") rows = rows.filter((r) => db.notes[r.key]);
    else if (note) rows = rows.filter((r) => db.notes[r.key]?.mark === note);
    const summary = count(rows);
    const shown = rows.filter((r) =>
      filter === "terkirim"
        ? r.state === "sent"
        : filter === "belum"
          ? r.state !== "sent"
          : filter === "siap"
            ? r.state === "ready"
            : true,
    );
    const allNotes = Object.values(db.notes);
    return {
      module: mod,
      resourceType: cfg.resourceType,
      keyLabel: keyLabelOf(mod),
      searchLabel: cfg.search?.label ?? keyLabelOf(mod),
      columns: columnsOf(mod),
      summary,
      filter,
      page,
      totalRows: shown.length,
      totalPages: Math.max(1, Math.ceil(shown.length / PAGE)),
      rows: shown.slice((page - 1) * PAGE, page * PAGE).map((r) => toRow(r, mod)),
      dependsOnLabel: depOf(mod),
      dependsOnLabels: depOf(mod) === null ? [] : [depOf(mod) as string],
      detailBase: cfg.detailBase ?? null,
      notes: db.notes,
      noteCounts: {
        total: allNotes.length,
        merah: allNotes.filter((n) => n.mark === "merah").length,
        kuning: allNotes.filter((n) => n.mark === "kuning").length,
        hijau: allNotes.filter((n) => n.mark === "hijau").length,
        biru: allNotes.filter((n) => n.mark === "biru").length,
      },
      hideNoted: excl,
      notedHidden: excl ? count(notedRows) : null,
      supportsDate: true,
    };
  }

  let postCount = 0;

  async function handle(url: URL, init: RequestInit | undefined): Promise<Response | null> {
    const method = (init?.method ?? "GET").toUpperCase();
    const p = url.pathname;

    const custom = await cfg.routes?.(url, method, init);
    if (custom) return custom;

    if (p === "/api/logs") {
      // Riwayat difilter per resource di klien; kirim log resource ini saja.
      if (url.searchParams.get("resourceType") && url.searchParams.get("resourceType") !== cfg.resourceType) return null;
      await delay(250);
      return json(LOGS);
    }

    const notes = p.match(/^\/api\/ihs\/([^/]+)\/notes$/);
    if (notes && method === "PUT") {
      const db = DB[decodeURIComponent(notes[1])];
      if (!db) return null;
      await delay(300);
      const body = JSON.parse(String(init?.body ?? "{}")) as { key: string; mark?: string; note?: string };
      if (!body.mark && !body.note?.trim()) {
        delete db.notes[body.key];
        return json({ ok: true, note: null });
      }
      const saved: RowNote = {
        mark: body.mark || null,
        note: body.note?.trim() || null,
        nik: null,
        updatedAt: new Date().toISOString(),
      };
      db.notes[body.key] = saved;
      return json({ ok: true, note: saved });
    }

    const one = p.match(/^\/api\/ihs\/([^/]+)\/([^/]+)$/);
    if (one && method === "GET") {
      const mod = decodeURIComponent(one[1]);
      const db = DB[mod];
      if (!db) return null;
      await delay(350);
      const row = db.rows.find((r) => r.key === decodeURIComponent(one[2]));
      if (!row) return json({ error: "Baris tidak ditemukan" }, 404);
      return json({
        resourceType: cfg.resourceType,
        enriched: row.state === "ready" ? ["subject"] : undefined,
        payload: {
          resourceType: cfg.resourceType,
          ...(row.id ? { id: row.id } : {}),
          ...cfg.payload(row, mod, url.searchParams),
        },
        ...cfg.payloadExtra?.(row, mod),
      });
    }

    const listM = p.match(/^\/api\/ihs\/([^/]+)$/);
    if (listM && method === "GET") {
      const mod = decodeURIComponent(listM[1]);
      if (!DB[mod]) return null;
      await delay(300);
      return json(list(mod, url.searchParams));
    }

    if (p.startsWith(`/api/fhir/${cfg.resourceType}`)) {
      await delay(450);
      if (method === "GET") {
        // Mode cari dari panel: GET by identifier + penanda baris (module/key).
        const rmod = url.searchParams.get("module");
        const rkey = url.searchParams.get("key");
        const rrow = cfg.resolveFound && rmod && rkey ? DB[rmod]?.rows.find((r) => r.key === rkey) : undefined;
        if (rrow && rmod && cfg.resolveFound) {
          postCount++;
          if (postCount === 3) return json({ error: "Too many requests" }, 429, { "Retry-After": "3" });
          const db = DB[rmod];
          if (cfg.resolveFound(rrow)) {
            rrow.state = "sent";
            rrow.id = rrow.id ?? String(10009880000 + rrow.index * 37);
            const n = db.notes[rrow.key];
            if (n?.mark === "kuning") db.notes[rrow.key] = { ...n, mark: "hijau", note: `Selesai — ${cfg.resourceType} ditemukan di Satu Sehat (id ${rrow.id}).` };
            return json({
              resourceType: "Bundle",
              type: "searchset",
              total: 1,
              entry: [{ resource: { resourceType: cfg.resourceType, id: rrow.id, ...cfg.payload(rrow, rmod, url.searchParams) } }],
            });
          }
          db.notes[rrow.key] = {
            mark: "kuning",
            note: `Cari ${cfg.resourceType} by NIK: tidak ditemukan (HTTP 200, 0 hasil). NIK belum terdaftar sebagai tenaga kesehatan di Satu Sehat (SISDMK) — wajar untuk staf non-nakes. Hapus catatan ini untuk mencari lagi.`,
            nik: null,
            updatedAt: new Date().toISOString(),
          };
          return json({ resourceType: "Bundle", type: "searchset", total: 0, entry: [] });
        }
        return json({
          resourceType: "Bundle",
          type: "searchset",
          total: 3,
          entry: [0, 1, 2].map((i) => ({
            resource: { resourceType: cfg.resourceType, id: mockUuid(900 + i), status: "completed" },
          })),
        });
      }
      const mod = url.searchParams.get("module");
      const key = url.searchParams.get("key");
      postCount++;
      if (mod && postCount === 3) {
        return json({ error: "Too many requests" }, 429, { "Retry-After": "3" });
      }
      const row = mod && key ? DB[mod]?.rows.find((r) => r.key === key) : undefined;
      const fail = row ? Number(row.nopen.slice(-1)) % 5 === 0 : false;
      if (fail && row && mod) {
        DB[mod].notes[row.key] = {
          mark: "kuning",
          note: `400 · ${cfg.failure.text}`,
          nik: null,
          updatedAt: new Date().toISOString(),
        };
        return json(operationOutcome, 400);
      }
      const id = row?.id ?? mockUuid(700 + postCount);
      if (row) {
        if (method === "PUT") row.extra.put = true;
        row.state = "sent";
        row.id = id;
      }
      return json(
        { resourceType: cfg.resourceType, id, meta: { lastUpdated: new Date().toISOString(), versionId: "1" } },
        method === "POST" ? 201 : 200,
      );
    }

    return null;
  }

  let installed = false;

  return function install() {
    if (installed || typeof window === "undefined") return;
    installed = true;
    const prev = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(raw, window.location.origin);
      if (url.origin === window.location.origin) {
        const res = await handle(url, init);
        if (res) return res;
      }
      return prev(input, init);
    };
  };
}
