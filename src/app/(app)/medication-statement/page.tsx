import type { Metadata } from "next";
import { MedicationStatementView } from "@/app/components/modules/medication-statement/MedicationStatementView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "MedicationStatement" };

export default function MedicationStatementPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <MedicationStatementView env={getSatuSehatEnv()} />;
}
