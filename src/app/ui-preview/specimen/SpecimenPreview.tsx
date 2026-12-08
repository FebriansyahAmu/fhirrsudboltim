"use client";

import { SpecimenView } from "@/app/components/modules/specimen/SpecimenView";
import { installSpecimenMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installSpecimenMock();

export function SpecimenPreview() {
  return <SpecimenView env="sandbox" />;
}
