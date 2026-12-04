"use client";

import { useState } from "react";
import {
  ChevronDownIcon,
  LogOutIcon,
  ShieldCheckIcon,
  UserRoundIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { initials, logout, roleLabel, type ShellUser } from "./session-client";

function Monogram({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

export function UserMenu({ user }: { user: ShellUser }) {
  const [leaving, setLeaving] = useState(false);
  const isAdmin = user.role === "admin";
  const role = roleLabel(user.role);
  const RoleIcon = isAdmin ? ShieldCheckIcon : UserRoundIcon;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="h-9 gap-2 px-1.5 data-[state=open]:bg-muted"
        >
          <Monogram name={user.username} />
          <span className="sr-only">Menu akun</span>
          {/* Nama tetap masuk nama aksesibel walau teksnya tersembunyi di mobile. */}
          <span className="sr-only sm:hidden">{user.username}</span>
          <span className="hidden min-w-0 text-left leading-tight sm:grid">
            <span className="max-w-32 truncate text-sm font-medium">
              {user.username}
            </span>
            <span className="text-xs font-normal text-muted-foreground">{role}</span>
          </span>
          <ChevronDownIcon aria-hidden className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="flex items-center gap-2.5 p-2 font-normal">
          <Monogram name={user.username} className="size-9 text-sm" />
          <span className="grid min-w-0 gap-1">
            <span className="truncate text-sm font-medium text-foreground">
              {user.username}
            </span>
            <Badge
              variant="outline"
              className={cn(
                "border-current/20",
                isAdmin ? "bg-accent text-accent-foreground" : "text-muted-foreground",
              )}
            >
              <RoleIcon aria-hidden />
              {role}
            </Badge>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={leaving}
          onSelect={(e) => {
            // Biarkan menu terbuka agar status "Keluar…" terlihat sampai pindah halaman.
            e.preventDefault();
            setLeaving(true);
            void logout();
          }}
        >
          {leaving ? <Spinner aria-hidden /> : <LogOutIcon aria-hidden />}
          {leaving ? "Keluar…" : "Keluar"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
