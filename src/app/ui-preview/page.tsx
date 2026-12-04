// Pratinjau design system (Fase 1 redesign shadcn) — HANYA di development.
// Tidak memuat data apa pun; di production rute ini 404.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import UiPreview from "./UiPreview";

export const metadata: Metadata = {
  title: "Pratinjau UI",
  robots: { index: false, follow: false },
};

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <UiPreview />;
}
