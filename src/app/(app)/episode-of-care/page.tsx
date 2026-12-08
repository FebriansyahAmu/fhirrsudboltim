import type { Metadata } from "next";
import { EpisodeOfCareView } from "@/app/components/modules/episode-of-care/EpisodeOfCareView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "EpisodeOfCare" };

export default function EpisodeOfCarePage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <EpisodeOfCareView env={getSatuSehatEnv()} />;
}
