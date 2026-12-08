import Link from "next/link";
import {
  ArrowRightIcon,
  ClipboardPlusIcon,
  FileChartColumnIcon,
  MicroscopeIcon,
  TestTubeIcon,
  type LucideIcon,
} from "lucide-react";

export type LabStage = "ServiceRequest" | "Specimen" | "Observation" | "DiagnosticReport";

const CHAIN: readonly { label: LabStage; hint: string; href: string; icon: LucideIcon }[] = [
  { label: "ServiceRequest", hint: "permintaan", href: "/service-request", icon: ClipboardPlusIcon },
  { label: "Specimen", hint: "spesimen", href: "/specimen", icon: TestTubeIcon },
  { label: "Observation", hint: "hasil lab", href: "/observation", icon: MicroscopeIcon },
  { label: "DiagnosticReport", hint: "laporan lab", href: "/diagnostic-report", icon: FileChartColumnIcon },
];

/**
 * Rantai lab: tiap tahap dibangun SIMGOS setelah tahap sebelumnya terkirim.
 * Tahap halaman ini disorot (`aria-current`), tahap lain bertaut ke halamannya.
 */
export function LabChain({ current, className }: { current: LabStage; className?: string }) {
  return (
    <div className={className ?? "space-y-1.5 pl-9.5"}>
      <p className="text-xs text-muted-foreground">
        Rantai lab — tiap tahap dibangun SIMGOS setelah tahap sebelumnya terkirim:
      </p>
      <ol aria-label="Rantai lab" className="flex flex-wrap items-center gap-1.5">
        {CHAIN.map((s, i) => {
          const Icon = s.icon;
          const here = s.label === current;
          const body = (
            <>
              <Icon aria-hidden className="size-3.5 shrink-0" />
              <span className="font-medium">{s.label}</span>
              <span className={here ? "text-accent-foreground/70" : "text-muted-foreground"}>
                · {here ? "halaman ini" : s.hint}
              </span>
            </>
          );
          return (
            <li key={s.label} className="flex items-center gap-1.5">
              {here ? (
                <span
                  aria-current="page"
                  className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2 py-1 text-xs text-accent-foreground"
                >
                  {body}
                </span>
              ) : (
                <Link
                  href={s.href}
                  className="inline-flex items-center gap-1.5 rounded-md bg-muted/60 px-2 py-1 text-xs text-foreground underline-offset-2 outline-hidden hover:bg-accent hover:text-accent-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/80 dark:bg-input/30"
                >
                  {body}
                </Link>
              )}
              {i < CHAIN.length - 1 && <ArrowRightIcon aria-hidden className="size-3 text-muted-foreground" />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
