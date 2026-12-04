// Pesan OperationOutcome Satu Sehat → teks ringkas + nomor aturan.
// Contoh: "Reference is mandatory : Observation.encounter (RuleNumber: 10130)"
//      → { message: "Reference is mandatory: Observation.encounter", rule: "10130" }

const RULE = /\s*\(RuleNumber:\s*(\d+)\)\s*$/i;

export function parseIssueMessage(raw: string | null | undefined): {
  message: string | null;
  rule: string | null;
} {
  if (!raw || raw === "null") return { message: null, rule: null };
  const m = raw.match(RULE);
  const message = raw
    .replace(RULE, "")
    .replace(/\s+:\s+/g, ": ")
    .trim();
  return { message: message || null, rule: m?.[1] ?? null };
}

export interface OutcomeIssue {
  severity: string | null;
  code: string | null;
  message: string | null;
  rule: string | null;
  expression: string[];
}

/** Ambil daftar issue dari respons (OperationOutcome) dengan aman. */
export function readOutcomeIssues(response: unknown): OutcomeIssue[] {
  if (!response || typeof response !== "object") return [];
  const issues = (response as { issue?: unknown }).issue;
  if (!Array.isArray(issues)) return [];
  return issues.slice(0, 20).map((raw) => {
    const i = (raw ?? {}) as Record<string, unknown>;
    const details = (i.details ?? {}) as { text?: unknown };
    const text =
      typeof details.text === "string"
        ? details.text
        : typeof i.diagnostics === "string"
          ? i.diagnostics
          : null;
    const { message, rule } = parseIssueMessage(text);
    return {
      severity: typeof i.severity === "string" ? i.severity : null,
      code: typeof i.code === "string" ? i.code : null,
      message,
      rule,
      expression: Array.isArray(i.expression)
        ? i.expression.filter((e): e is string => typeof e === "string")
        : [],
    };
  });
}
