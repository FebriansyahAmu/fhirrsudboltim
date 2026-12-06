"use client";

import { ClinicalImpressionView } from "@/app/components/modules/clinical-impression/ClinicalImpressionView";
import { installClinicalImpressionMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installClinicalImpressionMock();

export function ClinicalImpressionPreview() {
  return <ClinicalImpressionView env="sandbox" />;
}
