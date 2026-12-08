"use client";

import { EpisodeOfCareView } from "@/app/components/modules/episode-of-care/EpisodeOfCareView";
import { installEpisodeOfCareMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installEpisodeOfCareMock();

export function EpisodeOfCarePreview() {
  return <EpisodeOfCareView env="sandbox" />;
}
