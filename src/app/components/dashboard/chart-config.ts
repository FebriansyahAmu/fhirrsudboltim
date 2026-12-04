import type { ChartConfig } from "@/components/ui/chart";

// Warna status berhasil/gagal untuk grafik (dicek dengan validator palet dataviz:
// ΔE CVD 8,4 di mode terang, lolos di mode gelap). Identitas tidak hanya warna:
// legenda, urutan tumpukan tetap, tooltip, dan tabel alternatif.
export const STATUS_CHART_CONFIG = {
  success: {
    label: "Berhasil",
    theme: { light: "var(--success)", dark: "oklch(59.6% 0.145 163.225)" },
  },
  error: {
    label: "Gagal",
    theme: { light: "var(--destructive)", dark: "oklch(63.7% 0.237 25.331)" },
  },
} satisfies ChartConfig;
