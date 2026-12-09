import type { Metadata } from "next";
import { PatientView } from "@/app/components/modules/patient/PatientView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "Patient" };

export default function PatientPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <PatientView env={getSatuSehatEnv()} />;
}
