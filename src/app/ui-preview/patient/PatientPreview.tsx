"use client";

import { PatientView } from "@/app/components/modules/patient/PatientView";
import { installPatientMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installPatientMock();

export function PatientPreview() {
  return <PatientView env="sandbox" />;
}
