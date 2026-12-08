import type { Metadata } from "next";
import { QuestionnaireResponseView } from "@/app/components/modules/questionnaire-response/QuestionnaireResponseView";
import { getSatuSehatEnv } from "@/app/lib/satusehat-env";

export const metadata: Metadata = { title: "QuestionnaireResponse" };

export default function QuestionnaireResponsePage() {
  // Hanya label lingkungan yang dikirim ke klien — URL tetap di server.
  return <QuestionnaireResponseView env={getSatuSehatEnv()} />;
}
