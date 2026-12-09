import type { Metadata } from "next";
import { AllergyIntoleranceView } from "@/app/components/modules/allergy-intolerance/AllergyIntoleranceView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "AllergyIntolerance" };

export default function AllergyIntolerancePage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <AllergyIntoleranceView env={getSatuSehatEnv()} />;
}
