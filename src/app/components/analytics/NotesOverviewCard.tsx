import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { MarkTiles } from "@/app/components/dashboard/NotesCard";
import { formatNumber } from "@/app/components/dashboard/format";
import { BarList } from "./BarList";
import type { AnalyticsNotes } from "./types";

/**
 * Catatan operator di Monitor SIMGOS (global, kondisi saat ini): per tanda
 * dan modul dengan catatan terbanyak. Tiap modul menuju halaman Monitor-nya.
 */
export function NotesOverviewCard({ notes }: { notes: AnalyticsNotes | null }) {
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>
          <h3>Catatan operator</h3>
        </CardTitle>
        <CardDescription>
          {notes ? `${formatNumber(notes.total)} baris bercatatan di Monitor SIMGOS` : "Ringkasan tidak tersedia"}
        </CardDescription>
        <CardAction>
          <Badge variant="outline" className="text-muted-foreground">
            Saat ini
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        {notes && (
          <>
            <MarkTiles byMark={notes.byMark} />
            {notes.byModule.length > 0 && (
              <>
                <Separator />
                <section aria-labelledby="catatan-modul" className="space-y-2.5">
                  <h4 id="catatan-modul" className="text-xs font-medium text-muted-foreground">
                    Modul dengan catatan terbanyak
                  </h4>
                  <BarList
                    unit="catatan"
                    scale="max"
                    total={notes.total}
                    items={notes.byModule.map((m) => ({
                      key: m.module,
                      value: m.total,
                      tone: "muted",
                      label: (
                        <Link
                          href={`/ihs/${m.module}`}
                          className="truncate rounded-sm font-mono text-xs font-medium underline-offset-4 outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring/80"
                        >
                          {m.module}
                        </Link>
                      ),
                      extra:
                        m.merah > 0 ? (
                          <Badge variant="outline" className="border-current/20 bg-danger-muted text-destructive tabular-nums">
                            {formatNumber(m.merah)} perlu koreksi
                          </Badge>
                        ) : null,
                    }))}
                  />
                </section>
              </>
            )}
          </>
        )}
        <Button variant="outline" size="sm" className="mt-auto w-full" asChild>
          <Link href="/ihs/patient">
            Buka Monitor SIMGOS
            <ArrowRightIcon aria-hidden data-icon="inline-end" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
