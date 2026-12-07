"use client";

import { CompositionView } from "@/app/components/modules/composition/CompositionView";
import { installCompositionMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installCompositionMock();

export function CompositionPreview() {
  return <CompositionView env="sandbox" />;
}
