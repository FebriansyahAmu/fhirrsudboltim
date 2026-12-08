/**
 * Perencanaan jendela "Bangun Medication" (CALL proc SIMGOS, tulis ke-8).
 *
 * Proc SIMGOS dengan PTANGGAL=D memproses resep tanggal D-1 & D. Jendela
 * direncanakan dari ujung rentang mundur tiap 2 hari (tanpa tumpang-tindih)
 * sampai menutup `from`. Ujung dibatasi H-2: kemarin & hari ini ditangani
 * event SIMGOS sendiri (menghindari INSERT berbarengan).
 */

/** Geser `YYYY-MM-DD` sebanyak `n` hari (aritmetika UTC, bebas zona waktu). */
export function ymdShift(s: string, n: number): string {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Tanggal LOKAL hari ini `YYYY-MM-DD` (konsisten dengan pemilih tanggal panel). */
export function localTodayYmd(): string {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

/** "2026-11-05" → "5 Nov". */
export function ymdShort(s: string): string {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

export interface MedBuildPlan {
  /** Nilai PTANGGAL per jendela, urut lama → baru. */
  windows: string[];
  /** Batas ujung (H-2). */
  cap: string;
  /** Ujung rentang dipotong ke `cap`. */
  clipped: boolean;
}

export function planMedBuildWindows(from: string, to: string): MedBuildPlan {
  const cap = ymdShift(localTodayYmd(), -2);
  const end = to > cap ? cap : to;
  const windows: string[] = [];
  for (let d = end; d >= from; d = ymdShift(d, -2)) windows.push(d);
  return { windows: windows.reverse(), cap, clipped: to > cap };
}

/** Label satu jendela, mis. "4–5 Nov". */
export const windowLabel = (d: string) => `${ymdShort(ymdShift(d, -1))}–${ymdShort(d)}`;
