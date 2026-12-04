import type { Metadata } from "next";
import Link from "next/link";
import {
  CalendarDaysIcon,
  CircleCheckIcon,
  CircleXIcon,
  DatabaseIcon,
  LayoutDashboardIcon,
  SendIcon,
} from "lucide-react";
import {
  FHIR_MODULES,
  MODULE_GROUPS,
  MODULE_GROUP_DESC,
  MODULE_GROUP_LABEL,
} from "@/app/lib/constants/modules";
import { getSession } from "@/app/lib/session";
import {
  getDeliveryStats,
  getRecentLogs,
  type DeliveryStats,
  type RecentLog,
} from "@/app/lib/dal/fhir.dal";
import { PageHeader } from "@/app/components/common/PageHeader";
import { StatCard } from "@/app/components/common/StatCard";
import { ModuleSection } from "@/app/components/dashboard/ModuleSection";
import { RecentActivityCard } from "@/app/components/dashboard/RecentActivityCard";
import { SplitBar } from "@/app/components/dashboard/SplitBar";
import {
  formatNumber,
  formatPercent,
  formatRelative,
} from "@/app/components/dashboard/format";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Dashboard" };

const EMPTY_STATS: DeliveryStats = {
  total: 0,
  success: 0,
  failed: 0,
  today: 0,
  todaySuccess: 0,
  todayFailed: 0,
  avgResponseMs: null,
  lastActivityAt: null,
};

const RESOURCE_GROUPS = MODULE_GROUPS.filter((g) => g !== "Utilitas").map((group) => ({
  group,
  modules: FHIR_MODULES.filter((m) => m.group === group),
}));
const RESOURCE_COUNT = RESOURCE_GROUPS.reduce((n, g) => n + g.modules.length, 0);
const UTILITIES = FHIR_MODULES.filter((m) => m.group === "Utilitas");

export default async function DashboardPage() {
  // Layout (app) sudah me-redirect bila tanpa sesi; di sini hanya butuh userId.
  const session = await getSession();
  const [stats, recentLogs]: [DeliveryStats, RecentLog[]] = session
    ? await Promise.all([
        getDeliveryStats(session.userId),
        getRecentLogs(session.userId, 6),
      ])
    : [EMPTY_STATS, []];

  const share = (n: number) =>
    stats.total > 0 ? `${formatPercent(n / stats.total)} dari total` : "Belum ada kiriman";

  return (
    // Kontainer "dash": grid di bawah mengikuti lebar konten (berubah saat
    // sidebar diciutkan), bukan lebar viewport.
    <div className="@container/dash flex flex-col gap-8">
      <PageHeader
        icon={LayoutDashboardIcon}
        title="Ringkasan integrasi"
        description="Pantau pengiriman data FHIR dari SIMGOS ke platform Satu Sehat Kemenkes RI."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/ihs/patient">
              <DatabaseIcon aria-hidden data-icon="inline-start" />
              Monitor SIMGOS
            </Link>
          </Button>
        }
      />

      <section aria-labelledby="ringkasan-kiriman">
        <h2 id="ringkasan-kiriman" className="sr-only">
          Ringkasan kiriman akun Anda
        </h2>
        <div className="grid gap-3 @xl/dash:grid-cols-2 @4xl/dash:grid-cols-4">
          <StatCard
            label="Total kiriman"
            value={stats.total}
            icon={SendIcon}
            tone="primary"
            hint={
              <div className="space-y-2">
                <SplitBar success={stats.success} failed={stats.failed} total={stats.total} />
                <p>
                  {stats.lastActivityAt
                    ? `Terakhir ${formatRelative(stats.lastActivityAt)}`
                    : "Belum ada kiriman"}
                </p>
              </div>
            }
          />
          <StatCard
            label="Berhasil"
            value={stats.success}
            icon={CircleCheckIcon}
            tone="success"
            hint={share(stats.success)}
          />
          <StatCard
            label="Gagal"
            value={stats.failed}
            icon={CircleXIcon}
            tone="danger"
            hint={share(stats.failed)}
          />
          <StatCard
            label="Hari ini"
            value={stats.today}
            icon={CalendarDaysIcon}
            tone="info"
            hint={
              stats.today > 0
                ? `${formatNumber(stats.todaySuccess)} berhasil · ${formatNumber(stats.todayFailed)} gagal`
                : "Belum ada kiriman hari ini"
            }
          />
        </div>
      </section>

      <RecentActivityCard
        logs={recentLogs}
        avgResponseMs={stats.avgResponseMs}
        lastActivityAt={stats.lastActivityAt}
      />

      <section aria-labelledby="modul-fhir" className="flex flex-col gap-6">
        <header className="space-y-0.5">
          <h2 id="modul-fhir" className="font-heading text-base font-semibold tracking-tight">
            Modul FHIR
          </h2>
          <p className="text-xs text-pretty text-muted-foreground">
            {RESOURCE_COUNT} resource, dikelompokkan dari data prasyarat hingga obat dan
            diagnosa.
          </p>
        </header>
        {RESOURCE_GROUPS.map(({ group, modules }, i) => (
          <ModuleSection
            key={group}
            id={`grup-modul-${i}`}
            title={MODULE_GROUP_LABEL[group]}
            description={MODULE_GROUP_DESC[group]}
            modules={modules}
          />
        ))}
      </section>

      <ModuleSection
        id="utilitas"
        title="Utilitas"
        description={MODULE_GROUP_DESC.Utilitas}
        modules={UTILITIES}
        headingLevel="h2"
        unit="alat"
      />
    </div>
  );
}
