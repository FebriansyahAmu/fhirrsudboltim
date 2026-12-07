import type { Metadata } from "next";
import { CompositionView } from "@/app/components/modules/composition/CompositionView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "Composition" };

export default function CompositionPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <CompositionView env={getSatuSehatEnv()} />;
}
