import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { TONE_CLASS, classMeta, statusMeta } from "./encounter-options";

/**
 * Chip status Encounter: ikon + label Indonesia + warna status (bukan warna
 * saja). Kode FHIR asli tetap tersedia lewat `title`.
 */
export function EncounterStatusBadge({ value, className }: { value: string | null | undefined; className?: string }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  const meta = statusMeta(value);
  if (!meta) {
    return (
      <Badge variant="secondary" className={cn("font-mono font-normal", className)}>
        {value}
      </Badge>
    );
  }
  const Icon = meta.icon;
  return (
    <Badge variant="secondary" title={value} className={cn("font-medium", TONE_CLASS[meta.tone], className)}>
      <Icon aria-hidden data-icon="inline-start" />
      {meta.label}
    </Badge>
  );
}

/** Chip kelas kunjungan (netral): ikon + label, mis. "IGD", "Rawat inap". */
export function EncounterClassBadge({ value, className }: { value: string | null | undefined; className?: string }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  const meta = classMeta(value);
  if (!meta) {
    return (
      <Badge variant="secondary" className={cn("font-mono font-normal", className)}>
        {value}
      </Badge>
    );
  }
  const Icon = meta.icon;
  return (
    <Badge variant="secondary" title={meta.value} className={cn("font-normal", className)}>
      <Icon aria-hidden data-icon="inline-start" className="text-muted-foreground" />
      {meta.label}
    </Badge>
  );
}
