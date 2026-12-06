// Pratinjau halaman ClinicalImpression dengan fetch tiruan — HANYA di development.
// Tidak membaca DB dan tidak mengirim apa pun ke Satu Sehat.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClinicalImpressionPreview } from "./ClinicalImpressionPreview";

export const metadata: Metadata = {
  title: "Pratinjau ClinicalImpression",
  robots: { index: false, follow: false },
};

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="mx-auto max-w-[96rem] px-4 py-6 md:px-6">
      <ClinicalImpressionPreview />
    </main>
  );
}
