"use client";

import { PractitionerView } from "@/app/components/modules/practitioner/PractitionerView";
import { installPractitionerMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installPractitionerMock();

export function PractitionerPreview() {
  return <PractitionerView env="sandbox" />;
}
