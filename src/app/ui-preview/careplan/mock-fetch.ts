// Fetch tiruan untuk pratinjau CarePlan — HANYA dipakai /ui-preview/careplan
// (development). Mencegat /api/ihs/*, /api/fhir/CarePlan* dan /api/logs agar
// alur sinkron, catatan, kirim manual & riwayat bisa dicoba tanpa DB/Satu Sehat.

import type { RowNote, SummaryCounts, SyncListResponse, SyncRow } from "@/app/lib/ihs/sync-client";

type State = "sent" | "waiting" | "attempted" | "ready" | "pending";

interface MockRow {
  key: string;
  nopen: string;
  patient: string;
  title: string;
  category: string;
  status: string;
  created: string;
  state: State;
  id: string | null;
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
const TITLES = ["Perencanaan Pemulangan Pasien", "Rencana Perawatan Lanjutan", "Kontrol Ulang Poli Penyakit Dalam", "Rencana Rehabilitasi"];
const STATES: State[] = ["sent", "sent", "pending", "ready", "waiting", "sent", "attempted", "ready", "pending", "sent"];

const uuid = (n: number) =>
  `${(0x3f2a0000 + n).toString(16)}-7c1e-4b2a-9d3f-${(0x1000000000 + n * 7919).toString(16).padStart(12, "0")}`;

function build(prefix: string, count: number, offset: number): MockRow[] {
  const today = new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - Math.floor(i / 3));
    const yymmdd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const nopen = `${yymmdd}${String(1000 + i).slice(-4)}`;
    const state = STATES[(i + offset) % STATES.length];
    return {
      key: `${prefix}${nopen}`,
      nopen,
      patient: NAMES[(i + offset) % NAMES.length],
      title: prefix === "K" ? "Kontrol ulang 2 minggu" : TITLES[i % TITLES.length],
      category: "Discharge care plan",
      status: "active",
      created: new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(d),
      state,
      id: state === "sent" ? uuid(i + offset * 100) : null,
    };
  });
}

const DB: Record<string, { rows: MockRow[]; notes: Record<string, RowNote> }> = {
  careplan: { rows: build("", 37, 0), notes: {} },
  "careplan-jadwal": { rows: build("K", 12, 3), notes: {} },
};
// Beberapa catatan awal.
(() => {
  const r = DB.careplan.rows;
  const at = new Date().toISOString();
  DB.careplan.notes[r[2].key] = { mark: "merah", note: "NIK pasien belum terdaftar di Satu Sehat", nik: null, updatedAt: at };
  DB.careplan.notes[r[8].key] = { mark: "kuning", note: "400 · Reference is mandatory: CarePlan.encounter", nik: null, updatedAt: at };
  DB.careplan.notes[r[13].key] = { mark: "biru", note: "Konfirmasi DPJP", nik: null, updatedAt: at };
})();

const LOGS: Record<string, unknown>[] = Array.from({ length: 23 }, (_, i) => {
  const ok = i % 4 !== 1;
  const at = new Date(Date.now() - i * 47 * 60_000);
  return {
    id: `log-${i}`,
    method: i % 6 === 3 ? "GET" : "POST",
    endpoint: i % 6 === 3 ? "/api/fhir/CarePlan?status=active" : `/api/fhir/CarePlan?module=careplan&key=26120${4000 + i}`,
    statusCode: ok ? (i % 6 === 3 ? 200 : 201) : 400,
    status: ok ? "success" : "error",
    payload: i % 6 === 3 ? null : { resourceType: "CarePlan", status: "active", intent: "plan", title: TITLES[i % 4] },
    response: ok
      ? { resourceType: "CarePlan", id: uuid(500 + i), meta: { lastUpdated: at.toISOString() } }
      : {
          resourceType: "OperationOutcome",
          issue: [
            {
              severity: "error",
              code: "value",
              details: { text: "Reference is mandatory : CarePlan.encounter (RuleNumber: 10130)" },
              expression: ["CarePlan.encounter"],
            },
          ],
        },
    sentAt: at.toISOString(),
    timeMs: 180 + ((i * 137) % 900),
    resourceType: "CarePlan",
    resourceId: ok ? uuid(500 + i) : undefined,
  };
});

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function toRow(r: MockRow): SyncRow {
  return {
    key: r.key,
    sent: r.state === "sent",
    ready: r.state === "ready",
    attempted: r.state === "attempted",
    waitingRef: r.state === "waiting",
    waitingFor: r.state === "waiting" ? ["Encounter"] : undefined,
    satuSehatId: r.id,
    cells: [
      { label: "Pasien", value: r.patient, type: "text" },
      { label: "Rencana", value: r.title, type: "text" },
      { label: "Kategori", value: r.category, type: "text" },
      { label: "Status", value: r.status, type: "code" },
      { label: "No. Pendaftaran", value: r.nopen, type: "code" },
      { label: "Dibuat", value: r.created, type: "date" },
    ],
  };
}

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

