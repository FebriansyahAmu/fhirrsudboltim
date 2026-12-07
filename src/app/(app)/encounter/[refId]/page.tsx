import type { Metadata } from "next";
import { EncounterDetailView } from "@/app/components/modules/encounter/EncounterDetailView";

type Params = { params: Promise<{ refId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { refId } = await params;
  return { title: `Kunjungan ${refId}` };
}

/**
 * Rincian satu kunjungan: seluruh resource klinis anak (Condition, Observation,
 * Procedure, MedicationRequest, dst.) dari SIMGOS berdasarkan No. Pendaftaran.
 * KEAMANAN: read-only — API memvalidasi refId dan hanya menjalankan SELECT.
 */
export default async function EncounterDetailPage({ params }: Params) {
  const { refId } = await params;
  return <EncounterDetailView refId={refId} />;
}
