import type { ReactNode } from "react";
import { SendIcon } from "lucide-react";
import type { HttpMethod } from "@/app/lib/types/api";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

interface SubmitBarProps {
  method: HttpMethod;
  endpoint: string;
  loading: boolean;
  /** Info tambahan di kiri tombol, mis. ringkasan validasi. */
  children?: ReactNode;
  type?: "submit" | "button";
  onClick?: () => void;
}

/** Baris kirim: tombol kecil (metode + endpoint) dengan status memuat. */
export function SubmitBar({ method, endpoint, loading, children, type = "submit", onClick }: SubmitBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-3">
      {children && <div className="mr-auto min-w-0 text-xs text-muted-foreground">{children}</div>}
      <Button type={type} size="sm" disabled={loading} onClick={onClick}>
        {loading ? <Spinner data-icon="inline-start" /> : <SendIcon aria-hidden data-icon="inline-start" />}
        {loading ? (
          "Mengirim…"
        ) : (
          <>
            Kirim <span className="font-mono text-[11px]">{method} {endpoint}</span>
          </>
        )}
      </Button>
    </div>
  );
}
