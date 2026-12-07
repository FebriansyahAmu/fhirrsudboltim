"use client";

import { ServiceRequestView } from "@/app/components/modules/service-request/ServiceRequestView";
import { installServiceRequestMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installServiceRequestMock();

export function ServiceRequestPreview() {
  return <ServiceRequestView env="sandbox" />;
}
