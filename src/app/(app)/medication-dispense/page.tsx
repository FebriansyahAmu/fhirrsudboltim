import type { Metadata } from "next";
import { MedicationDispenseView } from "@/app/components/modules/medication-dispense/MedicationDispenseView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "MedicationDispense" };

export default function MedicationDispensePage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <MedicationDispenseView env={getSatuSehatEnv()} />;
}
