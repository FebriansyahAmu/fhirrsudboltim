import Link from "next/link";
import { CircleCheckIcon, CircleXIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { formatNumber, formatPercent, formatRelative } from "./format";
import { MODULE_BY_RESOURCE } from "./lookup";
import type { FailureCause } from "./types";

interface AttentionCardProps {
  failures: FailureCause[];
  failureTotal: number;
  title?: string;
  description?: string;
}

/**
 * Penyebab gagal teratas pada periode: pesan OperationOutcome dikelompokkan,
 * dengan jumlah & porsinya. Tiap baris membuka modul resource-nya.
 */
export function AttentionCard({
  failures,
  failureTotal,
  title = "Perlu perhatian",
  description = "Penyebab gagal terbanyak dari Satu Sehat",
}: AttentionCardProps) {
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
        {failureTotal > 0 && (
          <CardAction>
            <Badge variant="outline" className="border-current/20 bg-danger-muted text-destructive tabular-nums">
              {formatNumber(failureTotal)} gagal
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex-1">
        {failures.length === 0 ? (
          <Empty className="h-full min-h-40 border">
            <EmptyHeader>
              <EmptyMedia variant="icon" className="bg-success-muted text-success">
                <CircleCheckIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>Tidak ada kiriman gagal</EmptyTitle>
              <EmptyDescription>Semua kiriman pada periode ini diterima Satu Sehat.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ol role="list" className="-mx-2 space-y-0.5">
            {failures.map((f) => {
              const mod = MODULE_BY_RESOURCE.get(f.resourceType);
              const share = failureTotal > 0 ? f.total / failureTotal : 0;
              return (
                <li
                  key={`${f.resourceType}-${f.statusCode}-${f.message}`}
                  className="group/cause relative flex gap-3 rounded-lg p-2 transition-colors has-[a:hover]:bg-muted/60 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/80"
                >
                  <CircleXIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="line-clamp-2 text-sm/5 text-pretty" title={f.message}>
                      {f.message}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      {mod ? (
                        <Link
                          href={mod.path}
                          className="font-medium text-foreground outline-hidden after:absolute after:inset-0 after:rounded-lg"
                        >
                          {f.resourceType}
                        </Link>
                      ) : (
                        <span className="font-medium text-foreground">{f.resourceType}</span>
                      )}
                      {f.rule && (
                        <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">
                          <span className="sr-only">Aturan </span>
                          {f.rule}
                        </Badge>
                      )}
                      <span className="font-mono">HTTP {f.statusCode}</span>
                      <span aria-hidden>·</span>
                      <span>terakhir {formatRelative(f.lastAt)}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-semibold tabular-nums">{formatNumber(f.total)}×</div>
                    <div className="text-xs text-muted-foreground tabular-nums">{formatPercent(share)}</div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
