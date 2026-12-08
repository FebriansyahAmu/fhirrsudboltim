"use client";

import { MedicationRequestView } from "@/app/components/modules/medication-request/MedicationRequestView";
import { installMedicationRequestMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installMedicationRequestMock();

export function MedicationRequestPreview() {
  return <MedicationRequestView env="sandbox" />;
}
