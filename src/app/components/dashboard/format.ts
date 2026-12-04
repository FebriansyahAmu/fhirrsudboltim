// Format angka & waktu untuk dashboard (locale id-ID).

const number = new Intl.NumberFormat("id-ID");
const percent = new Intl.NumberFormat("id-ID", {
  style: "percent",
  maximumFractionDigits: 1,
});
const seconds = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const relative = new Intl.RelativeTimeFormat("id-ID", { numeric: "always" });
const absolute = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatNumber(n: number): string {
  return number.format(n);
}

/** Rasio 0–1 → "98,2%". */
export function formatPercent(ratio: number): string {
  return percent.format(ratio);
}

/** Durasi respons: "412 ms" atau "1,24 dtk". */
export function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${seconds.format(ms / 1000)} dtk`;
}

export function formatDateTime(date: Date): string {
  return absolute.format(date);
}

/**
 * "baru saja", "5 menit yang lalu", "kemarin", "3 hari yang lalu"; > 30 hari →
 * tanggal lengkap. numeric "auto" sengaja tidak dipakai: id-ID memberi
 * "kemarin dulu" untuk −2 hari, yang kurang jelas di tabel.
 */
export function formatRelative(date: Date, now: number = Date.now()): string {
  const diffSec = Math.round((date.getTime() - now) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 45) return "baru saja";
  if (abs < 3600) return relative.format(Math.round(diffSec / 60), "minute");
  if (abs < 86_400) return relative.format(Math.round(diffSec / 3600), "hour");
  const days = Math.round(diffSec / 86_400);
  if (days === -1) return "kemarin";
  if (abs < 30 * 86_400) return relative.format(days, "day");
  return formatDateTime(date);
}
