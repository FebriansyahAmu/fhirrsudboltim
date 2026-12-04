// Sumber tunggal navigasi aplikasi: sidebar, command palette, dan breadcrumb
// TopBar semuanya membaca dari sini, jadi menambah modul cukup di
// FHIR_MODULES (lib/constants/modules.ts).
import {
  ChartColumnIncreasingIcon,
  DatabaseIcon,
  LayoutDashboardIcon,
  UsersRoundIcon,
  type LucideIcon,
} from "lucide-react";
import {
  FHIR_MODULES,
  MODULE_GROUPS,
  MODULE_GROUP_LABEL,
} from "@/app/lib/constants/modules";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  description: string;
  /** Prefix lain yang juga menandai item ini aktif (mis. "/ihs"). */
  activePrefix?: string;
  /** Penanda status, mis. "Beta". "Active" tidak ditampilkan. */
  badge?: string;
}

export interface NavSection {
  id: string;
  label: string;
  items: NavItem[];
  adminOnly?: boolean;
}

const OVERVIEW: NavSection = {
  id: "ringkasan",
  label: "Ringkasan",
  items: [
    {
      title: "Dashboard",
      href: "/dashboard",
      icon: LayoutDashboardIcon,
      description: "Ringkasan pengiriman",
    },
    {
      title: "Analitik",
      href: "/analytics",
      icon: ChartColumnIncreasingIcon,
      description: "Statistik dan tren kirim",
    },
    {
      title: "Monitor SIMGOS",
      href: "/ihs/patient",
      activePrefix: "/ihs",
      icon: DatabaseIcon,
      description: "Status kirim per modul",
    },
  ],
};

const MODULE_SECTIONS: NavSection[] = MODULE_GROUPS.map((group) => ({
  id: group,
  label: MODULE_GROUP_LABEL[group],
  items: FHIR_MODULES.filter(
    (m) => m.group === group && m.hasPage !== false,
  ).map((m) => ({
    title: m.name,
    href: m.path,
    icon: m.icon,
    description: m.desc,
    badge: m.badge === "Active" ? undefined : m.badge,
  })),
}));

const MASTER: NavSection = {
  id: "master",
  label: "Master",
  adminOnly: true,
  items: [
    {
      title: "Daftar Pengguna",
      href: "/master/pengguna",
      activePrefix: "/master",
      icon: UsersRoundIcon,
      description: "Kelola akun dan akses",
    },
  ],
};

const NAV_SECTIONS: NavSection[] = [OVERVIEW, ...MODULE_SECTIONS, MASTER];

export function navSectionsFor(isAdmin: boolean): NavSection[] {
  return NAV_SECTIONS.filter((s) => !s.adminOnly || isAdmin);
}

function underPath(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  return (
    underPath(pathname, item.href) ||
    (!!item.activePrefix && underPath(pathname, item.activePrefix))
  );
}

export interface Crumb {
  label: string;
  href: string;
}

const HOME: Crumb = { label: "Dashboard", href: "/dashboard" };

function humanize(segment: string): string {
  const text = decodeURIComponent(segment).replace(/[-_]+/g, " ").trim();
  return text ? text[0].toUpperCase() + text.slice(1) : segment;
}

/**
 * Jejak navigasi untuk pathname: Dashboard › halaman › (Detail). Crumb
 * terakhir selalu halaman yang sedang dibuka (href = pathname).
 */
export function breadcrumbsFor(pathname: string): Crumb[] {
  if (pathname === HOME.href) return [HOME];

  for (const section of NAV_SECTIONS) {
    for (const item of section.items) {
      if (pathname === item.href) {
        return [HOME, { label: item.title, href: item.href }];
      }
      if (pathname.startsWith(`${item.href}/`)) {
        return [
          HOME,
          { label: item.title, href: item.href },
          { label: "Detail", href: pathname },
        ];
      }
    }
  }

  const last = pathname.split("/").filter(Boolean).at(-1);
  return last ? [HOME, { label: humanize(last), href: pathname }] : [HOME];
}
