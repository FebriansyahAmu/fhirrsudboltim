// lib/ihs/module-sync.ts
// ─────────────────────────────────────────────────────────────
// DAL generik READ-ONLY untuk memantau status sinkronisasi modul
// IHS mana pun (didorong oleh registry). Pola: id IS NULL/NOT NULL.
//
// 🔒 Hanya SELECT (lewat simgosQuery). Tidak menulis ke SIMGOS.
// ─────────────────────────────────────────────────────────────

import { simgosQuery } from "@/app/lib/db/simgos";
import { prisma } from "@/app/lib/db/prisma";
import { getAttemptedIdentifiers } from "./notes.dal";
import {
  resolveEncounterSubjectsByNopen,
  resolveEncounterPatientHintsByNopen,
} from "./encounter-subject";
import { resolveEncounterRefsByNopen } from "./encounter-ref";
import { resolveLabRebuildByRefIds } from "./lab-loinc";
import { ORGANIZATION_LEVELS, parentUnitCode } from "./organization-payload";
import type { DependsRef, IhsModuleSpec, SyncCellType } from "./registry";

/** Normalisasi dependsOn (satu objek atau array) → array. */
function depsOf(spec: IhsModuleSpec): DependsRef[] {
  if (!spec.dependsOn) return [];
  return Array.isArray(spec.dependsOn) ? spec.dependsOn : [spec.dependsOn];
}

/** Label semua referensi dependensi (untuk header panel). */
export function dependsLabels(spec: IhsModuleSpec): string[] {
  return depsOf(spec).map((d) => d.label);
}

/** Apakah modul ini bergantung pada Encounter (punya dependsOn berlabel "Encounter"). */
function hasEncounterDep(spec: IhsModuleSpec): boolean {
  return depsOf(spec).some((d) => d.label === "Encounter");
}

const SCHEMA = "kemkes-ihs";

/** Validasi identifier (nama tabel/kolom) — pertahanan meski dari registry tepercaya. */
function ident(s: string): string {
  if (!/^[A-Za-z0-9_]+$/.test(s)) {
    throw new Error(`Identifier tidak valid: ${s}`);
  }
  return s;
}

export type SyncFilter = "semua" | "terkirim" | "belum" | "siap";
/**
 * Sub-filter jenis:
 *  - `observation`: LAB (jenis=6) vs TTV (jenis≠6).
 *  - `medication`: Resep (jenis=1 → MedicationRequest) vs Penyerahan
 *    (jenis=2 → MedicationDispense).
 */
export type JenisFilter = "lab" | "ttv" | "resep" | "penyerahan";

export interface SyncSummary {
  total: number;
  terkirim: number;
  belum: number;
  siap: number;
  /** Belum terkirim karena referensi dependensi belum ada (mis. Patient). */
  menunggu: number;
}

export interface SyncCell {
  label: string;
  value: string | null;
  type: SyncCellType;
}

export interface SyncRow {
  key: string;
  sent: boolean;
  ready: boolean;
  /** Pernah di-POST (delivery_logs) tapi belum punya id Satu Sehat. */
  attempted: boolean;
  /** Belum terkirim karena referensi dependensi belum ada (mis. Patient). */
  waitingRef: boolean;
  /** Nama referensi yang masih kurang (mis. ["Medication", "Encounter"]). */
  waitingFor: string[];
  satuSehatId: string | null;
  /** Observation LAB: sudah pernah di-PUT ulang (koreksi LOINC) & sukses. */
  reputDone?: boolean;
  cells: SyncCell[];
  /**
   * Petunjuk "calon pasien" (nama + NIK dari master SIMGOS) untuk baris
   * Encounter yang masih Menunggu Patient — HANYA untuk tooltip. Tidak
   * dimasukkan ke kolom Pasien (tetap "—" hingga Patient berhasil di-POST).
   */
  hint?: { name?: string; nik?: string };
}

// ── Helpers ────────────────────────────────────────────────

function toNum(v: unknown): number {
  return typeof v === "number" ? v : Number(v ?? 0) || 0;
}

function parseName(raw: unknown): string | null {
  if (!raw) return null;
  try {
    const arr = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(arr) && arr[0]) {
      const n = arr[0] as { text?: string };
      return typeof n.text === "string" ? n.text : null;
    }
  } catch {
    /* abaikan */
  }
  return null;
}

