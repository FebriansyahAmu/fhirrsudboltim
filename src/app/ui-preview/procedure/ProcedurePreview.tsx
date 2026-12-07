"use client";

import { ProcedureView } from "@/app/components/modules/procedure/ProcedureView";
import { installProcedureMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installProcedureMock();

export function ProcedurePreview() {
  return <ProcedureView env="sandbox" />;
}
