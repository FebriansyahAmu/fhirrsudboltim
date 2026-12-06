import type { ReactNode } from "react";
import { FieldDescription, FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import { cn } from "@/lib/utils";

interface FormSectionProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Kelompok field bertajuk (fieldset + legend) — struktur form terbaca pembaca layar. */
export function FormSection({ title, description, children, className }: FormSectionProps) {
  return (
    <FieldSet className={cn("gap-3", className)}>
      <FieldLegend variant="label" className="mb-2.5 font-heading">
        {title}
      </FieldLegend>
      {description && <FieldDescription className="-mt-1 text-xs">{description}</FieldDescription>}
      <FieldGroup className="gap-3">{children}</FieldGroup>
    </FieldSet>
  );
}
