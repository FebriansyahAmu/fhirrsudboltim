import { memo } from "react";
import { cn } from "@/lib/utils";

type TokenKind = "key" | "string" | "number" | "boolean" | "null" | "punct" | "space" | "other";

const PATTERNS: [RegExp, TokenKind][] = [
  [/^"(?:[^"\\]|\\.)*"(?=\s*:)/, "key"],
  [/^"(?:[^"\\]|\\.)*"/, "string"],
  [/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, "number"],
  [/^(?:true|false)/, "boolean"],
  [/^null/, "null"],
  [/^[{}[\],:]/, "punct"],
  [/^\s+/, "space"],
  [/^[^\s"{}[\],:]+/, "other"],
];

// Warna token dari tema (kontras terjaga di terang & gelap).
const TONE: Record<TokenKind, string> = {
  key: "text-info",
  string: "text-success",
  number: "text-warning",
  boolean: "text-autofill",
  null: "text-destructive",
  punct: "text-muted-foreground",
  space: "",
  other: "text-foreground",
};

function tokenize(line: string): { text: string; kind: TokenKind }[] {
  const out: { text: string; kind: TokenKind }[] = [];
  let rest = line;
  while (rest.length > 0) {
    let hit = false;
    for (const [re, kind] of PATTERNS) {
      const m = re.exec(rest);
      if (m) {
        out.push({ text: m[0], kind });
        rest = rest.slice(m[0].length);
        hit = true;
        break;
      }
    }
    if (!hit) {
      out.push({ text: rest[0], kind: "other" });
      rest = rest.slice(1);
    }
  }
  return out;
}

interface JsonViewProps {
  /** Teks JSON yang sudah diformat (indentasi 2 spasi). */
  code: string;
  /** Nama aksesibel area gulir, mis. "Payload CarePlan". */
  label: string;
  lineNumbers?: boolean;
  className?: string;
}

/**
 * Penampil JSON berwarna — dirender sebagai node React (bukan innerHTML),
 * jadi isi respons dari luar tidak pernah dieksekusi. Area gulir bisa
 * difokus agar bisa digulir dengan keyboard.
 */
export const JsonView = memo(function JsonView({
  code,
  label,
  lineNumbers = true,
  className,
}: JsonViewProps) {
  const lines = code.split("\n");
  return (
    <pre
      tabIndex={0}
      aria-label={label}
      className={cn(
        "overflow-auto font-mono text-xs/5 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/80 focus-visible:ring-inset",
        className,
      )}
    >
      <code className="table min-w-full">
        {lines.map((line, i) => (
          <span key={i} className="table-row">
            {lineNumbers && (
              <span
                aria-hidden
                className="table-cell w-0 pr-4 text-right text-muted-foreground/60 tabular-nums select-none"
              >
                {i + 1}
              </span>
            )}
            <span className="table-cell whitespace-pre-wrap break-all">
              {tokenize(line).map((t, j) =>
                t.kind === "space" ? (
                  t.text
                ) : (
                  <span key={j} className={TONE[t.kind]}>
                    {t.text}
                  </span>
                ),
              )}
              {"\n"}
            </span>
          </span>
        ))}
      </code>
    </pre>
  );
});

/** JSON.stringify aman: tidak pernah melempar (siklus/BigInt → pesan). */
export function toPrettyJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? "";
  } catch {
    return "/* JSON tidak dapat ditampilkan */";
  }
}
