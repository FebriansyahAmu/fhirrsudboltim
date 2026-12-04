import { formatPercent } from "./format";

interface SplitBarProps {
  success: number;
  failed: number;
  total: number;
}

/**
 * Bar tersegmen tipis (8px, tanpa teks): proporsi berhasil vs gagal dari total.
 * Angka & label ada di kartu Berhasil / Gagal di sebelahnya, jadi bar ini tidak
 * mengulangnya; nama aksesibelnya memuat kedua persentase. Sisa (status lain)
 * tampil abu-abu. Celah 2px antarsegmen memperlihatkan permukaan kartu.
 */
export function SplitBar({ success, failed, total }: SplitBarProps) {
  if (total <= 0) return null;
  const ok = success / total;
  const bad = failed / total;
  const other = Math.max(0, total - success - failed);
  const label = `${formatPercent(ok)} berhasil, ${formatPercent(bad)} gagal`;

  return (
    <div
      role="img"
      aria-label={`Proporsi kiriman: ${label}`}
      title={label}
      className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full forced-colors:border"
    >
      {/* flex-grow berbasis 0: celah 2px dihitung, total lebar tetap pas. */}
      {success > 0 && (
        <span className="h-full rounded-full bg-success" style={{ flex: `${success} 1 0` }} />
      )}
      {failed > 0 && (
        <span
          className="h-full min-w-1 rounded-full bg-destructive"
          style={{ flex: `${failed} 1 0` }}
        />
      )}
      {other > 0 && (
        <span className="h-full rounded-full bg-muted" style={{ flex: `${other} 1 0` }} />
      )}
    </div>
  );
}
