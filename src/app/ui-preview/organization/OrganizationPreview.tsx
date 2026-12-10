"use client";

import { OrganizationView } from "@/app/components/modules/organization/OrganizationView";
import { installOrganizationMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installOrganizationMock();

export function OrganizationPreview() {
  return <OrganizationView env="sandbox" />;
}
