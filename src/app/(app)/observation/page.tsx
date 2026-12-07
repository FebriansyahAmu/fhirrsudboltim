import type { Metadata } from "next";
import { ObservationView } from "@/app/components/modules/observation/ObservationView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "Observation" };

export default function ObservationPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <ObservationView env={getSatuSehatEnv()} />;
}
