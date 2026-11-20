// lib/dal/medication-build.ts
// ─────────────────────────────────────────────────────────────
// BANGUN baris `kemkes-ihs.medication` yang TERLEWAT (backfill).
//
// Akar masalah: `medication` HANYA dibuat oleh proc SIMGOS
//   • `orderResepToMedication(PTANGGAL)`    → jenis=1 (resep, `layanan.order_resep`)
//   • `pelayanaResepToMedication(PTANGGAL)` → jenis=2 (penyerahan, `layanan.farmasi`)
// yang dipanggil event `autoExecuteIhsTransaction` → `executeTransaction(DATE(NOW()))`.
// Cursor keduanya memfilter TANGGAL di jendela `PTANGGAL-1 00:00 … PTANGGAL 23:59`
// DAN mensyaratkan `encounter.id IS NOT NULL` (Encounter SUDAH terkirim). Sejak
// Encounter dikirim dari app ini dengan jeda berhari-hari, resepnya sudah keluar
// jendela saat id terisi → tak pernah dibuat (tak ada catch-up). Nov 2026 = 0 baris.
//
// Solusi: panggil proc yang SAMA untuk tanggal lampau (`simgosCallMedicationBuilder`,
// tulis tersanksi ke-8), diulang per jendela sampai tak ada lagi yang bisa dibuat
// (proc dibatasi LIMIT 100 per panggilan).
//
// Penghitung "pending" MENIRU PERSIS cursor proc + syarat INSERT-nya (read-only),
// agar loop tahu kapan selesai/macet. Catatan bug SIMGOS yang ditiru apa adanya:
//   • jenis=2 racikan disisipkan dgn `barang=0` (cursor memakai barang=FARMASI) →
//     baris racikan tetap "muncul" di cursor selamanya; yang dihitung di sini
//     adalah yang BENAR-BENAR akan disisipkan (NOT EXISTS barang=0).
//   • jenis=1 hanya non-racikan (cursor `RACIKAN = 0`).
// ─────────────────────────────────────────────────────────────

import {
  simgosQuery,
  simgosCallMedicationBuilder,
  type MedicationBuildKind,
} from "@/app/lib/db/simgos";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Batas panggilan proc per jenis per request (100 baris/panggilan). */
const MAX_CALLS_PER_KIND = 30;
/** Hentikan lebih awal agar request tak menabrak timeout proxy (~60 dtk). */
const TIME_BUDGET_MS = 40_000;

// Batas jendela: SAMA dengan proc (CONCAT(DATE_SUB(PTANGGAL,1 DAY),' 00:00:00')
// … CONCAT(PTANGGAL,' 23:59:59')).
const WIN_FROM = "CONCAT(DATE_SUB(?, INTERVAL 1 DAY), ' 00:00:00')";
const WIN_TO = "CONCAT(?, ' 23:59:59')";

/**
 * Hitung kandidat jendela `tanggal` (read-only):
 *  - `pending`: Encounter sudah terkirim & akan disisipkan proc bila dipanggil.
 *  - `waiting`: sama, tapi Encounter BELUM terkirim (proc melewatinya).
 */
