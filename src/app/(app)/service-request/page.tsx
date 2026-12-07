import type { Metadata } from "next";
import { ServiceRequestView } from "@/app/components/modules/service-request/ServiceRequestView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "ServiceRequest" };

export default function ServiceRequestPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <ServiceRequestView env={getSatuSehatEnv()} />;
}
