import type { Metadata } from "next";
import { LocationView } from "@/app/components/modules/location/LocationView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "Location" };

export default function LocationPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <LocationView env={getSatuSehatEnv()} />;
}
