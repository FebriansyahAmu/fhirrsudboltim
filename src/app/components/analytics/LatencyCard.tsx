import { TimerIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { formatNumber, formatPercent } from "@/app/components/dashboard/format";
import { BarList } from "./BarList";
import type { LatencyBucket } from "./types";

/**
 * Sebaran waktu respons Satu Sehat dalam ember berurutan (bukan diurutkan ulang).
 * Ember ≥ 2 dtk diberi warna peringatan + badge "Lambat" (tidak hanya warna).
 */
export function LatencyCard({ buckets }: { buckets: LatencyBucket[] }) {
  const total = buckets.reduce((s, b) => s + b.total, 0);
  const fast = buckets.slice(0, 2).reduce((s, b) => s + b.total, 0);
  const slow = buckets.filter((b) => b.slow).reduce((s, b) => s + b.total, 0);

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>
          <h2>Sebaran waktu respons</h2>
        </CardTitle>
        <CardDescription className="text-pretty">
          {total > 0 ? (
            <>
              <span className="font-medium text-foreground tabular-nums">{formatPercent(fast / total)}</span> selesai
              di bawah 500 ms
              {slow > 0 && (
                <>
                  {" "}· <span className="font-medium text-foreground tabular-nums">{formatNumber(slow)}</span> kiriman ≥ 2 dtk
                </>
              )}
            </>
          ) : (
            "Lama tunggu tiap kiriman ke Satu Sehat"
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {total > 0 ? (
          <BarList
            unit="kiriman"
            scale="max"
            items={buckets.map((b) => ({
              key: b.key,
              value: b.total,
              tone: b.slow ? "warning" : "primary",
              label: <span className="text-sm tabular-nums">{b.label}</span>,
              extra: b.slow && b.total > 0 && (
                <Badge variant="outline" className="border-current/20 bg-warning-muted text-warning">
                  Lambat
                </Badge>
              ),
            }))}
          />
        ) : (
          <Empty className="min-h-40 border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <TimerIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>Belum ada data</EmptyTitle>
              <EmptyDescription>Tidak ada kiriman pada periode ini.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
    </Card>
  );
}
