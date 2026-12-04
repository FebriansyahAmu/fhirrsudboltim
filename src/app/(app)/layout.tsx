// Shell aplikasi (Fase 2 redesign): sidebar + TopBar untuk semua halaman
// yang butuh login. Layout ini menetap saat berpindah halaman, jadi posisi
// gulir sidebar dan state ciut tidak ter-reset.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/app/components/shell/AppSidebar";
import { TopBar } from "@/app/components/shell/TopBar";
import { getSession } from "@/app/lib/session";

// Nama cookie yang ditulis SidebarProvider (components/ui/sidebar.tsx).
const SIDEBAR_COOKIE = "sidebar_state";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Lapis kedua setelah proxy.ts: halaman di grup ini tetap terlindungi
  // walau prefix-nya belum terdaftar di PROTECTED_PREFIXES.
  const session = await getSession();
  if (!session) redirect("/");

  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get(SIDEBAR_COOKIE)?.value !== "false";
  const user = { username: session.username, role: session.role };

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <a
        href="#konten-utama"
        className="sr-only z-50 rounded-md bg-card px-3 py-2 text-sm font-medium shadow-md ring-2 ring-ring focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Lewati ke konten utama
      </a>
      <AppSidebar isAdmin={user.role === "admin"} />
      <SidebarInset className="min-w-0">
        <TopBar user={user} />
        <div
          id="konten-utama"
          tabIndex={-1}
          className="flex-1 p-4 outline-hidden md:p-6"
        >
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
