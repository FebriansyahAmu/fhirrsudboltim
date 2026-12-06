import type { ComponentProps } from "react";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";

interface RefInputProps extends ComponentProps<typeof InputGroupInput> {
  /** Awalan referensi FHIR, mis. "Patient/". */
  prefix: string;
}

/** Input ID referensi FHIR dengan awalan tetap (mis. Patient/…). */
export function RefInput({ prefix, className, ...props }: RefInputProps) {
  return (
    <InputGroup>
      <InputGroupAddon>
        <InputGroupText className="font-mono text-[11px]">{prefix}</InputGroupText>
      </InputGroupAddon>
      <InputGroupInput
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        className={["font-mono text-xs md:text-xs", className].filter(Boolean).join(" ")}
        {...props}
      />
    </InputGroup>
  );
}
