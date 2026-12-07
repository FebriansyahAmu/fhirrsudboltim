"use client";

import { EncounterDetailView } from "@/app/components/modules/encounter/EncounterDetailView";
import { installEncounterDetailMock } from "../mock-fetch";

// Pasang fetch tiruan sebelum komponen memuat data.
installEncounterDetailMock();

export function EncounterDetailPreview({ refId }: { refId: string }) {
  return <EncounterDetailView refId={refId} />;
}
