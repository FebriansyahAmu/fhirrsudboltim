"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ClipboardListIcon,
  DatabaseIcon,
  FlaskConicalIcon,
  HistoryIcon,
  SendIcon,
  ShieldCheckIcon,
  XIcon,
} from "lucide-react";
import ApiMethodTabs from "@/app/components/modules/ApiMethodTabs";
import CarePlanForm from "@/app/components/modules/careplan/CarePlanForm";
import { CarePlanSync } from "@/app/components/modules/careplan/CarePlanSync";
import { PageHeader } from "@/app/components/common/PageHeader";
import DeliveryLogTable from "@/app/components/ui/DeliveryLogTable";
import ResponseViewer from "@/app/components/ui/ResponseViewer";
import { useApiRequest } from "@/app/lib/hooks/useApiRequest";
import type { SummaryCounts } from "@/app/lib/ihs/sync-client";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import type { CarePlanPayload } from "@/app/lib/types/fhir";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Record<HttpMethod, { title: string; desc: string }> = {
  POST: { title: "Buat CarePlan", desc: "Kirim resource CarePlan baru ke Satu Sehat." },
  GET: { title: "Ambil CarePlan", desc: "Ambil satu CarePlan berdasarkan ID, atau cari dengan status & pasien." },
  PUT: { title: "Perbarui penuh", desc: "Timpa seluruh isi CarePlan yang sudah ada (butuh ID)." },
  PATCH: { title: "Perbarui sebagian", desc: "Ubah sebagian field CarePlan yang sudah ada (butuh ID)." },
  DELETE: { title: "Hapus CarePlan", desc: "Hapus resource CarePlan." },
};

type TabKey = "sinkron" | "manual" | "riwayat";

const ENV_META: Record<SatuSehatEnv, { label: string; hint: string; className: string; icon: typeof ShieldCheckIcon }> = {
  sandbox: {
    label: "Sandbox",
    hint: "Terhubung ke lingkungan uji Satu Sehat",
    className: "bg-info-muted text-info",
    icon: FlaskConicalIcon,
  },
  production: {
    label: "Produksi",
    hint: "Terhubung ke Satu Sehat produksi — kiriman tercatat resmi",
    className: "bg-warning-muted text-warning",
    icon: ShieldCheckIcon,
  },
  unknown: {
    label: "Lingkungan ?",
    hint: "URL Satu Sehat belum dikonfigurasi",
    className: "bg-muted text-muted-foreground",
    icon: ShieldCheckIcon,
  },
};

