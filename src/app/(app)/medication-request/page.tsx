import type { Metadata } from "next";
import { MedicationRequestView } from "@/app/components/modules/medication-request/MedicationRequestView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "MedicationRequest" };

export default function MedicationRequestPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <MedicationRequestView env={getSatuSehatEnv()} />;
}
