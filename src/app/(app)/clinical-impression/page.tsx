import type { Metadata } from "next";
import { ClinicalImpressionView } from "@/app/components/modules/clinical-impression/ClinicalImpressionView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "ClinicalImpression" };

export default function ClinicalImpressionPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <ClinicalImpressionView env={getSatuSehatEnv()} />;
}
