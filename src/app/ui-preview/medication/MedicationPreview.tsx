"use client";

import { MedicationView } from "@/app/components/modules/medication/MedicationView";
import { installMedicationMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installMedicationMock();

export function MedicationPreview() {
  return <MedicationView env="sandbox" />;
}
