"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftIcon } from "lucide-react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { useSidebar } from "@/components/ui/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { CommandMenu } from "./CommandMenu";
import { breadcrumbsFor } from "./nav";
import { useModifierKeyLabel, type ShellUser } from "./session-client";
import { UserMenu } from "./UserMenu";

function SidebarToggle() {
  const { isMobile, openMobile, state, toggleSidebar } = useSidebar();
  const mod = useModifierKeyLabel();
  const expanded = isMobile ? openMobile : state === "expanded";
  const label = isMobile
    ? "Buka menu navigasi"
    : expanded
      ? "Ciutkan sidebar"
      : "Perluas sidebar";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={toggleSidebar}
          aria-label={label}
          aria-expanded={expanded}
          aria-keyshortcuts="Control+B Meta+B"
        >
          <PanelLeftIcon aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent className="flex items-center gap-2">
        {label}
        <KbdGroup aria-hidden>
          <Kbd>{mod}</Kbd>
          <Kbd>B</Kbd>
        </KbdGroup>
      </TooltipContent>
    </Tooltip>
  );
}

export function TopBar({ user }: { user: ShellUser }) {
  const pathname = usePathname();
  const crumbs = breadcrumbsFor(pathname);

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-card px-3 md:px-4">
      <SidebarToggle />
      <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-5" />

      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          {crumbs.map((crumb, i) => {
            const last = i === crumbs.length - 1;
            return (
              <Fragment key={crumb.href}>
                {/* Di mobile hanya halaman aktif; leluhur tampil mulai md. */}
                <BreadcrumbItem className={last ? "min-w-0" : "hidden md:inline-flex"}>
                  <BreadcrumbLink asChild>
                    <Link
                      href={crumb.href}
                      aria-current={last ? "page" : undefined}
                      className={last ? "font-medium whitespace-nowrap text-foreground" : undefined}
                    >
                      {crumb.label}
                    </Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                {!last && <BreadcrumbSeparator className="hidden md:inline-flex" />}
              </Fragment>
            );
          })}
        </BreadcrumbList>
      </Breadcrumb>

      <div className="flex shrink-0 items-center gap-1.5">
        <CommandMenu isAdmin={user.role === "admin"} />
        <Separator orientation="vertical" className="mx-1 hidden data-[orientation=vertical]:h-5 sm:block" />
        <UserMenu user={user} />
      </div>
    </header>
  );
}
