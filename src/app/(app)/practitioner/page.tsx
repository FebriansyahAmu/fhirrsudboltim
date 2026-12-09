import type { Metadata } from "next";
import { PractitionerView } from "@/app/components/modules/practitioner/PractitionerView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "Practitioner" };

export default function PractitionerPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <PractitionerView env={getSatuSehatEnv()} />;
}
