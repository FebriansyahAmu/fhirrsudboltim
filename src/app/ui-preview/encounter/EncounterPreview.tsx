"use client";

import { EncounterView } from "@/app/components/modules/encounter/EncounterView";
import { installEncounterMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installEncounterMock();

export function EncounterPreview() {
  return <EncounterView env="sandbox" />;
}
