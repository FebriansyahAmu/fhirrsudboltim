// Tanggal-jam "jam dinding" WITA untuk isian form manual.
//
// Kolom form menyimpan teks "YYYY-MM-DDTHH:mm" TANPA zona, yang selalu dibaca
// sebagai jam di Asia/Makassar — bukan zona peramban/server. Konversi ke instan
// memakai nama zona IANA lewat Intl (tanpa dependensi; Temporal belum ada di
// Safari). Ini menggantikan pola lama `new Date().toISOString().slice(0, 16)`
// yang mengisi jam UTC lalu membacanya sebagai jam lokal → mundur 8 jam.

/** Zona waktu aplikasi (RSUD Boltim, WITA). Diidentifikasi dengan nama IANA, bukan offset tetap. */
export const APP_TIME_ZONE = "Asia/Makassar";
export const APP_TIME_ZONE_LABEL = "WITA";

export interface WallClockParts {
  year: number;
  /** 1–12 */
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const WALL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

const pad = (n: number, len = 2) => String(n).padStart(len, "0");

const zonedFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function zonedParts(ms: number): WallClockParts & { second: number } {
  const p: Record<string, number> = {};
  for (const { type, value } of zonedFmt.formatToParts(ms)) {
    if (type !== "literal") p[type] = Number(value);
  }
  return {
    year: p.year,
    month: p.month,
    day: p.day,
    hour: p.hour % 24,
    minute: p.minute,
    second: p.second,
  };
}

/** Selisih zona aplikasi terhadap UTC (ms) pada instan tertentu. */
function offsetAt(ms: number): number {
  const p = zonedParts(ms);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** Urai "YYYY-MM-DDTHH:mm"; null bila format/tanggal tidak valid (mis. 31 Feb). */
export function parseWallClock(value: string | null | undefined): WallClockParts | null {
  const m = value ? WALL_RE.exec(value) : null;
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  if (hour > 23 || minute > 59) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day, hour, minute };
}

export function toWallClock(p: WallClockParts): string {
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Jam dinding WITA saat ini, mis. "2026-12-06T16:43". */
export function nowWallClock(): string {
  return toWallClock(zonedParts(Date.now()));
}

/**
 * Jam dinding WITA → dateTime FHIR dengan offset zona yang berlaku saat itu,
 * mis. "2026-12-06T16:43" → "2026-12-06T16:43:00+08:00". Null bila tidak valid.
 */
export function wallClockToIso(value: string | null | undefined): string | null {
  const p = parseWallClock(value);
  if (!p) return null;
  const guess = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  let offset = offsetAt(guess);
  // Periksa ulang di instan hasil (aman bila zona suatu saat memakai DST).
  const second = offsetAt(guess - offset);
  if (second !== offset) offset = second;
  const sign = offset < 0 ? "-" : "+";
  const mins = Math.abs(offset) / 60_000;
  return `${toWallClock(p)}:00${sign}${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
}

const dateLabel = new Intl.DateTimeFormat("id-ID", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Label ringkas, mis. "Min, 6 Des 2026 · 16.43" (tanpa konversi zona). */
export function formatWallClock(value: string | null | undefined): string | null {
  const p = parseWallClock(value);
  if (!p) return null;
  // Bagian jam dinding diformat sebagai UTC → tidak ada pergeseran zona.
  const date = dateLabel.format(Date.UTC(p.year, p.month - 1, p.day));
  return `${date} · ${pad(p.hour)}.${pad(p.minute)}`;
}
