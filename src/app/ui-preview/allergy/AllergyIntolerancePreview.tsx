"use client";

import { AllergyIntoleranceView } from "@/app/components/modules/allergy-intolerance/AllergyIntoleranceView";
import { installAllergyIntoleranceMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installAllergyIntoleranceMock();

export function AllergyIntolerancePreview() {
  return <AllergyIntoleranceView env="sandbox" />;
}
