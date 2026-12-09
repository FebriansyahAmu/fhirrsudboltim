"use client";

import { DiagnosticReportView } from "@/app/components/modules/diagnostic-report/DiagnosticReportView";
import { installDiagnosticReportMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installDiagnosticReportMock();

export function DiagnosticReportPreview() {
  return <DiagnosticReportView env="sandbox" />;
}
