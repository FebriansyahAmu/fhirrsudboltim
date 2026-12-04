import type { Metadata } from "next";
import { CarePlanView } from "@/app/components/modules/careplan/CarePlanView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "CarePlan" };

export default function CarePlanPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <CarePlanView env={getSatuSehatEnv()} />;
}
