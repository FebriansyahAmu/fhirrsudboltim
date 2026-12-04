import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { MARKS, MARK_META } from "@/app/components/common/MarkBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatNumber } from "./format";
import type { NotesSummaryLite } from "./types";

/**
 * Ringkasan catatan operator di Monitor SIMGOS (global, kondisi saat ini).
 * Tiap tanda tampil dengan ikon + label + jumlah, bukan warna saja.
 */
export function NotesCard({ notes }: { notes: NotesSummaryLite | null }) {
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>
          <h2>Catatan operator</h2>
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
      <CardContent className="space-y-3">
        {notes && <MarkTiles byMark={notes.byMark} />}
        <Button variant="outline" size="sm" className="w-full" asChild>
          <Link href="/ihs/patient">
            Buka Monitor SIMGOS
            <ArrowRightIcon aria-hidden data-icon="inline-end" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

/**
 * Empat tanda catatan (ikon + label + jumlah). 2×2 bila muat (≥ 20rem);
 * di kartu sempit satu kolom agar label tidak terpotong.
 */
export function MarkTiles({ byMark }: { byMark: NotesSummaryLite["byMark"] }) {
  return (
    <div className="@container/catatan">
      <ul role="list" className="grid gap-2 @xs/catatan:grid-cols-2">
        {MARKS.map((mark) => {
          const meta = MARK_META[mark];
          const Icon = meta.icon;
          return (
            <li key={mark} className="flex items-center gap-2 rounded-lg border px-2.5 py-2">
              <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-md", meta.className)}>
                <Icon aria-hidden className="size-3.5" />
              </span>
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{meta.label}</span>
              <span className="text-sm font-semibold tabular-nums">{formatNumber(byMark[mark])}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
