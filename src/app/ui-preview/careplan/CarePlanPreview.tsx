"use client";

import { CarePlanView } from "@/app/components/modules/careplan/CarePlanView";
import { installCarePlanMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installCarePlanMock();

export function CarePlanPreview() {
  return <CarePlanView env="sandbox" />;
}
