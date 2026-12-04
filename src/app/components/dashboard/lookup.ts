import { FHIR_MODULES } from "@/app/lib/constants/modules";
import type { ModuleInfo } from "@/app/lib/types/api";

/** Modul FHIR berdasarkan nama resource (delivery_logs.resource_type). */
export const MODULE_BY_RESOURCE: ReadonlyMap<string, ModuleInfo> = new Map(
  FHIR_MODULES.map((m) => [m.name, m]),
);
