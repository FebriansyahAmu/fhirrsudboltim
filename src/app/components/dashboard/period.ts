// Periode dashboard — dipakai server (DAL) dan klien (pemilih periode).

export const PERIODS = ["hari-ini", "7-hari", "30-hari"] as const;
export type Period = (typeof PERIODS)[number];

export const DEFAULT_PERIOD: Period = "7-hari";

interface PeriodMeta {
  /** Label tombol pemilih. */
  label: string;
  /** Jumlah hari kalender (termasuk hari ini). */
  days: number;
  /** Pembanding untuk badge delta: "dibanding …". */
  compare: string;
  /** Keterangan grafik tren. */
  granularity: string;
}

export const PERIOD_META: Record<Period, PeriodMeta> = {
  "hari-ini": {
    label: "Hari ini",
    days: 1,
    compare: "kemarin di jam yang sama",
    granularity: "Per jam hari ini (WITA)",
  },
  "7-hari": {
    label: "7 hari",
    days: 7,
    compare: "7 hari sebelumnya",
    granularity: "Per hari, 7 hari terakhir",
  },
  "30-hari": {
    label: "30 hari",
    days: 30,
    compare: "30 hari sebelumnya",
    granularity: "Per hari, 30 hari terakhir",
  },
};

export function isPeriod(v: unknown): v is Period {
  return typeof v === "string" && (PERIODS as readonly string[]).includes(v);
}

export function normalizePeriod(v: unknown): Period {
  const first = Array.isArray(v) ? v[0] : v;
  return isPeriod(first) ? first : DEFAULT_PERIOD;
}