function fmtDate(raw: unknown): string | null {
  if (!raw) return null;
  const d = raw instanceof Date ? raw : new Date(raw as string);
  if (isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

function fmtDateTime(raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  const d = raw instanceof Date ? raw : new Date(String(raw));
  if (isNaN(d.getTime())) return String(raw);
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

const YYMMDD_FMT = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Awalan YYMMDD → "05 Des 2026"; null bila bukan tanggal yang sah. */
function fmtYymmdd(raw: unknown): string | null {
  const m = /^(\d{2})(\d{2})(\d{2})/.exec(raw == null ? "" : String(raw));
  if (!m) return null;
  const [y, mo, d] = [2000 + Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const t = Date.UTC(y, mo, d);
  const back = new Date(t);
  if (back.getUTCMonth() !== mo || back.getUTCDate() !== d) return null;
  return YYMMDD_FMT.format(t);
}

function formatCell(raw: unknown, type: SyncCellType): string | null {
  switch (type) {
    case "json-name":
      return parseName(raw);
    case "nik":
      // Tanpa masking — tampilkan NIK apa adanya.
      return raw == null ? null : String(raw);
    case "date":
      return fmtDate(raw);
    case "datetime":
      return fmtDateTime(raw);
    case "yymmdd":
      return fmtYymmdd(raw);
    case "code":
    case "text":
    default:
      return raw == null ? null : String(raw);
  }
}

/** Rentang tanggal (YYYY-MM-DD). */
export interface DateRange {
  from?: string;
  to?: string;
}

/** YYYY-MM-DD → prefix YYMMDD; null bila format salah. */
function toYymmdd(d: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  return m ? m[1].slice(2) + m[2] + m[3] : null;
}

/**
 * Kondisi range pada keyCol berdasarkan encoding tanggal (yymmdd-prefix).
 * `alias` opsional (mis. "e") menghasilkan kolom terkualifikasi `e`.`refId`
 * agar aman dipakai di kueri ber-JOIN (nama kolom tak ambigu).
 */
function keyDateConds(
  spec: IhsModuleSpec,
  range: DateRange | undefined,
  alias = "",
): { conds: string[]; params: string[] } {
  const out = { conds: [] as string[], params: [] as string[] };
  if (!spec.dateKey || !range) return out;
  const dk = spec.dateKey;

  // Kolom yang di-filter: yymmdd → default keyCol atau override; timestamp → col.
  const rawCol = dk.kind === "yymmdd-prefix" ? (dk.col ?? spec.keyCol) : dk.col;
  const keyCol = ident(rawCol);
  const qCol = alias ? `\`${ident(alias)}\`.\`${keyCol}\`` : `\`${keyCol}\``;

  if (dk.kind === "timestamp") {
    // Kolom DATETIME/TIMESTAMP biasa (mis. getDate) → BETWEEN batas hari.
    if (range.from) {
      out.conds.push(`${qCol} >= ?`);
      out.params.push(`${range.from} 00:00:00`);
    }
    if (range.to) {
      out.conds.push(`${qCol} <= ?`);
      out.params.push(`${range.to} 23:59:59`);
    }
    return out;
  }

  // yymmdd-prefix: bandingkan prefix YYMMDD ter-index (padding sesuai panjang).
  const pad = Math.max(0, dk.keyLength - 6);
  if (range.from) {
    const p = toYymmdd(range.from);
    if (p) {
      out.conds.push(`${qCol} >= ?`);
      out.params.push(p + "0".repeat(pad));
    }
  }
  if (range.to) {
    const p = toYymmdd(range.to);
    if (p) {
      out.conds.push(`${qCol} <= ?`);
      out.params.push(p + "9".repeat(pad));
    }
  }
  return out;
}

/**
 * Kondisi "key baris termasuk daftar `keys`" (format `rowKey`). PK tunggal →
 * `keyCol` IN (?…); PK komposit → (`keyCol`, `keyCols`…) IN ((?, ?…)…), sama
 * dengan pencocokan tuple di getNotedSyncRows. Key komposit yang jumlah
 * bagiannya tak cocok dengan PK dibuang (tak mungkin cocok baris mana pun).
 * Return null bila tak ada key yang terpakai.
 */
function keyInCond(
  spec: IhsModuleSpec,
  keys: string[],
  alias = "",
): { sql: string; params: unknown[] } | null {
  const q = (c: string) =>
    alias ? `\`${ident(alias)}\`.\`${ident(c)}\`` : `\`${ident(c)}\``;
  const cols = [spec.keyCol, ...(spec.keyCols ?? [])].map(q);
  if (cols.length === 1) {
    if (keys.length === 0) return null;
    return {
      sql: `${cols[0]} IN (${keys.map(() => "?").join(", ")})`,
      params: keys,
    };
  }
  const tuples = keys.map(splitKey).filter((p) => p.length === cols.length);
  if (tuples.length === 0) return null;
  const ph = `(${cols.map(() => "?").join(", ")})`;
  return {
    sql: `(${cols.join(", ")}) IN (${tuples.map(() => ph).join(", ")})`,
    params: tuples.flat(),
  };
}

/**
 * Kondisi SQL "siap" sebuah modul: `readyExpr` (konstanta registry) atau
 * `<readyFlag> = 1`; null bila modul tak punya konsep siap.
 */
function readyCond(spec: IhsModuleSpec): string | null {
  if (spec.readyExpr) return `(${spec.readyExpr})`;
  return spec.readyFlag ? `\`${ident(spec.readyFlag)}\` = 1` : null;
}

/** Bangun WHERE (filter status kirim + range tanggal + cari key) beserta paramnya. */
function buildWhere(
  spec: IhsModuleSpec,
  filter: SyncFilter,
  range?: DateRange,
  keyQuery?: string,
  jenisFilter?: JenisFilter,
  hideKeys?: string[],
): { sql: string; params: unknown[] } {
  const conds: string[] = [];
  const params: unknown[] = [];

  // Sub-filter LAB/TTV untuk tabel `observation` (campur jenis 1-6; 6 = LAB).
  if (jenisFilter && spec.module === "observation") {
    conds.push(jenisFilter === "lab" ? "`jenis` = 6" : "`jenis` <> 6");
  }
  // Sub-filter Resep/Penyerahan untuk tabel `medication` (jenis 1 vs 2).
  if (
    (jenisFilter === "resep" || jenisFilter === "penyerahan") &&
    spec.module === "medication"
  ) {
    conds.push(jenisFilter === "resep" ? "`jenis` = 1" : "`jenis` = 2");
  }

  // Batasan dasar tabel tercampur (mis. hanya LAB dari service_request).
  if (spec.baseFilter) {
    const bf = spec.baseFilter;
    const col = ident(bf.col);
    const expr = bf.jsonPath
      ? `JSON_UNQUOTE(JSON_EXTRACT(\`${col}\`, '${identPath(bf.jsonPath)}'))`
      : `\`${col}\``;
    conds.push(`${expr} = ?`);
    params.push(bf.equals);
  }

  if (filter === "terkirim") conds.push("id IS NOT NULL");
  else if (filter === "belum") conds.push("id IS NULL");
  else if (filter === "siap") {
    const ready = readyCond(spec);
    if (ready) {
      conds.push("id IS NULL");
      conds.push(ready);
    }
  }

  const dk = keyDateConds(spec, range);
  conds.push(...dk.conds);
  params.push(...dk.params);

  // Pencarian (mis. No. Pendaftaran=refId, atau NIK utk Patient) — prefix match,
  // ramah indeks. keyQuery sudah divalidasi alfanumerik di route (tanpa wildcard).
  if (keyQuery) {
    conds.push(`\`${ident(spec.searchCol ?? spec.keyCol)}\` LIKE ?`);
    params.push(`${keyQuery}%`);
  }

  // Sembunyikan baris bercatatan (noted=exclude) — paling akhir agar urutan
  // param tetap sejajar dengan urutan kondisi.
  const hide = hideKeys?.length ? keyInCond(spec, hideKeys) : null;
  if (hide) {
    conds.push(`NOT (${hide.sql})`);
    params.push(...hide.params);
  }

  return { sql: conds.length ? `WHERE ${conds.join(" AND ")}` : "", params };
}

// ── Queries ────────────────────────────────────────────────

/**
 * Ringkasan hitungan modul (di-scope range/pencarian/jenis). Bila `hideKeys`
 * diisi (noted=exclude), baris dengan key itu dipisah dalam SATU kueri
 * (GROUP BY flag): `summary` = baris yang tampil, `hidden` = baris bercatatan
 * yang disembunyikan (untuk info "N disembunyikan" & "dilewati" Auto Kirim).
 */
export async function getModuleSyncSummary(
  spec: IhsModuleSpec,
  range?: DateRange,
  keyQuery?: string,
  jenisFilter?: JenisFilter,
  hideKeys?: string[],
): Promise<{ summary: SyncSummary; hidden: SyncSummary | null }> {
  const table = ident(spec.table);
  const ready = readyCond(spec);
  const readySql = ready ? `SUM(id IS NULL AND ${ready})` : "0";
  // Menunggu bila belum terkirim DAN salah satu referensi dependensi belum ada.
  // `reference: null` di JSON (mis. Location partOf saat induk belum terkirim)
  // terbaca string "null" setelah UNQUOTE — dihitung kosong, sama seperti di baris.
  const deps = depsOf(spec);
  const menungguSql = deps.length
    ? `SUM(id IS NULL AND (${deps
        .map(
          (d) =>
            `COALESCE(JSON_UNQUOTE(JSON_EXTRACT(\`${ident(d.refCol)}\`, '${identPath(d.refPath)}')), '') IN ('', 'null')`,
        )
        .join(" OR ")}))`
    : "0";

  // Summary di-scope oleh range tanggal, pencarian key, & sub-filter jenis.
  const { sql, params } = buildWhere(spec, "semua", range, keyQuery, jenisFilter);
  const hide = hideKeys?.length ? keyInCond(spec, hideKeys) : null;

  const rows = await simgosQuery<Record<string, unknown>>(
    `SELECT
       ${hide ? `(${hide.sql}) AS _hidden,` : ""}
       COUNT(*)            AS total,
       SUM(id IS NOT NULL) AS terkirim,
       SUM(id IS NULL)     AS belum,
       ${readySql}         AS siap,
       ${menungguSql}      AS menunggu
     FROM \`${SCHEMA}\`.\`${table}\`
     ${sql}
     ${hide ? "GROUP BY _hidden" : ""}`,
    hide ? [...hide.params, ...params] : params,
  );
  // Tanpa hide: satu baris agregat. Dengan hide: 0–2 baris (flag 0 / 1).
  const r = hide
    ? (rows.find((x) => toNum(x._hidden) !== 1) ?? {})
    : (rows[0] ?? {});
  const h = hide ? (rows.find((x) => toNum(x._hidden) === 1) ?? {}) : null;

  // Koreksi "menunggu" untuk Encounter: sebagian baris tampak menunggu Patient
  // (subject.reference kosong) padahal pasiennya KINI sudah punya IHS id —
  // subject-nya di-resolusi live saat baca/kirim, jadi sebenarnya siap.
  let menunggu = toNum(r.menunggu);
  if (spec.module === "encounter" && menunggu > 0) {
    try {
      const resolvable = await countEncounterResolvableWaiting(
        spec,
        range,
        keyQuery,
        hideKeys,
      );
      menunggu = Math.max(0, menunggu - resolvable);
    } catch (e) {
      // Degradasi aman: bila koreksi gagal, pertahankan angka mentah.
      console.warn(
        "[encounter menunggu] koreksi live gagal:",
        e instanceof Error ? e.message : e,
      );
    }
  }

  return {
    summary: {
      total: toNum(r.total),
      terkirim: toNum(r.terkirim),
      belum: toNum(r.belum),
      siap: toNum(r.siap),
      menunggu,
    },
    // Bagian tersembunyi: angka mentah (tanpa koreksi Encounter) — cukup untuk
    // info "disembunyikan" / "dilewati".
    hidden: h
      ? {
          total: toNum(h.total),
          terkirim: toNum(h.terkirim),
          belum: toNum(h.belum),
          siap: toNum(h.siap),
          menunggu: toNum(h.menunggu),
        }
      : null,
  };
}

/**
 * Hitung baris Encounter yang TAMPAK "menunggu Patient" (belum terkirim &
 * subject.reference kosong) tapi pasiennya SUDAH punya IHS id — jadi
 * subject-nya bisa di-resolusi live (lihat encounter-subject.ts). Dipakai
 * untuk mengoreksi angka `menunggu` pada summary. Read-only, di-scope oleh
 * range tanggal, pencarian key, & baris tersembunyi (hideKeys) yang sama.
 */
async function countEncounterResolvableWaiting(
  spec: IhsModuleSpec,
  range?: DateRange,
  keyQuery?: string,
  hideKeys?: string[],
): Promise<number> {
  const conds: string[] = [
    "e.id IS NULL",
    "(e.`subject` IS NULL OR JSON_EXTRACT(e.`subject`, '$.reference') IS NULL)",
    "k.id IS NOT NULL",
    "k.id <> ''",
  ];
  const params: unknown[] = [];

  const dk = keyDateConds(spec, range, "e");
  conds.push(...dk.conds);
  params.push(...dk.params);

  if (keyQuery) {
    conds.push("e.`refId` LIKE ?");
    params.push(`${keyQuery}%`);
  }

  const hide = hideKeys?.length ? keyInCond(spec, hideKeys, "e") : null;
  if (hide) {
    conds.push(`NOT (${hide.sql})`);
    params.push(...hide.params);
  }

  const rows = await simgosQuery<{ n: number }>(
    `SELECT COUNT(*) AS n
       FROM \`${SCHEMA}\`.\`${ident(spec.table)}\` e
       JOIN \`pendaftaran\`.\`pendaftaran\` p ON p.NOMOR = e.refId
       JOIN \`${SCHEMA}\`.\`patient\` k ON k.refId = p.NORM
      WHERE ${conds.join(" AND ")}`,
    params,
  );
  return toNum(rows[0]?.n);
}

/** Validasi JSON path (registry tepercaya, tapi tetap dijaga). */
function identPath(p: string): string {
  if (!/^\$[A-Za-z0-9_.[\]']*$/.test(p)) {
    throw new Error(`JSON path tidak valid: ${p}`);
  }
  return p;
}

/** Ekspresi SELECT untuk satu sumber (kolom mentah atau ekstraksi JSON skalar). */
function colExpr(col: string, jsonPath?: string): string {
  return jsonPath
    ? `JSON_UNQUOTE(JSON_EXTRACT(\`${ident(col)}\`, '${identPath(jsonPath)}'))`
    : `\`${ident(col)}\``;
}

/** Key baris (unik). Komposit `keyCol_keyCols…` bila PK bukan kolom tunggal. */
function rowKey(spec: IhsModuleSpec, r: Record<string, unknown>): string {
  const parts = [String(r._key ?? "")];
  (spec.keyCols ?? []).forEach((_, i) => parts.push(String(r[`_kc${i}`] ?? "")));
  return parts.join("_");
}

/** Pecah key komposit "1410…_780_0" → ["1410…","780","0"] (split pada "_"). */
function splitKey(key: string): string[] {
  return key.split("_");
}

/** Daftar kolom SELECT (aliased) untuk satu spec. */
function buildSelect(spec: IhsModuleSpec): string {
  const select: string[] = [`\`${ident(spec.keyCol)}\` AS _key`, "id AS _id"];
  (spec.keyCols ?? []).forEach((c, i) =>
    select.push(`\`${ident(c)}\` AS _kc${i}`),
  );
  const ready = readyCond(spec);
  if (ready) select.push(`(${ready}) AS _ready`);
  if (spec.attemptMatch)
    select.push(`\`${ident(spec.attemptMatch.nikCol)}\` AS _nik`);
  // Modul dependen-Encounter selalu punya kolom `nopen` (No. Pendaftaran) →
  // dipakai resolusi Encounter asal utk data klinis ranap yg encounter-ref-nya
  // kosong (lihat enrichOriginEncounter / encounter-origin.ts).
  if (hasEncounterDep(spec)) select.push("`nopen` AS _nopen");
  depsOf(spec).forEach((d, i) =>
    select.push(
      `JSON_UNQUOTE(JSON_EXTRACT(\`${ident(d.refCol)}\`, '${identPath(d.refPath)}')) AS _depref${i}`,
    ),
  );
  spec.columns.forEach((c, i) => {
    // Kolom virtual diisi pengayaan modul — tidak di-SELECT.
    if (c.virtual) return;
    // Ekstrak skalar dari kolom JSON server-side → transfer ringan.
    select.push(`${colExpr(c.col, c.jsonPath)} AS \`col_${i}\``);
    // Sumber cadangan (mis. Observation.value[x]) — dikomposisi di JS.
    (c.alt ?? []).forEach((a, j) => {
      select.push(`${colExpr(a.col, a.jsonPath)} AS \`col_${i}_alt_${j}\``);
    });
  });
  return select.join(", ");
}

/** Peta baris mentah → SyncRow + set flag attempted + isi nama master. */
async function finalizeRows(
  spec: IhsModuleSpec,
  raw: Record<string, unknown>[],
): Promise<SyncRow[]> {
  let attempted: Set<string> | null = null;
  if (spec.attemptMatch) {
    attempted = await getAttemptedIdentifiers(spec.attemptMatch.logResourceType);
  }

  const deps = depsOf(spec);

  const rows: SyncRow[] = raw.map((r) => {
    // Referensi dependensi yang masih kurang (hanya relevan bila belum terkirim).
    const waitingFor =
      r._id == null
        ? deps
            .filter((_, i) => {
              const ref = r[`_depref${i}`];
              // JSON null → UNQUOTE menjadi string "null".
              return ref == null || ref === "" || ref === "null";
            })
            .map((d) => d.label)
        : [];

    return {
    key: rowKey(spec, r),
    sent: r._id != null,
    satuSehatId: r._id != null ? String(r._id) : null,
    ready: readyCond(spec) ? toNum(r._ready) === 1 : false,
    attempted:
      attempted != null &&
      r._id == null &&
      r._nik != null &&
      attempted.has(String(r._nik)),
    waitingRef: waitingFor.length > 0,
    waitingFor,
    cells: spec.columns.map((c, i) => {
      // Ambil nilai pertama yang tak-null: primer → cadangan (alt).
      let raw = r[`col_${i}`];
      if ((raw == null || raw === "") && c.alt) {
        for (let j = 0; j < c.alt.length; j++) {
          const av = r[`col_${i}_alt_${j}`];
          if (av != null && av !== "") {
            raw = av;
            break;
          }
        }
      }
      let value = formatCell(raw, c.type);
      // Pemetaan nilai → label (mis. jenis 1/2 → Resep/Penyerahan).
      if (c.valueMap && raw != null) {
        const mapped = c.valueMap[String(raw)];
        if (mapped != null) value = mapped;
      }
      return { label: c.label, type: c.type, value };
    }),
    };
  });

  // Utamakan "Nama" dari master: staging bisa kosong (skeleton) atau termask.
  await enrichMasterName(spec, rows);
  // Practitioner: Profesi (+ nama pegawai untuk baris belum ber-ID) dari master.
  await enrichPractitionerStaff(spec, rows);
  // Organization: Jenjang (panjang kode), Induk (nama unit induk), Status live.
  await enrichOrganizationRows(spec, rows);
  // Encounter: subject bisa BASI — isi nama & lepas status "menunggu Patient"
  // bila pasiennya kini sudah punya IHS id.
  await enrichEncounterSubject(spec, rows);
  // Encounter: baris yang MASIH Menunggu Patient → lampirkan petunjuk (nama +
  // NIK dari master) untuk tooltip. Tidak mengisi kolom Pasien.
  await enrichEncounterWaitingHint(spec, rows);
  // Data klinis dependen-Encounter yg encounter-ref-nya yatim → resolusi
  // Encounter MILIK NOPEN-nya; bila sudah terkirim, lepas "Menunggu Encounter".
  await enrichClinicalEncounterRef(spec, rows, raw);
  // Observation LAB (jenis=6) BELUM terkirim → tampilkan kode + nilai hasil
  // RAKIT ULANG dari peta kita (lab_loinc_map), supaya panel mencerminkan apa
  // yang akan dikirim (kode benar, bukan 11477-7). Hanya baris belum-terkirim
  // (forward-only) agar tak menyesatkan tampilan data yang sudah di Satu Sehat.
  await enrichLabObservationCode(spec, rows);
  // Observation: tandai baris yang sudah pernah di-PUT ulang & sukses (dari
  // delivery_logs DB kita) → dipakai untuk MELEWATI di re-PUT retroaktif dan
  // memfilter "hanya yang belum diperbaiki".
  await enrichLabReputDone(spec, rows);
  return rows;
}

/**
 * Observation: set `reputDone` untuk baris terkirim yang `satuSehatId`-nya sudah
 * punya PUT sukses di `delivery_logs` (DB kita). Batch. Dipakai agar re-PUT tak
 * mengulang data yang sudah benar. Read-only (Prisma DB sendiri, bukan SIMGOS).
 */
async function enrichLabReputDone(
  spec: IhsModuleSpec,
  rows: SyncRow[],
): Promise<void> {
  if (spec.module !== "observation") return;
  const ids = [
    ...new Set(
      rows
        .filter((r) => r.sent && r.satuSehatId)
        .map((r) => r.satuSehatId as string),
    ),
  ];
  if (ids.length === 0) return;

  const done = await prisma.delivery_logs.findMany({
    where: {
      method: "PUT",
      resource_type: "Observation",
      status: "success",
      resource_id: { in: ids },
    },
    select: { resource_id: true },
  });
  if (done.length === 0) return;

  const doneSet = new Set(done.map((d) => d.resource_id));
  for (const r of rows) {
    if (r.satuSehatId && doneSet.has(r.satuSehatId)) r.reputDone = true;
  }
}

/**
 * Observation LAB (jenis=6), baris BELUM terkirim: tampilkan hasil rakit ulang
 * (code + nilai) dari peta LOINC kita (lab_loinc_map, aktif & bernilai valid) —
 * batch via refId. Kosmetik untuk panel; payload sesungguhnya dirakit di route
 * [module]/[key]. Hanya belum-terkirim → sejalan kebijakan forward-only. R-O.
 */
async function enrichLabObservationCode(
  spec: IhsModuleSpec,
  rows: SyncRow[],
): Promise<void> {
  if (spec.module !== "observation") return;
  const codeIdx = spec.columns.findIndex(
    (c) => c.col === "code" && c.jsonPath === "$.coding[0].display",
  );
  if (codeIdx < 0) return;
  const valIdx = spec.columns.findIndex((c) => c.col === "valueQuantity");

  // Kandidat: baris LAB (key = "refId_6") yang BELUM terkirim.
  const targets = rows.filter(
    (r) => !r.sent && splitKey(r.key)[1] === "6",
  );
  if (targets.length === 0) return;

  const map = await resolveLabRebuildByRefIds(
    targets.map((r) => splitKey(r.key)[0]),
  );
  if (map.size === 0) return;

  for (const r of targets) {
    const rb = map.get(splitKey(r.key)[0]);
    if (!rb) continue;
    r.cells[codeIdx] = { ...r.cells[codeIdx], value: rb.codeDisplay };
    if (valIdx >= 0) {
      r.cells[valIdx] = { ...r.cells[valIdx], value: rb.valueDisplay };
    }
  }
}

/**
 * Untuk modul dependen-Encounter: baris yang tampak "Menunggu Encounter"
 * (encounter.reference kosong) padahal Encounter MILIK nopen-nya sudah terkirim
 * (mis. Encounter ranap yang baru dibuat lalu dikirim). Resolusi via `nopen`
 * (batch) dan lepas status menunggu supaya baris bisa dikirim (payload-nya
 * di-enrich saat rakit — lihat route [key]). Read-only. `raw` sejajar `rows`.
 */
async function enrichClinicalEncounterRef(
  spec: IhsModuleSpec,
  rows: SyncRow[],
  raw: Record<string, unknown>[],
): Promise<void> {
  if (!hasEncounterDep(spec)) return;

  const targets: { row: SyncRow; nopen: string }[] = [];
  rows.forEach((r, i) => {
    if (r.sent || !r.waitingFor.includes("Encounter")) return;
    const nopenRaw = raw[i]?._nopen;
    const nopen = nopenRaw == null ? "" : String(nopenRaw);
    if (/^\d+$/.test(nopen)) targets.push({ row: r, nopen });
  });
  if (targets.length === 0) return;

  const refMap = await resolveEncounterRefsByNopen(targets.map((t) => t.nopen));
  if (refMap.size === 0) return;

  for (const { row, nopen } of targets) {
    if (!refMap.has(nopen)) continue;
    // Encounter milik nopen sudah terkirim → tak lagi menunggu Encounter.
    row.waitingFor = row.waitingFor.filter((l) => l !== "Encounter");
    row.waitingRef = row.waitingFor.length > 0;
  }
}

/**
 * Encounter-only: untuk baris yang masih Menunggu Patient (belum terkirim,
 * pasien belum punya IHS id), lampirkan `hint` {name, nik} dari master SIMGOS
 * (satu kueri batch) — dipakai UI hanya sebagai tooltip pada No. Pendaftaran.
 * Kolom Pasien tetap "—". Read-only.
 */
async function enrichEncounterWaitingHint(
  spec: IhsModuleSpec,
  rows: SyncRow[],
): Promise<void> {
  if (spec.module !== "encounter") return;

  const targets = rows.filter(
    (r) => !r.sent && r.waitingFor.includes("Patient") && /^\d+$/.test(r.key),
  );
  if (targets.length === 0) return;

  const hintMap = await resolveEncounterPatientHintsByNopen(
    targets.map((r) => r.key),
  );
  if (hintMap.size === 0) return;

  for (const r of targets) {
    const h = hintMap.get(r.key);
    if (h) r.hint = h;
  }
}

/**
 * Encounter-only: baris yang belum terkirim & masih "menunggu Patient"
 * (subject.reference kosong di SIMGOS) tapi pasiennya KINI sudah punya IHS id
 * → resolusi live (satu kueri batch), isi kolom "Pasien", dan lepas status
 * menunggu (payload subject akan di-resolusi live juga saat kirim). Read-only.
 */
async function enrichEncounterSubject(
  spec: IhsModuleSpec,
  rows: SyncRow[],
): Promise<void> {
  if (spec.module !== "encounter") return;

  // Kandidat: belum terkirim, masih menunggu "Patient", key = NOPEN numerik.
  const targets = rows.filter(
    (r) => !r.sent && r.waitingFor.includes("Patient") && /^\d+$/.test(r.key),
  );
  if (targets.length === 0) return;

  const subjMap = await resolveEncounterSubjectsByNopen(targets.map((r) => r.key));
  if (subjMap.size === 0) return;

  // Kolom "Pasien" = kolom subject dgn jsonPath $.display.
  const subjIdx = spec.columns.findIndex(
    (c) => c.col === "subject" && c.jsonPath === "$.display",
  );

  for (const r of targets) {
    const sub = subjMap.get(r.key);
    if (!sub) continue;
    if (subjIdx >= 0 && sub.display) {
      r.cells[subjIdx] = { ...r.cells[subjIdx], value: sub.display };
    }
    // Patient sudah punya IHS id → tak lagi menunggu Patient.
    r.waitingFor = r.waitingFor.filter((l) => l !== "Patient");
    r.waitingRef = r.waitingFor.length > 0;
  }
}

export async function getModuleSyncRows(
  spec: IhsModuleSpec,
  filter: SyncFilter,
  page = 1,
  pageSize = 10,
  range?: DateRange,
  keyQuery?: string,
  jenisFilter?: JenisFilter,
  hideKeys?: string[],
): Promise<SyncRow[]> {
  const table = ident(spec.table);
  const orderCol = ident(spec.orderCol);

  const size = Math.min(Math.max(1, Math.trunc(pageSize)), 100);
  const offset = (Math.max(1, Math.trunc(page)) - 1) * size;

  const { sql, params } = buildWhere(
    spec,
    filter,
    range,
    keyQuery,
    jenisFilter,
    hideKeys,
  );

  const raw = await simgosQuery<Record<string, unknown>>(
    `SELECT ${buildSelect(spec)}
       FROM \`${SCHEMA}\`.\`${table}\`
       ${sql}
       ORDER BY \`${orderCol}\` DESC
       LIMIT ${size} OFFSET ${offset}`,
    params,
  );

  return finalizeRows(spec, raw);
}

/**
 * Ambil baris SIMGOS untuk sekumpulan key (dipakai saat filter "bercatatan").
 * Urutan hasil mengikuti urutan `keys` (mis. terbaru dulu dari tabel notes).
 */
export async function getNotedSyncRows(
  spec: IhsModuleSpec,
  keys: string[],
): Promise<SyncRow[]> {
  if (keys.length === 0) return [];
  const table = ident(spec.table);
  const keyCol = ident(spec.keyCol);

  // PK komposit → cocokkan tuple (keyCol, keyCols…); selain itu IN biasa.
  let where: string;
  let params: unknown[];
  if (spec.keyCols && spec.keyCols.length) {
    const cols = [keyCol, ...spec.keyCols.map(ident)];
    where = keys
      .map(() => `(${cols.map((c) => `\`${c}\` = ?`).join(" AND ")})`)
      .join(" OR ");
    params = keys.flatMap((k) => splitKey(k));
  } else {
    where = `\`${keyCol}\` IN (${keys.map(() => "?").join(", ")})`;
    params = keys;
  }

  const raw = await simgosQuery<Record<string, unknown>>(
    `SELECT ${buildSelect(spec)}
       FROM \`${SCHEMA}\`.\`${table}\`
      WHERE ${where}`,
    params,
  );

  const rows = await finalizeRows(spec, raw);
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return keys
    .map((k) => byKey.get(k))
    .filter((r): r is SyncRow => r !== undefined);
}

/**
 * Ganti nilai kolom bertipe `json-name` dengan nama dari tabel master
 * (mis. `master.pasien.NAMA`) yang selalu penuh — staging bisa kosong/termask.
 * Satu kueri batch untuk seluruh baris di halaman. Read-only.
 */
async function enrichMasterName(
  spec: IhsModuleSpec,
  rows: SyncRow[],
): Promise<void> {
  if (!spec.masterName) return;
  const nameIdx = spec.columns.findIndex((c) => c.type === "json-name");
  if (nameIdx < 0) return;

  const uniqueKeys = [
    ...new Set(rows.map((r) => r.key).filter((k) => /^[0-9]+$/.test(k))),
  ];
  if (uniqueKeys.length === 0) return;

  const schema = ident(spec.masterName.schema);
  const table = ident(spec.masterName.table);
  const keyCol = ident(spec.masterName.keyCol);
  const nameCol = ident(spec.masterName.nameCol);
  const placeholders = uniqueKeys.map(() => "?").join(", ");

  const nameRows = await simgosQuery<Record<string, unknown>>(
    `SELECT \`${keyCol}\` AS k, \`${nameCol}\` AS nm
       FROM \`${schema}\`.\`${table}\`
      WHERE \`${keyCol}\` IN (${placeholders})`,
    uniqueKeys.map((k) => Number(k)),
  );

  const nameByKey = new Map<string, string>();
  for (const nr of nameRows) {
    if (nr.k != null && nr.nm != null) nameByKey.set(String(nr.k), String(nr.nm));
  }

  for (const r of rows) {
    const nm = nameByKey.get(r.key);
    if (nm) r.cells[nameIdx] = { ...r.cells[nameIdx], value: nm };
  }
}

/**
 * Practitioner: isi kolom virtual "Profesi" (master.pegawai.PROFESI →
 * referensi JENIS=36) dan — untuk baris belum ber-ID yang kolom JSON-nya
 * kosong — "Nama" dari nama lengkap pegawai. Ditautkan via KTP pegawai
 * (pegawai.kartu_identitas JENIS=1, NOMOR = NIK = key baris). Satu kueri
 * batch, read-only. NIK ganda (dua NIP ber-KTP sama) → utamakan pegawai aktif.
 */
async function enrichPractitionerStaff(spec: IhsModuleSpec, rows: SyncRow[]): Promise<void> {
  if (spec.module !== "practitioner") return;
  const profIdx = spec.columns.findIndex((c) => c.virtual && c.label === "Profesi");
  const nameIdx = spec.columns.findIndex((c) => c.type === "json-name");
  const keys = [...new Set(rows.map((r) => r.key).filter((k) => /^[0-9]{1,30}$/.test(k)))];
  if (profIdx < 0 || keys.length === 0) return;

  const staff = await simgosQuery<{ nik: unknown; profesi: unknown; nama: unknown; st: unknown }>(
    `SELECT ki.NOMOR AS nik, r.DESKRIPSI AS profesi, mp.STATUS AS st,
            \`master\`.getNamaLengkapPegawai(mp.NIP) AS nama
       FROM pegawai.kartu_identitas ki
       JOIN \`master\`.pegawai mp ON mp.NIP = ki.NIP
       LEFT JOIN \`master\`.referensi r ON r.JENIS = 36 AND r.ID = mp.PROFESI
      WHERE ki.JENIS = 1 AND ki.NOMOR IN (${keys.map(() => "?").join(", ")})`,
    keys,
  );
  const byNik = new Map<string, (typeof staff)[number]>();
  for (const s of staff) {
    const k = String(s.nik);
    const prev = byNik.get(k);
    if (!prev || (toNum(s.st) === 1 && toNum(prev.st) !== 1)) byNik.set(k, s);
  }
  for (const r of rows) {
    const s = byNik.get(r.key);
    if (!s) continue;
    if (s.profesi != null && s.profesi !== "") {
      r.cells[profIdx] = { ...r.cells[profIdx], value: String(s.profesi) };
    }
    if (nameIdx >= 0 && !r.sent && !r.cells[nameIdx].value && s.nama != null && s.nama !== "") {
      r.cells[nameIdx] = { ...r.cells[nameIdx], value: String(s.nama) };
    }
  }
}

/**
 * Organization: isi kolom virtual "Jenjang" (dari panjang kode unit) & "Induk"
 * (nama unit induk = kode tanpa 2 digit terakhir), lalu timpa "Status" dengan
 * master.ruangan.STATUS live — staging `active` hanya disalin trigger saat baris
 * di-update sehingga bisa basi. Unit terkirim yang statusnya berbeda ditandai
 * "· beda" (perlu PUT). Satu kueri batch, read-only.
 */
async function enrichOrganizationRows(spec: IhsModuleSpec, rows: SyncRow[]): Promise<void> {
  if (spec.module !== "organization" || rows.length === 0) return;
  const levelIdx = spec.columns.findIndex((c) => c.virtual && c.label === "Jenjang");
  const parentIdx = spec.columns.findIndex((c) => c.virtual && c.label === "Induk");
  const statusIdx = spec.columns.findIndex((c) => c.col === "active");
  const keys = rows.map((r) => r.key).filter((k) => /^\d{1,10}$/.test(k));
  const parents = [...new Set(keys.map(parentUnitCode).filter((p): p is string => !!p))];
  const lookup = [...new Set([...keys, ...parents])];
  if (lookup.length === 0) return;

  const master = await simgosQuery<{ ID: string; DESKRIPSI: unknown; STATUS: unknown }>(
    `SELECT ID, DESKRIPSI, STATUS FROM \`master\`.ruangan WHERE ID IN (${lookup.map(() => "?").join(", ")})`,
    lookup,
  );
  const byId = new Map(master.map((m) => [String(m.ID), m]));
  for (const r of rows) {
    const level = ORGANIZATION_LEVELS[r.key.length];
    if (levelIdx >= 0 && level) r.cells[levelIdx] = { ...r.cells[levelIdx], value: level };
    const p = parentUnitCode(r.key);
    const pm = p ? byId.get(p) : undefined;
    if (parentIdx >= 0 && pm?.DESKRIPSI != null) {
      r.cells[parentIdx] = { ...r.cells[parentIdx], value: String(pm.DESKRIPSI).trim() };
    }
    const m = byId.get(r.key);
    if (statusIdx >= 0 && m && m.STATUS != null) {
      const live = toNum(m.STATUS) === 1 ? "Aktif" : "Nonaktif";
      const drift = r.sent && r.cells[statusIdx].value !== live;
      r.cells[statusIdx] = { ...r.cells[statusIdx], value: drift ? `${live} · beda` : live };
    }
  }
}

export function countForFilter(s: SyncSummary, f: SyncFilter): number {
  if (f === "terkirim") return s.terkirim;
  if (f === "belum") return s.belum;
  if (f === "siap") return s.siap;
  return s.total;
}

// ── Rakit payload FHIR (preview/autofill) ──────────────────
// Kolom bookkeeping yang TIDAK ikut ke payload FHIR.
const GLOBAL_BOOKKEEPING = new Set([
  "refId",
  "tableId",
  "nopen",
  "sendDate",
  "getDate",
  "send",
  "statusRequest",
  "httpRequest",
  "get",
  "kunjungan", // id kunjungan internal SIMGOS — bukan field FHIR
  "jenis",
  "barang",
  "group_racikan",
  "status_racikan",
  "penjaminId",
  "nik",
  "id", // id resource tidak disertakan di body (dipakai di URL untuk PUT/PATCH)
]);

/**
 * Resource FHIR R4 yang `identifier`-nya TUNGGAL (0..1 → object). Di resource
 * lain `identifier` adalah ARRAY (0..*).
 */
const SINGLE_IDENTIFIER_RESOURCES = new Set([
  "Composition",
  "QuestionnaireResponse",
  "Bundle",
]);

/**
 * Bungkus `identifier` berbentuk object tunggal menjadi array untuk resource
 * yang mendefinisikannya 0..*. Trigger SIMGOS `allergy_intolerance_before_insert`
 * membangun `identifier` dengan JSON_OBJECT (bukan JSON_ARRAY). Satu Sehat dulu
 * menerimanya (201 s/d 5 Okt 2026), tapi sejak ~6 Nov 2026 parsernya ketat →
 * 400 "unparseable_resource: expected array" (AllergyIntolerance.identifier).
 * Read-side, tanpa menulis ke SIMGOS. Composition dkk. dibiarkan object.
 */
function normalizeIdentifier(resourceType: string, payload: Record<string, unknown>) {
  const ident = payload.identifier;
  if (
    ident &&
    typeof ident === "object" &&
    !Array.isArray(ident) &&
    !SINGLE_IDENTIFIER_RESOURCES.has(resourceType)
  ) {
    payload.identifier = [ident];
  }
}

function fmtDateVal(d: Date): string {
  if (
    d.getHours() === 0 &&
    d.getMinutes() === 0 &&
    d.getSeconds() === 0 &&
    d.getMilliseconds() === 0
  ) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  return d.toISOString();
}

/**
 * Rakit payload FHIR (draft) dari satu baris staging berdasarkan `key`.
 * Kolom JSON (identifier, name, address, …) sudah dibangun trigger SIMGOS.
 * 🔒 Read-only. Hasil untuk preview/autofill; operator meninjau sebelum kirim.
 */
/**
 * Bersihkan nilai JSON staging agar valid FHIR: buang `null`/`undefined`,
 * string kosong (setelah trim), serta objek/array yang menjadi KOSONG setelah
 * dibersihkan. Rekursif. Primitif lain (termasuk `0` dan `false`) dipertahankan.
 *
 * Kenapa: SIMGOS kerap menyimpan sub-field kosong sebagai `null` di dalam kolom
 * JSON (mis. `Medication.ingredient[].strength.denominator = {code:null,
 * value:0, system:null}`). FHIR TIDAK mengenal field bernilai null — Satu Sehat
 * menolaknya (mis. Rule 10028 "Invalid coding system" untuk `system:null`).
 * Kolom object/array dilewatkan ke sini sebelum masuk payload. Return
 * `undefined` bila seluruhnya kosong (→ kolom di-omit).
 */
function sanitizeFhirValue(value: unknown): unknown {
  if (value === null || value === undefined) return undefined;
  if (value instanceof Date) return value;
  if (Array.isArray(value)) {
    const arr = value
      .map(sanitizeFhirValue)
      .filter((v) => v !== undefined);
    return arr.length ? arr : undefined;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim() === "") continue;
      const cleaned = sanitizeFhirValue(v);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return value; // primitif (string non-kosong, number termasuk 0, boolean)
}

export async function getModulePayload(
  spec: IhsModuleSpec,
  key: string,
): Promise<{
  resourceType: string;
  payload: Record<string, unknown>;
  nopen: string | null;
} | null> {
  const table = ident(spec.table);
  const keyCol = ident(spec.keyCol);

  // PK komposit → WHERE keyCol=? AND keyCols[i]=? (key = "keyCol_keyCols…").
  let where = `\`${keyCol}\` = ?`;
  let params: unknown[] = [key];
  if (spec.keyCols && spec.keyCols.length) {
    const parts = splitKey(key);
    const conds = [`\`${keyCol}\` = ?`];
    const p: unknown[] = [parts[0]];
    spec.keyCols.forEach((c, i) => {
      conds.push(`\`${ident(c)}\` = ?`);
      p.push(parts[i + 1]);
    });
    where = conds.join(" AND ");
    params = p;
  }

  const rows = await simgosQuery<Record<string, unknown>>(
    `SELECT * FROM \`${SCHEMA}\`.\`${table}\` WHERE ${where} LIMIT 1`,
    params,
  );
  const row = rows[0];
  if (!row) return null;

  const exclude = new Set<string>([
    ...GLOBAL_BOOKKEEPING,
    ...(spec.payloadExclude ?? []),
  ]);
  const bools = new Set<string>(spec.boolCols ?? []);

  const payload: Record<string, unknown> = { resourceType: spec.resourceType };
  for (const [col, val] of Object.entries(row)) {
    if (exclude.has(col) || val == null) continue;
    // String kosong "" di staging (mis. condition.severity / bodySite yang tak
    // diisi procedure SIMGOS) BUKAN nilai FHIR valid — kolom object/array minta
    // CodeableConcept/array, bukan "". Perlakukan seperti null → OMIT. FHIR tak
    // punya field yang sah bernilai "".
    if (typeof val === "string" && val.trim() === "") continue;
    if (bools.has(col)) payload[col] = Number(val) === 1;
    else if (val instanceof Date) payload[col] = fmtDateVal(val);
    else if (typeof val === "object") {
      // Kolom JSON (object/array): buang null/kosong bersarang (FHIR-invalid).
      const cleaned = sanitizeFhirValue(val);
      if (cleaned !== undefined) payload[col] = cleaned;
    } else payload[col] = val;
  }
  normalizeIdentifier(spec.resourceType, payload);

  const nopen = row.nopen == null ? null : String(row.nopen);
  return { resourceType: spec.resourceType, payload, nopen };
}
