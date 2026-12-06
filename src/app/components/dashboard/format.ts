// Format angka & waktu untuk dashboard (locale id-ID, zona WITA).
//
// Zona waktu ditetapkan ke Asia/Makassar (WITA, tanpa DST) agar jam yang tampil
// sama di dev (Windows WITA) maupun di container Docker (UTC).

import { APP_TIME_ZONE } from "@/app/lib/datetime-wita";

export { APP_TIME_ZONE };

const number = new Intl.NumberFormat("id-ID");
const compact = new Intl.NumberFormat("id-ID", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const percent = new Intl.NumberFormat("id-ID", {
  style: "percent",
  maximumFractionDigits: 1,
});
const seconds = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const relative = new Intl.RelativeTimeFormat("id-ID", { numeric: "always" });
const absolute = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: APP_TIME_ZONE,
});
const longDate = new Intl.DateTimeFormat("id-ID", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: APP_TIME_ZONE,
});
const clock = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: APP_TIME_ZONE,
});

export function formatNumber(n: number): string {
  return number.format(n);
}

/** Angka ringkas untuk sumbu grafik: 1.284 → "1,3 rb". */
export function formatCompact(n: number): string {
  return n < 10_000 ? number.format(n) : compact.format(n);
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

/** "4 Des 2026, 10.12" (WITA). */
export function formatDateTime(date: Date | string): string {
  return absolute.format(new Date(date));
}

/** "Kamis, 4 Desember 2026" (WITA). */
export function formatLongDate(date: Date | string): string {
  return longDate.format(new Date(date));
}

/** "10.42" (WITA). */
export function formatClock(date: Date | string): string {
  return clock.format(new Date(date));
}

/**
 * "baru saja", "5 menit yang lalu", "kemarin", "3 hari yang lalu"; > 30 hari →
 * tanggal lengkap. numeric "auto" sengaja tidak dipakai: id-ID memberi
 * "kemarin dulu" untuk −2 hari, yang kurang jelas di tabel.
 */
export function formatRelative(date: Date | string, now: number = Date.now()): string {
  const d = new Date(date);
  const diffSec = Math.round((d.getTime() - now) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 45) return "baru saja";
  if (abs < 3600) return relative.format(Math.round(diffSec / 60), "minute");
  if (abs < 86_400) return relative.format(Math.round(diffSec / 3600), "hour");
  const days = Math.round(diffSec / 86_400);
  if (days === -1) return "kemarin";
  if (abs < 30 * 86_400) return relative.format(days, "day");
  return formatDateTime(d);
}