const PENDING_SQL: Record<MedicationBuildKind, string> = {
  resep: `
    SELECT
      COUNT(DISTINCT IF(ec.id IS NOT NULL, odr.ORDER_ID, NULL), odr.FARMASI) AS pending,
      COUNT(DISTINCT IF(ec.id IS NULL, odr.ORDER_ID, NULL), odr.FARMASI) AS waiting
    FROM layanan.order_detil_resep odr
    LEFT JOIN \`kemkes-ihs\`.barang_to_poa_pov pp ON pp.BARANG = odr.FARMASI
    LEFT JOIN layanan.order_resep op ON op.NOMOR = odr.ORDER_ID
    LEFT JOIN pendaftaran.kunjungan k ON k.NOMOR = op.KUNJUNGAN
    LEFT JOIN pendaftaran.pendaftaran p ON p.NOMOR = k.NOPEN
    LEFT JOIN pendaftaran.tujuan_pasien tp ON tp.NOPEN = p.NOMOR
    LEFT JOIN \`master\`.ruangan r ON r.ID = tp.RUANGAN
    LEFT JOIN \`kemkes-ihs\`.encounter ec ON ec.refId = k.NOPEN
    , \`kemkes-ihs\`.jenis_kunjungan jk
    WHERE r.JENIS_KUNJUNGAN = jk.ID AND jk.\`STATUS\` = 1 AND jk.CLASS != 0
      AND pp.BARANG IS NOT NULL
      AND op.\`STATUS\` = 2 AND odr.FARMASI != 0 AND odr.RACIKAN = 0
      AND op.TANGGAL >= ${WIN_FROM} AND op.TANGGAL <= ${WIN_TO}
      AND op.TANGGAL < NOW()
      AND NOT EXISTS (
        SELECT 1 FROM \`kemkes-ihs\`.medication x
        WHERE x.refId = odr.ORDER_ID AND x.barang = odr.FARMASI)`,
  penyerahan: `
    SELECT
      COUNT(DISTINCT IF(ec.id IS NOT NULL, far.KUNJUNGAN, NULL),
            IF(far.RACIKAN = 1, 0, far.FARMASI)) AS pending,
      COUNT(DISTINCT IF(ec.id IS NULL, far.KUNJUNGAN, NULL),
            IF(far.RACIKAN = 1, 0, far.FARMASI)) AS waiting
    FROM layanan.farmasi far
    LEFT JOIN \`kemkes-ihs\`.barang_to_poa_pov pp ON pp.BARANG = far.FARMASI
    LEFT JOIN pendaftaran.kunjungan k ON k.NOMOR = far.KUNJUNGAN
    LEFT JOIN pendaftaran.pendaftaran p ON p.NOMOR = k.NOPEN
    LEFT JOIN pendaftaran.tujuan_pasien tp ON tp.NOPEN = p.NOMOR
    LEFT JOIN \`master\`.ruangan r ON r.ID = tp.RUANGAN
    LEFT JOIN \`kemkes-ihs\`.encounter ec ON ec.refId = k.NOPEN
    , \`kemkes-ihs\`.jenis_kunjungan jk
    WHERE r.JENIS_KUNJUNGAN = jk.ID AND jk.\`STATUS\` = 1 AND jk.CLASS != 0
      AND pp.BARANG IS NOT NULL
      AND far.\`STATUS\` = 2
      AND far.TANGGAL >= ${WIN_FROM} AND far.TANGGAL <= ${WIN_TO}
      AND NOT EXISTS (
        SELECT 1 FROM \`kemkes-ihs\`.medication m
        WHERE m.refId = far.KUNJUNGAN AND m.barang = far.FARMASI AND m.jenis = 2)
      AND NOT EXISTS (
        SELECT 1 FROM \`kemkes-ihs\`.medication x
        WHERE x.refId = far.KUNJUNGAN
          AND x.barang = IF(far.RACIKAN = 1, 0, far.FARMASI) AND x.jenis = 2)`,
};

const KINDS: MedicationBuildKind[] = ["resep", "penyerahan"];

