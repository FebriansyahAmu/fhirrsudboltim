import type { Metadata } from "next";
import { DiagnosticReportView } from "@/app/components/modules/diagnostic-report/DiagnosticReportView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "DiagnosticReport" };

export default function DiagnosticReportPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <DiagnosticReportView env={getSatuSehatEnv()} />;
}
