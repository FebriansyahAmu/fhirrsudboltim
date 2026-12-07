import type { Metadata } from "next";
import { EncounterView } from "@/app/components/modules/encounter/EncounterView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "Encounter" };

export default function EncounterPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <EncounterView env={getSatuSehatEnv()} />;
}
