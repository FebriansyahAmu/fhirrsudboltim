// Bentuk data Analitik yang dikirim server → komponen (semua serializable).

import type { FailureCause, PeriodTotals } from "@/app/components/dashboard/types";
import type { AnalyticsPeriod } from "./filters";

export interface DailyPoint {
  /** "2026-12-04" (WITA). */
  key: string;
  /** "4 Des". */
  label: string;
  /** "Kamis, 4 Des". */
  fullLabel: string;
  total: number;
  success: number;
  error: number;
  avgMs: number | null;
  /** Porsi berhasil 0..1; null bila tidak ada kiriman hari itu. */
  rate: number | null;
}

export interface ResourcePerf {
  resourceType: string;
  total: number;
  success: number;
  error: number;
  avgMs: number | null;
  /** ISO; null bila tidak ada kiriman pada periode. */
  lastAt: string | null;
}

export interface CodeCount {
  /** Kode status HTTP atau metode, mis. 201 / "POST". */
  code: string;
  total: number;
}

export interface LatencyBucket {
  key: string;
  /** "< 250 ms", "250–500 ms", … */
  label: string;
  total: number;
  /** Ember lambat (≥ 2 dtk) diberi penekanan. */
  slow: boolean;
}

export interface AnalyticsData {
  period: AnalyticsPeriod;
  /** Filter resource aktif (null = semua). */
  resource: string | null;
  generatedAt: string;
  current: PeriodTotals;
  previous: PeriodTotals;
  series: DailyPoint[];
  /** Semua resource pada periode (TIDAK disaring resource — tabel ini pemilihnya). */
  resources: ResourcePerf[];
  failures: FailureCause[];
  failureTotal: number;
  statuses: CodeCount[];
  methods: CodeCount[];
  /** heatmap[hari][jam]: hari 0 = Senin … 6 = Minggu, jam 0..23 (WITA). */
  heatmap: number[][];
  latency: LatencyBucket[];
  lastActivityAt: string | null;
}

export interface NotesModuleCount {
  /** Slug modul Monitor SIMGOS, mis. "servicerequest-lab". */
  module: string;
  total: number;
  /** Jumlah bertanda "Perlu koreksi". */
  merah: number;
}

export interface AnalyticsNotes {
  total: number;
  byMark: { merah: number; kuning: number; hijau: number; biru: number; tanpa: number };
  byModule: NotesModuleCount[];
}
