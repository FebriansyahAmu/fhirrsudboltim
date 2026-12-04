import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cn } from "@/lib/utils";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// Geist Sans + Geist Mono — sama dengan situs ui.shadcn.com. next/font
// memasang fallback ber-size-adjust otomatis → tanpa layout shift saat swap.
const geistSans = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    template: "%s | Satu Sehat Integration",
    default: "Satu Sehat Integration",
  },
  description: "Platform integrasi data FHIR R4 ke Satu Sehat Kemenkes RI",
  robots: { index: false, follow: false },
};

// Hanya tema terang sampai pengalih tema (Fase 8) — <meta name="color-scheme">.
export const viewport: Viewport = {
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      className={cn(geistSans.variable, geistMono.variable)}
      suppressHydrationWarning
    >
      <body>
        {/* Jeda 300 ms: toolbar padat tidak "berkedip" tooltip saat kursor lewat. */}
        <TooltipProvider delayDuration={300}>{children}</TooltipProvider>
        {/* theme="light" eksplisit: tanpa ThemeProvider, sonner ikut tema OS. */}
        <Toaster theme="light" position="bottom-right" />
      </body>
    </html>
  );
}
