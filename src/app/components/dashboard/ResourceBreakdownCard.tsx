import Link from "next/link";
import { ArrowRightIcon, LayersIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { formatNumber, formatPercent } from "./format";
import { MODULE_BY_RESOURCE } from "./lookup";
import type { ResourceRow } from "./types";

const LIMIT = 6;

/**
 * Meter list resource dengan kiriman terbanyak: nama, jumlah, bar (proporsi
 * terhadap resource terbesar, satu hue) + badge gagal bila ada.
 */
export function ResourceBreakdownCard({ resources }: { resources: ResourceRow[] }) {
  const top = resources.slice(0, LIMIT);
  const rest = resources.length - top.length;
  const max = top[0]?.total ?? 0;

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>
          <h2>Resource teratas</h2>
        </CardTitle>
        <CardDescription>
          {resources.length > 0
            ? `${resources.length} resource aktif pada periode ini`
            : "Volume kiriman per resource"}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/analytics">
              Analitik
              <ArrowRightIcon aria-hidden data-icon="inline-end" />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex-1">
        {top.length === 0 ? (
          <Empty className="h-full min-h-40 border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LayersIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>Belum ada kiriman</EmptyTitle>
              <EmptyDescription>Resource yang dikirim pada periode ini akan tampil di sini.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <ul role="list" className="-mx-2 space-y-0.5">
              {top.map((r) => {
                const mod = MODULE_BY_RESOURCE.get(r.resourceType);
                const Icon = mod?.icon;
                const failRate = r.total > 0 ? r.error / r.total : 0;
                return (
                  <li
                    key={r.resourceType}
                    className="relative grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 rounded-lg p-2 transition-colors has-[a:hover]:bg-muted/60 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/80"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {Icon && <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
                      {mod ? (
                        <Link
                          href={mod.path}
                          className="truncate text-sm font-medium outline-hidden after:absolute after:inset-0 after:rounded-lg"
                        >
                          {r.resourceType}
                        </Link>
                      ) : (
                        <span className="truncate text-sm font-medium">{r.resourceType}</span>
                      )}
                      {r.error > 0 && (
                        <Badge
                          variant="outline"
                          className="border-current/20 bg-danger-muted text-destructive tabular-nums"
                          title={`${formatPercent(failRate)} gagal`}
                        >
                          {formatNumber(r.error)} gagal
                        </Badge>
                      )}
                    </div>
                    <span className="text-sm tabular-nums">{formatNumber(r.total)}</span>
                    {/* Track = langkah lebih terang dari hue yang sama. */}
                    <div aria-hidden className="col-span-2 h-1.5 overflow-hidden rounded-full bg-primary/12">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${max > 0 ? Math.max(2, (r.total / max) * 100) : 0}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
            {rest > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                dan {rest} resource lain dengan volume lebih kecil.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
