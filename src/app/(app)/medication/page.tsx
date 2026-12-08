import type { Metadata } from "next";
import { MedicationView } from "@/app/components/modules/medication/MedicationView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "Medication" };

export default function MedicationPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <MedicationView env={getSatuSehatEnv()} />;
}
