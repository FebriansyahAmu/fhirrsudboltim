"use client";

import { ObservationView } from "@/app/components/modules/observation/ObservationView";
import { installObservationMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installObservationMock();

export function ObservationPreview() {
  return <ObservationView env="sandbox" />;
}
