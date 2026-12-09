"use client";

import { MedicationDispenseView } from "@/app/components/modules/medication-dispense/MedicationDispenseView";
import { installMedicationDispenseMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installMedicationDispenseMock();

export function MedicationDispensePreview() {
  return <MedicationDispenseView env="sandbox" />;
}
