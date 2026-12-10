"use client";

import { LocationView } from "@/app/components/modules/location/LocationView";
import { installLocationMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installLocationMock();

export function LocationPreview() {
  return <LocationView env="sandbox" />;
}
