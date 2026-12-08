import { ClipboardPlusIcon, FileChartColumnIcon, MicroscopeIcon, TestTubeIcon } from "lucide-react";
import { StageChain, type ChainStage } from "@/app/components/modules/StageChain";

export type LabStage = "ServiceRequest" | "Specimen" | "Observation" | "DiagnosticReport";

const CHAIN: readonly (ChainStage & { label: LabStage })[] = [
  { label: "ServiceRequest", hint: "permintaan", href: "/service-request", icon: ClipboardPlusIcon },
  { label: "Specimen", hint: "spesimen", href: "/specimen", icon: TestTubeIcon },
  { label: "Observation", hint: "hasil lab", href: "/observation", icon: MicroscopeIcon },
  { label: "DiagnosticReport", hint: "laporan lab", href: "/diagnostic-report", icon: FileChartColumnIcon },
];

/** Rantai lab: tiap tahap dibangun SIMGOS setelah tahap sebelumnya terkirim. */
export function LabChain({ current, className }: { current: LabStage; className?: string }) {
  return (
    <StageChain
      stages={CHAIN}
      current={current}
      label="Rantai lab"
      lead="Rantai lab — tiap tahap dibangun SIMGOS setelah tahap sebelumnya terkirim:"
      className={className}
    />
  );
}
