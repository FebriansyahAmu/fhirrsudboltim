import { FileCheck2Icon, FileClockIcon, FilePenLineIcon, FileXIcon } from "lucide-react";
import type { ChoiceOption } from "@/app/components/modules/form/ChoiceField";
import type { CompositionStatus } from "@/app/lib/schemas/composition.schema";

export const LOINC_SYSTEM = "http://loinc.org";

/** Jenis dokumen bawaan (contoh resmi Satu Sehat): resume medis pulang. */
export const DEFAULT_TYPE = { code: "18842-5", display: "Discharge summary" } as const;
/** Kategori tetap pada contoh resmi Satu Sehat. */
export const CATEGORY = { code: "LP173421-1", display: "Report" } as const;

export const STATUS_OPTIONS: readonly ChoiceOption<CompositionStatus>[] = [
  { value: "preliminary", label: "Pendahuluan", icon: FileClockIcon },
  { value: "final", label: "Final", icon: FileCheck2Icon },
  { value: "amended", label: "Diubah", icon: FilePenLineIcon },
  { value: "entered-in-error", label: "Salah input", icon: FileXIcon },
];

export const STATUS_LABEL: Record<string, string> = Object.fromEntries(
  STATUS_OPTIONS.map((o) => [o.value, o.label]),
);

export const STATUS_HINT: Record<CompositionStatus, string> = {
  preliminary: "preliminary — draf, isi belum lengkap atau belum diverifikasi",
  final: "final — dokumen lengkap dan sudah diverifikasi",
  amended: "amended — dokumen final yang kemudian diubah",
  "entered-in-error": "entered-in-error — dokumen dibuat karena kesalahan",
};

/**
 * ID Organization Satu Sehat (custodian & sistem identifier). Dibaca dari
 * `NEXT_PUBLIC_SATU_SEHAT_ORG_ID` saat build — boleh terbuka di klien.
 */
export const ORG_ID = process.env.NEXT_PUBLIC_SATU_SEHAT_ORG_ID ?? "";

export const identifierSystem = (orgId: string) =>
  `http://sys-ids.kemkes.go.id/composition/${orgId || "ORG_ID_NOT_SET"}`;
