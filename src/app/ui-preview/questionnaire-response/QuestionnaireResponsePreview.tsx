"use client";

import { QuestionnaireResponseView } from "@/app/components/modules/questionnaire-response/QuestionnaireResponseView";
import { installQuestionnaireResponseMock } from "./mock-fetch";

// Pasang fetch tiruan sebelum komponen apa pun memuat data.
installQuestionnaireResponseMock();

export function QuestionnaireResponsePreview() {
  return <QuestionnaireResponseView env="sandbox" />;
}