function list(module: string, sp: URLSearchParams): SyncListResponse {
  const db = DB[module];
  const filter = (sp.get("filter") ?? "semua") as SyncListResponse["filter"];
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const note = sp.get("note") ?? "";
  const excl = sp.get("noted") === "exclude";
  const from = sp.get("from")?.replace(/-/g, "").slice(2);
  const to = (sp.get("to") ?? sp.get("from"))?.replace(/-/g, "").slice(2);

  let rows = db.rows.filter((r) => {
    const d = r.nopen.slice(0, 6);
    return (!from || d >= from) && (!to || d <= to);
  });
  const notedRows = rows.filter((r) => db.notes[r.key]);
  if (excl) rows = rows.filter((r) => !db.notes[r.key]);
  if (note === "ada") rows = rows.filter((r) => db.notes[r.key]);
  else if (note) rows = rows.filter((r) => db.notes[r.key]?.mark === note);
  const summary = count(rows);
  const shown = rows.filter((r) =>
    filter === "terkirim" ? r.state === "sent" : filter === "belum" ? r.state !== "sent" : filter === "siap" ? r.state === "ready" : true,
  );
  const totalPages = Math.max(1, Math.ceil(shown.length / 10));
  const allNotes = Object.values(db.notes);
  return {
    module,
    resourceType: "CarePlan",
    keyLabel: "No. Rencana",
    columns: [
      { label: "Pasien", type: "text" },
      { label: "Rencana", type: "text" },
      { label: "Kategori", type: "text" },
      { label: "Status", type: "code" },
      { label: "No. Pendaftaran", type: "code" },
      { label: "Dibuat", type: "date" },
    ],
    summary,
    filter,
    page,
    totalRows: shown.length,
    totalPages,
    rows: shown.slice((page - 1) * 10, page * 10).map(toRow),
    dependsOnLabel: "Encounter",
    dependsOnLabels: ["Encounter"],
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

  if (p === "/api/logs") {
    await delay(250);
    return json(LOGS);
  }

  const notes = p.match(/^\/api\/ihs\/([^/]+)\/notes$/);
  if (notes && method === "PUT") {
    await delay(300);
    const db = DB[decodeURIComponent(notes[1])];
    const body = JSON.parse(String(init?.body ?? "{}")) as { key: string; mark?: string; note?: string };
    if (!body.mark && !body.note?.trim()) {
      delete db.notes[body.key];
      return json({ ok: true, note: null });
    }
    const saved: RowNote = { mark: body.mark || null, note: body.note?.trim() || null, nik: null, updatedAt: new Date().toISOString() };
    db.notes[body.key] = saved;
    return json({ ok: true, note: saved });
  }

  const one = p.match(/^\/api\/ihs\/([^/]+)\/([^/]+)$/);
  if (one && method === "GET") {
    await delay(350);
    const db = DB[decodeURIComponent(one[1])];
    const row = db?.rows.find((r) => r.key === decodeURIComponent(one[2]));
    if (!row) return json({ error: "Baris tidak ditemukan" }, 404);
    return json({
      resourceType: "CarePlan",
      enriched: row.state === "ready" ? ["subject"] : undefined,
      payload: {
        resourceType: "CarePlan",
        ...(row.id ? { id: row.id } : {}),
        title: row.title,
        status: "active",
        intent: "plan",
        description: "Pasien kontrol ulang dan melanjutkan terapi rawat jalan.",
        category: [{ coding: [{ system: "http://snomed.info/sct", code: "736372004", display: "Discharge care plan" }] }],
        subject: { reference: "Patient/P02478375538", display: row.patient },
        encounter: { reference: `Encounter/${uuid(Number(row.nopen.slice(-4)))}` },
        created: new Date().toISOString(),
        author: { reference: "Practitioner/10009880728" },
      },
    });
  }

  const listM = p.match(/^\/api\/ihs\/([^/]+)$/);
  if (listM && method === "GET") {
    await delay(300);
    const mod = decodeURIComponent(listM[1]);
    if (!DB[mod]) return json({ error: "Modul tidak dikenal" }, 404);
    return json(list(mod, url.searchParams));
  }

  if (p.startsWith("/api/fhir/CarePlan")) {
    await delay(450);
    if (method === "GET") {
      return json({
        resourceType: "Bundle",
        type: "searchset",
        total: 3,
        entry: [0, 1, 2].map((i) => ({ resource: { resourceType: "CarePlan", id: uuid(900 + i), status: "active" } })),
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
        note: "400 · Reference is mandatory: CarePlan.encounter",
        nik: null,
        updatedAt: new Date().toISOString(),
      };
      return json(
        {
          resourceType: "OperationOutcome",
          issue: [
            {
              severity: "error",
              code: "value",
              details: { text: "Reference is mandatory : CarePlan.encounter (RuleNumber: 10130)" },
              expression: ["CarePlan.encounter"],
            },
          ],
        },
        400,
      );
    }
    const id = row?.id ?? uuid(700 + postCount);
    if (row) {
      row.state = "sent";
      row.id = id;
    }
    return json({ resourceType: "CarePlan", id, meta: { lastUpdated: new Date().toISOString(), versionId: "1" } }, 201);
  }

  return null;
}

let installed = false;

export function installCarePlanMock() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const real = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, window.location.origin);
    if (url.origin === window.location.origin) {
      const res = await handle(url, init);
      if (res) return res;
    }
    return real(input, init);
  };
}
