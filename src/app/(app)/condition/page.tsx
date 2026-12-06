import type { Metadata } from "next";
import { ConditionView } from "@/app/components/modules/condition/ConditionView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "Condition" };

export default function ConditionPage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <ConditionView env={getSatuSehatEnv()} />;
}
