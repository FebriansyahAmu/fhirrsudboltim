// Jendela waktu & ember (jam/hari) dashboard dalam WITA. Murni (tanpa DB),
// dipakai DAL dan pratinjau /ui-preview/dashboard.
//
// WITA = UTC+8 tanpa DST, jadi cukup menggeser epoch lalu membaca getter UTC;
// hasilnya benar walaupun proses Node berjalan di UTC (Docker).

import { PERIOD_META, type Period } from "./period";

export const TZ_OFFSET_MIN = 8 * 60;
const TZ_OFFSET_MS = TZ_OFFSET_MIN * 60_000;
const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const WEEKDAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

/** Komponen tanggal WITA dari epoch ms. */
function wita(ms: number) {
  const d = new Date(ms + TZ_OFFSET_MS);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth(),
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    wd: d.getUTCDay(),
  };
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function dayKey(ms: number): string {
  const t = wita(ms);
  return `${t.y}-${pad(t.m + 1)}-${pad(t.d)}`;
}

/** Awal hari WITA (epoch ms) yang memuat `ms`. */
function witaDayStart(ms: number): number {
  return Math.floor((ms + TZ_OFFSET_MS) / DAY) * DAY - TZ_OFFSET_MS;
}

export interface PeriodWindow {
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
}

/** Jendela periode + jendela pembanding yang sama panjang (berakhir di jam yang sama). */
export function periodWindow(period: Period, now: number): PeriodWindow {
  const { days } = PERIOD_META[period];
  const start = witaDayStart(now) - (days - 1) * DAY;
  const span = days * DAY;
  return {
    start: new Date(start),
    end: new Date(now),
    prevStart: new Date(start - span),
    prevEnd: new Date(now - span),
  };
}

export interface Bucket {
  /** Sama dengan DATE_FORMAT(sent_at + 8 jam, "%Y-%m-%d[ %H]") di SQL. */
  key: string;
  label: string;
  fullLabel: string;
}

/** Format DATE_FORMAT MySQL yang cocok dengan `key` ember periode ini. */
export function bucketFormat(period: Period): string {
  return period === "hari-ini" ? "%Y-%m-%d %H" : "%Y-%m-%d";
}

/**
 * Semua ember periode, termasuk yang kosong: per jam (00.00 s.d. jam sekarang)
 * untuk "hari ini", per hari untuk periode lain.
 */
export function periodBuckets(period: Period, now: number): Bucket[] {
  const startMs = periodWindow(period, now).start.getTime();
  if (period === "hari-ini") {
    const day = dayKey(startMs);
    return Array.from({ length: wita(now).h + 1 }, (_, h) => ({
      key: `${day} ${pad(h)}`,
      label: `${pad(h)}.00`,
      fullLabel: `${pad(h)}.00–${pad(h)}.59`,
    }));
  }
  return Array.from({ length: PERIOD_META[period].days }, (_, i) => {
    const ms = startMs + i * DAY;
    const t = wita(ms);
    return {
      key: dayKey(ms),
      label: `${t.d} ${MONTHS[t.m]}`,
      fullLabel: `${WEEKDAYS[t.wd]}, ${t.d} ${MONTHS[t.m]}`,
    };
  });
}
