import type { OutcomeIssue } from "@/app/components/dashboard/issue";
import { Badge } from "@/components/ui/badge";

/** Daftar issue OperationOutcome Satu Sehat: pesan + severity/kode/aturan. */
export function OutcomeIssueList({ issues }: { issues: OutcomeIssue[] }) {
  return (
    <ol role="list" className="space-y-2">
      {issues.map((issue, i) => (
        <OutcomeIssueItem key={i} issue={issue} />
      ))}
    </ol>
  );
}

export function OutcomeIssueItem({ issue }: { issue: OutcomeIssue }) {
  const info = issue.severity === "information";
  return (
    <li
      className={
        info
          ? "space-y-1.5 rounded-lg border bg-muted/40 p-3"
          : "space-y-1.5 rounded-lg border border-destructive/20 bg-danger-muted/60 p-3"
      }
    >
      <p className="text-sm/5 text-pretty">{issue.message ?? "Tanpa pesan"}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {issue.severity && (
          <Badge
            variant="outline"
            className={info ? "text-muted-foreground" : "border-current/20 text-destructive"}
          >
            {issue.severity}
          </Badge>
        )}
        {issue.code && (
          <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">
            {issue.code}
          </Badge>
        )}
        {issue.rule && (
          <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">
            Aturan {issue.rule}
          </Badge>
        )}
      </div>
      {issue.expression.length > 0 && (
        <p className="font-mono text-xs break-all text-muted-foreground">{issue.expression.join(", ")}</p>
      )}
    </li>
  );
}
