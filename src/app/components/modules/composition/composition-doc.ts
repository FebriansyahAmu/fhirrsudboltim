/**
 * Helper dokumen Composition di sisi klien (tanpa jaringan):
 *  - tiga tampilan `section` hasil de-stale (Lengkap / Ringkas / Asli);
 *  - analisis struktur untuk ringkasan "Struktur dokumen" (aturan cmp-1).
 */

/** Teks placeholder yang ditulis server untuk bagian kosong (mode "fill"). */
export const PLACEHOLDER_DIV = "Tidak ada data pada bagian ini.";

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");

function narrativeOf(sec: Obj): "real" | "placeholder" | null {
  const div = isObj(sec.text) ? str(sec.text.div).trim() : "";
  if (!div) return null;
  return div === PLACEHOLDER_DIV ? "placeholder" : "real";
}

// ─────────────────────────────────────────────
// Tampilan section (de-stale)
// ─────────────────────────────────────────────

export type SectionView = "lengkap" | "ringkas" | "asli";

/** Buang bagian yang hanya berisi placeholder (menurunkan "Ringkas" dari "Lengkap"). */
function pruneRingkas(raw: unknown): Obj | null {
  if (!isObj(raw)) return null;
  const sec: Obj = { ...raw };
  if (Array.isArray(sec.section)) {
    const kept = sec.section.map(pruneRingkas).filter((c): c is Obj => c != null);
    if (kept.length) sec.section = kept;
    else delete sec.section;
  }
  const hasEntry = Array.isArray(sec.entry) && sec.entry.length > 0;
  const hasSub = Array.isArray(sec.section) && sec.section.length > 0;
  return hasEntry || hasSub || narrativeOf(sec) === "real" ? sec : null;
}

/** JSON siap-tampil untuk ketiga tampilan; null bila payload bukan objek. */
export function buildSectionViews(payload: unknown, original: unknown): Record<SectionView, string> | null {
  if (!isObj(payload)) return null;
  const full = Array.isArray(payload.section) ? payload.section : [];
  const json = (section: unknown) => JSON.stringify({ ...payload, section }, null, 2);
  return {
    lengkap: json(full),
    ringkas: json(full.map(pruneRingkas).filter((s): s is Obj => s != null)),
    asli: json(original ?? []),
  };
}

// ─────────────────────────────────────────────
// Struktur dokumen
// ─────────────────────────────────────────────

export interface OutlineNode {
  /** Nomor bertingkat, mis. "2.1". */
  path: string;
  title: string;
  code: string | null;
  /** Entri dengan referensi terisi. */
  entries: number;
  /** Entri tanpa referensi (null/kosong) — ditolak Satu Sehat. */
  nullRefs: number;
  text: "real" | "placeholder" | null;
  children: OutlineNode[];
  /** cmp-1: tanpa teks, entri, maupun sub-bagian. */
  violation: boolean;
}

export interface OutlineStats {
  /** Bagian yang membawa isi sendiri (bukan sekadar wadah sub-bagian). */
  total: number;
  filled: number;
  placeholder: number;
  empty: number;
  nullRefs: number;
}

export interface OutlineHeader {
  title: string;
  status: string;
  date: string;
  type: string;
  subject: string;
  encounter: string;
  author: string;
}

export interface CompositionOutline {
  header: OutlineHeader;
  nodes: OutlineNode[];
  stats: OutlineStats;
}

function codingOf(v: unknown): Obj | null {
  if (!isObj(v) || !Array.isArray(v.coding)) return null;
  const c = v.coding[0];
  return isObj(c) ? c : null;
}

function refLabel(v: unknown): string {
  if (!isObj(v)) return "";
  return str(v.display) || str(v.reference);
}

function toNode(raw: unknown, path: string, stats: OutlineStats): OutlineNode | null {
  if (!isObj(raw)) return null;
  const coding = codingOf(raw.code);
  const entryList = Array.isArray(raw.entry) ? raw.entry : [];
  const entries = entryList.filter((e) => isObj(e) && str(e.reference).trim() !== "").length;
  const nullRefs = entryList.length - entries;
  const text = narrativeOf(raw);
  const children = (Array.isArray(raw.section) ? raw.section : [])
    .map((s, i) => toNode(s, `${path}.${i + 1}`, stats))
    .filter((n): n is OutlineNode => n != null);
  const violation = entries === 0 && text === null && children.length === 0;

  // Wadah murni (hanya sub-bagian) tidak dihitung — isinya dihitung di anak.
  const container = children.length > 0 && entries === 0 && text === null;
  if (!container) {
    stats.total++;
    if (violation) stats.empty++;
    else if (entries > 0 || text === "real") stats.filled++;
    else stats.placeholder++;
  }
  stats.nullRefs += nullRefs;

  return {
    path,
    title: str(raw.title) || str(coding?.display) || "(tanpa judul)",
    code: str(coding?.code) || null,
    entries,
    nullRefs,
    text,
    children,
    violation,
  };
}

/** Uraikan payload Composition; null bila bukan objek Composition. */
export function analyzeComposition(doc: unknown): CompositionOutline | null {
  if (!isObj(doc)) return null;
  if (doc.resourceType !== "Composition" && !Array.isArray(doc.section)) return null;
  const stats: OutlineStats = { total: 0, filled: 0, placeholder: 0, empty: 0, nullRefs: 0 };
  const nodes = (Array.isArray(doc.section) ? doc.section : [])
    .map((s, i) => toNode(s, String(i + 1), stats))
    .filter((n): n is OutlineNode => n != null);
  const authors = Array.isArray(doc.author) ? doc.author.map(refLabel).filter(Boolean) : [];
  return {
    header: {
      title: str(doc.title),
      status: str(doc.status),
      date: str(doc.date),
      type: str(codingOf(doc.type)?.display) || str(codingOf(doc.type)?.code),
      subject: refLabel(doc.subject),
      encounter: refLabel(doc.encounter),
      author: authors.join(", "),
    },
    nodes,
    stats,
  };
}
