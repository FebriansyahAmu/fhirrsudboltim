// Pratinjau rincian kunjungan dengan fetch tiruan — HANYA di development.
// /ui-preview/encounter/<No. Pendaftaran> · "kosong" = tanpa resource ·
// "404" = tidak ditemukan · "galat" = 502.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EncounterDetailPreview } from "./EncounterDetailPreview";

export const metadata: Metadata = {
  title: "Pratinjau Rincian Encounter",
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ refId: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { refId } = await params;
  return (
    <main className="mx-auto max-w-[96rem] px-4 py-6 md:px-6">
      <EncounterDetailPreview refId={refId} />
    </main>
  );
}
