// Pratinjau halaman Practitioner dengan fetch tiruan — HANYA di development.
// Tidak membaca DB, tidak menulis SIMGOS, dan tidak mengirim apa pun ke Satu Sehat.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PractitionerPreview } from "./PractitionerPreview";

export const metadata: Metadata = {
  title: "Pratinjau Practitioner",
  robots: { index: false, follow: false },
};

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="mx-auto max-w-[96rem] px-4 py-6 md:px-6">
      <PractitionerPreview />
    </main>
  );
}
