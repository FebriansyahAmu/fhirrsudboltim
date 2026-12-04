import { CircleCheckIcon, CircleXIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { formatNumber } from "@/app/components/dashboard/format";
import { BarList } from "./BarList";
import type { CodeCount } from "./types";

const REASON: Record<string, string> = {
  "200": "OK",
  "201": "Created",
  "204": "No Content",
  "400": "Bad Request",
  "401": "Unauthorized",
  "403": "Forbidden",
  "404": "Not Found",
  "409": "Conflict",
  "412": "Precondition Failed",
  "422": "Unprocessable Entity",
  "429": "Too Many Requests",
  "500": "Internal Server Error",
  "502": "Bad Gateway",
  "503": "Service Unavailable",
  "504": "Gateway Timeout",
};

interface StatusCodesCardProps {
  statuses: CodeCount[];
  methods: CodeCount[];
  total: number;
}

/** Jawaban Satu Sehat per kode HTTP (ikon + kode + alasan) dan porsi metode. */
export function StatusCodesCard({ statuses, methods, total }: StatusCodesCardProps) {
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>
          <h2>Kode status & metode</h2>
        </CardTitle>
        <CardDescription>
          {total > 0 ? `Jawaban Satu Sehat untuk ${formatNumber(total)} kiriman` : "Belum ada kiriman pada periode ini"}
        </CardDescription>
      </CardHeader>
      {total > 0 && (
        <CardContent className="space-y-4">
          <section aria-label="Kode status HTTP">
            <BarList
              unit="kiriman"
              scale="total"
              items={statuses.map((s) => {
                const ok = Number(s.code) < 400;
                const Icon = ok ? CircleCheckIcon : CircleXIcon;
                return {
                  key: s.code,
                  value: s.total,
                  tone: ok ? "success" : "danger",
                  label: (
                    <>
                      <Icon aria-hidden className={ok ? "size-4 text-success" : "size-4 text-destructive"} />
                      <span className="font-mono text-sm font-medium tabular-nums">
                        <span className="sr-only">{ok ? "Berhasil, kode" : "Gagal, kode"} </span>
                        {s.code}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">{REASON[s.code] ?? "Kode lain"}</span>
                    </>
                  ),
                };
              })}
            />
          </section>

          <Separator />

          <section aria-labelledby="metode-http" className="space-y-2.5">
            <h3 id="metode-http" className="text-xs font-medium text-muted-foreground">
              Metode HTTP
            </h3>
            <BarList
              unit="kiriman"
              scale="total"
              items={methods.map((m) => ({
                key: m.code,
                value: m.total,
                tone: "muted",
                label: <span className="font-mono text-xs font-medium">{m.code}</span>,
              }))}
            />
          </section>
        </CardContent>
      )}
    </Card>
  );
}
