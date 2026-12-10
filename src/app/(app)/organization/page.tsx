import type { Metadata } from "next";
import { OrganizationView } from "@/app/components/modules/organization/OrganizationView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "Organization" };

export default function OrganizationPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <OrganizationView env={getSatuSehatEnv()} />;
}
