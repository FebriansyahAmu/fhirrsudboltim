"use client";

import { ConditionView } from "@/app/components/modules/condition/ConditionView";
import { installConditionMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installConditionMock();

export function ConditionPreview() {
  return <ConditionView env="sandbox" />;
}
