import type { Metadata } from "next";
import { ProcedureView } from "@/app/components/modules/procedure/ProcedureView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "Procedure" };

export default function ProcedurePage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <ProcedureView env={getSatuSehatEnv()} />;
}
