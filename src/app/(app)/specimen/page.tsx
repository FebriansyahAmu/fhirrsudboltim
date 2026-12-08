import type { Metadata } from "next";
import { SpecimenView } from "@/app/components/modules/specimen/SpecimenView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "Specimen" };

export default function SpecimenPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <SpecimenView env={getSatuSehatEnv()} />;
}
