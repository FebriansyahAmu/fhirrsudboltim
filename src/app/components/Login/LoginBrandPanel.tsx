// Panel merek sisi kiri login (lg+). Server component statis.
// Memakai token `.dark` dari globals.css agar warnanya satu sistem dengan
// tema gelap (Fase 8), bukan hex lepas.
import Image from "next/image";
import { HistoryIcon, ScanLineIcon, SendIcon, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: SendIcon,
    title: "Kirim resource FHIR",
    text: "POST, GET, PUT, dan PATCH langsung ke Satu Sehat.",
  },
  {
    icon: HistoryIcon,
    title: "Riwayat tercatat",
    text: "Log pengiriman dan audit tersimpan per pengguna.",
  },
  {
    icon: ScanLineIcon,
    title: "Utilitas DICOM",
    text: "Konversi gambar, patch ACSN, dan kirim ke router.",
  },
];

export default function LoginBrandPanel() {
  return (
    <aside className="dark relative isolate hidden flex-col justify-between overflow-hidden bg-background p-12 text-foreground lg:flex xl:p-16">
      {/* Grid halus yang memudar dari pojok kiri atas, plus cahaya teal lembut. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] bg-size-[48px_48px] [mask-image:radial-gradient(ellipse_80%_70%_at_0%_0%,black,transparent)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(55%_45%_at_0%_0%,color-mix(in_oklch,var(--primary)_22%,transparent),transparent)]"
      />

      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-xl bg-white">
          <Image src="/ehis-logo.svg" alt="" width={28} height={28} />
        </span>
        <span className="grid leading-tight">
          <span className="font-semibold">
            Satu Sehat <span className="text-primary">BOLTIM</span>
          </span>
          <span className="text-sm text-muted-foreground">
            RSUD Bolaang Mongondow Timur
          </span>
        </span>
      </div>

      <div className="max-w-md">
        <p className="text-4xl/tight font-semibold tracking-tight text-balance">
          Integrasi data <span className="text-primary">FHIR R4</span> ke Satu
          Sehat dalam satu dashboard.
        </p>
        <p className="mt-4 text-pretty text-muted-foreground">
          Kelola pengiriman resource, pantau riwayat, dan jalankan utilitas
          DICOM. Aman, tercatat, dan sesuai standar Kemenkes RI.
        </p>

        <ul className="mt-10 grid gap-5">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-accent text-accent-foreground">
                <Icon aria-hidden className="size-4" />
              </span>
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">{title}</span>
                <span className="text-sm text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex items-center justify-between gap-4 text-sm text-muted-foreground">
        <span>© 2026 RSUD Bolaang Mongondow Timur</span>
        <Badge variant="outline" className="text-muted-foreground">
          FHIR R4 · Kemenkes RI
        </Badge>
      </div>
    </aside>
  );
}