function toNum(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

async function countPending(
  kind: MedicationBuildKind,
  tanggal: string,
): Promise<{ pending: number; waiting: number }> {
  const rows = await simgosQuery<{ pending: unknown; waiting: unknown }>(
    PENDING_SQL[kind],
    [tanggal, tanggal],
  );
  return { pending: toNum(rows[0]?.pending), waiting: toNum(rows[0]?.waiting) };
}

export interface MedicationBuildKindResult {
  /** Baris `medication` yang tersisip (selisih pending sebelum/sesudah). */
  created: number;
  /** Masih bisa dibuat tapi tertahan (proc tak maju / batas waktu habis). */
  remaining: number;
  /** Kandidat yang Encounter-nya BELUM terkirim (kirim Encounter dulu). */
  waiting: number;
  calls: number;
  error?: string;
}

export interface MedicationBuildResult {
  date: string;
  window: { from: string; to: string };
  resep: MedicationBuildKindResult;
  penyerahan: MedicationBuildKindResult;
  /** true bila berhenti karena batas waktu — panggil lagi tanggal yang sama. */
  partial: boolean;
}

/**
 * Validasi kebijakan tanggal: format/kalender valid, ≥ 2024-01-01, dan ≤ H-2
 * (tanggal server DB). Jendela H-1…H sudah ditangani event SIMGOS sendiri —
 * menghindari balapan INSERT dengan event yang berjalan tiap 2 menit.
 */
export async function assertMedicationBuildDate(tanggal: string): Promise<void> {
  if (!DATE_RE.test(tanggal) || shiftYmd(tanggal, 0) !== tanggal) {
    throw new Error("Tanggal tidak valid (format YYYY-MM-DD)");
  }
  const rows = await simgosQuery<{ ok: unknown; cap: unknown }>(
    `SELECT (? >= '2024-01-01' AND ? <= DATE_SUB(CURDATE(), INTERVAL 2 DAY)) AS ok,
            DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 2 DAY), '%Y-%m-%d') AS cap`,
    [tanggal, tanggal],
  );
  if (toNum(rows[0]?.ok) !== 1) {
    throw new Error(
      `Tanggal harus antara 2024-01-01 dan ${String(rows[0]?.cap ?? "H-2")} ` +
        "(kemarin & hari ini ditangani otomatis oleh SIMGOS)",
    );
  }
}

function shiftYmd(s: string, days: number): string {
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Bangun `medication` (resep lalu penyerahan) untuk jendela `tanggal`
 * (= resep/penyerahan bertanggal `tanggal-1` & `tanggal`). Per jenis: hitung
 * pending → CALL proc → hitung ulang, berulang sampai 0 / tak maju / batas.
 * Idempotent: memanggil ulang tanggal yang sama hanya memproses sisanya.
 */
export async function buildMedicationForDate(
  tanggal: string,
): Promise<MedicationBuildResult> {
  await assertMedicationBuildDate(tanggal);
  const started = Date.now();
  let partial = false;
  const out = {} as Record<MedicationBuildKind, MedicationBuildKindResult>;

  for (const kind of KINDS) {
    const res: MedicationBuildKindResult = {
      created: 0,
      remaining: 0,
      waiting: 0,
      calls: 0,
    };
    out[kind] = res;
    if (partial) {
      // Waktu habis di jenis sebelumnya → cukup laporkan kondisi, tanpa CALL.
      const c = await countPending(kind, tanggal);
      res.remaining = c.pending;
      res.waiting = c.waiting;
      continue;
    }
    let { pending, waiting } = await countPending(kind, tanggal);
    const initial = pending;
    try {
      while (pending > 0 && res.calls < MAX_CALLS_PER_KIND) {
        if (Date.now() - started > TIME_BUDGET_MS) {
          partial = true;
          break;
        }
        await simgosCallMedicationBuilder(kind, tanggal);
        res.calls++;
        const after = await countPending(kind, tanggal);
        waiting = after.waiting;
        const progressed = after.pending < pending;
        pending = after.pending;
        // Tak maju = sisa baris tak bisa dibuat proc (mis. 100 baris teratas
        // cursor semuanya macet) → hentikan, laporkan sebagai tertahan.
        if (!progressed) break;
      }
      // Masih maju tapi kena batas panggilan → minta klien memanggil lagi.
      if (pending > 0 && res.calls >= MAX_CALLS_PER_KIND) partial = true;
    } catch (e) {
      res.error = e instanceof Error ? e.message : String(e);
      const c = await countPending(kind, tanggal).catch(() => null);
      if (c) {
        pending = c.pending;
        waiting = c.waiting;
      }
    }
    res.created = Math.max(0, initial - pending);
    res.remaining = pending;
    res.waiting = waiting;
  }

  return {
    date: tanggal,
    window: { from: shiftYmd(tanggal, -1), to: tanggal },
    resep: out.resep,
    penyerahan: out.penyerahan,
    partial,
  };
}