export function CarePlanView({ env }: { env: SatuSehatEnv }) {
  const [tab, setTab] = useState<TabKey>("sinkron");
  const [method, setMethod] = useState<HttpMethod>("POST");
  const [autofillRaw, setAutofillRaw] = useState<{ json: string; nonce: number } | null>(null);
  // Baris staging asal autofill (module+key) → diteruskan sebagai query POST
  // agar server menulis-balik id/subject/encounter ke baris yang tepat.
  const [source, setSource] = useState<{ module: string; key: string } | null>(null);
  const [unsent, setUnsent] = useState<number | null>(null);
  const [logKey, setLogKey] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusOnSwitch = useRef(false);

  const { apiResponse, sendRequest, resetResponse } = useApiRequest({ resourceType: "CarePlan" });

  const handleSummary = useCallback((s: SummaryCounts | null) => setUnsent(s ? s.belum : null), []);

  const changeMethod = (m: HttpMethod) => {
    setMethod(m);
    resetResponse();
  };

  // "Gunakan di form" → tab Kirim manual, POST + JSON mentah, fokus ke judul form.
  const handleUsePayload = useCallback(
    (payload: unknown, src: { module: string; key: string }) => {
      setMethod("POST");
      resetResponse();
      setSource(src);
      setAutofillRaw({ json: JSON.stringify(payload, null, 2), nonce: Date.now() });
      focusOnSwitch.current = true;
      setTab("manual");
    },
    [resetResponse],
  );

  useEffect(() => {
    if (tab !== "manual" || !focusOnSwitch.current) return;
    focusOnSwitch.current = false;
    // Tunggu dialog payload menutup & mengembalikan fokusnya dulu.
    const t = window.setTimeout(() => {
      headingRef.current?.focus({ preventScroll: true });
      headingRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 80);
    return () => window.clearTimeout(t);
  }, [tab, autofillRaw]);

  const handleSubmit = async (params: {
    payload?: CarePlanPayload;
    resourceId?: string;
    queryParams?: Record<string, string | undefined>;
  }) => {
    const queryParams =
      (method === "POST" || method === "GET") && source
        ? { ...params.queryParams, module: source.module, key: source.key }
        : params.queryParams;
    await sendRequest({ method, payload: params.payload, resourceId: params.resourceId, queryParams });
    setLogKey((k) => k + 1);
  };

  const envMeta = ENV_META[env];
  const EnvIcon = envMeta.icon;
  const info = METHOD_INFO[method];

  return (
    <div className="@container/page space-y-5">
      <PageHeader
        title="CarePlan"
        icon={ClipboardListIcon}
        badge={
          <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">
            FHIR R4
          </Badge>
        }
        description="Rencana perawatan & jadwal kontrol pasien — sinkron dari SIMGOS ke Satu Sehat."
        actions={
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="outline" tabIndex={0} className={`border-current/20 ${envMeta.className}`}>
                <EnvIcon aria-hidden data-icon="inline-start" />
                {envMeta.label}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>{envMeta.hint}</TooltipContent>
          </Tooltip>
        }
      />

      <Tabs
        value={tab}
        onValueChange={(v) => {
          setTab(v as TabKey);
          if (v === "riwayat") setLogKey((k) => k + 1);
        }}
        className="gap-4"
      >
        <div className="-mx-1 overflow-x-auto border-b px-1">
          <TabsList variant="line" aria-label="Bagian halaman CarePlan" className="h-10 w-max gap-2">
            <TabsTrigger value="sinkron" className="flex-none px-2">
              <DatabaseIcon aria-hidden data-icon="inline-start" />
              <span className="@max-md/page:hidden">Sinkronisasi SIMGOS</span>
              <span className="@md/page:hidden">Sinkron</span>
              {unsent != null && unsent > 0 && (
                <Badge variant="secondary" className="h-4 min-w-4 px-1 text-[10px] tabular-nums">
                  {unsent.toLocaleString("id-ID")}
                  <span className="sr-only"> belum terkirim</span>
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="manual" className="flex-none px-2">
              <SendIcon aria-hidden data-icon="inline-start" />
              <span className="@max-md/page:hidden">Kirim manual</span>
              <span className="@md/page:hidden">Manual</span>
            </TabsTrigger>
            <TabsTrigger value="riwayat" className="flex-none px-2">
              <HistoryIcon aria-hidden data-icon="inline-start" />
              <span className="@max-md/page:hidden">Riwayat kirim</span>
              <span className="@md/page:hidden">Riwayat</span>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* forceMount: state tiap tab (saringan, isian form, respons) tetap saat berpindah. */}
        <TabsContent value="sinkron" forceMount className="data-[state=inactive]:hidden">
          <CarePlanSync onUsePayload={handleUsePayload} onSummary={handleSummary} />
        </TabsContent>

        <TabsContent value="manual" forceMount className="data-[state=inactive]:hidden">
          <div className="grid items-start gap-4 @4xl/page:grid-cols-2">
            <Card className="gap-0">
              <CardHeader className="gap-3 border-b">
                <div className="space-y-1">
                  <CardTitle>
                    <h2 ref={headingRef} tabIndex={-1} className="scroll-mt-20 font-heading text-base outline-hidden">
                      {info.title}
                    </h2>
                  </CardTitle>
                  <CardDescription className="text-pretty">{info.desc}</CardDescription>
                </div>
                <ApiMethodTabs methods={METHODS} activeMethod={method} onChange={changeMethod} />
                {source && method === "POST" && (
                  <div className="flex w-fit max-w-full items-center gap-1 rounded-md border border-primary/25 bg-accent/60 py-0.5 pr-0.5 pl-2 text-xs text-accent-foreground">
                    <DatabaseIcon aria-hidden className="size-3.5 shrink-0" />
                    <span className="truncate">
                      Dari SIMGOS: <span className="font-mono">{source.module}</span> #{source.key}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => setSource(null)}
                      aria-label="Lepas tautan baris SIMGOS"
                      className="hover:bg-primary/10"
                    >
                      <XIcon aria-hidden />
                    </Button>
                  </div>
                )}
              </CardHeader>
              <CardContent className="pt-(--card-spacing) pb-(--card-spacing)">
                <CarePlanForm
                  method={method}
                  onSubmit={handleSubmit}
                  loading={apiResponse.loading}
                  autofillRaw={autofillRaw}
                />
              </CardContent>
            </Card>

            <div className="@4xl/page:sticky @4xl/page:top-20">
              <ResponseViewer
                response={apiResponse}
                // Saat bertumpuk, panel kosong cukup setinggi isinya; tinggi tetap hanya
                // bila ada hasil (JSON digulir di dalam) atau di tata letak dua kolom.
                className={cn(
                  "@4xl/page:h-[min(70dvh,44rem)]",
                  apiResponse.data != null ? "h-[min(70dvh,44rem)]" : "h-auto",
                )}
              />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="riwayat" forceMount className="data-[state=inactive]:hidden">
          <DeliveryLogTable resourceType="CarePlan" refreshKey={logKey} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
