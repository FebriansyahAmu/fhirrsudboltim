"use client";

import { MedicationStatementView } from "@/app/components/modules/medication-statement/MedicationStatementView";
import { installMedicationStatementMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installMedicationStatementMock();

export function MedicationStatementPreview() {
  return <MedicationStatementView env="sandbox" />;
}
