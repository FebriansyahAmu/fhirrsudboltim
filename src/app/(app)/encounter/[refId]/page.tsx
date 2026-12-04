/**
 * app/encounter/[refId]/page.tsx
 *
 * Halaman "Detail Encounter": rincian seluruh resource klinis anak
 * (Condition, Observation, Procedure, MedicationRequest, dst.) untuk
 * satu kunjungan, di-fetch dari SIMGOS berdasarkan No. Pendaftaran.
 * 🔒 Read-only.
 */

"use client";

import { useParams } from "next/navigation";
import EncounterDetailView from "@/app/components/ihs/EncounterDetailView";

export default function EncounterDetailPage() {
  const params = useParams<{ refId: string }>();
  const refId = params?.refId ?? "";

  return (
    <>
      <EncounterDetailView refId={refId} />
    </>
  );
}
