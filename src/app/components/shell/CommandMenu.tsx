"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LogOutIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { isNavItemActive, navSectionsFor } from "./nav";
import { logout, useModifierKeyLabel } from "./session-client";

const ITEM_CLASS =
  "gap-2.5 data-selected:bg-accent data-selected:text-accent-foreground data-selected:*:[svg]:text-accent-foreground";

/**
 * Palet perintah: lompat ke halaman mana pun (Ctrl/⌘ + K). Dialog modal
 * Radix — fokus terkunci di dalam, Esc menutup, fokus kembali ke pemicu.
 */
export function CommandMenu({ isAdmin }: { isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const mod = useModifierKeyLabel();
  const sections = navSectionsFor(isAdmin);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === "k" &&
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey
      ) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    if (href !== pathname) router.push(href);
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        className="w-8 justify-center bg-background px-0 font-normal text-muted-foreground md:w-60 md:justify-start md:px-2.5"
      >
        <SearchIcon aria-hidden />
        <span className="hidden md:inline">Cari halaman…</span>
        <span className="sr-only md:hidden">Cari halaman</span>
        <KbdGroup className="ml-auto hidden md:inline-flex" aria-hidden>
          <Kbd>{mod}</Kbd>
          <Kbd>K</Kbd>
        </KbdGroup>
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Cari halaman"
        description="Ketik nama resource atau halaman, pilih dengan panah, lalu tekan Enter."
        className="sm:max-w-lg"
      >
        <Command label="Cari halaman">
          <CommandInput placeholder="Cari resource, halaman, atau aksi…" />
          <CommandList className="max-h-[min(24rem,60svh)]">
            <CommandEmpty>Tidak ada halaman yang cocok.</CommandEmpty>
            {sections.map((section) => (
              <CommandGroup key={section.id} heading={section.label}>
                {section.items.map((item) => {
                  const current = isNavItemActive(item, pathname);
                  return (
                    <CommandItem
                      key={item.href}
                      value={`${item.title} ${item.href}`}
                      keywords={[item.description, section.label]}
                      onSelect={() => go(item.href)}
                      data-checked={current}
                      className={ITEM_CLASS}
                    >
                      <item.icon aria-hidden className="text-muted-foreground" />
                      <span className="shrink-0 font-medium">{item.title}</span>
                      <span className="min-w-0 truncate text-muted-foreground">
                        {item.description}
                      </span>
                      {current && <span className="sr-only">(halaman ini)</span>}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
            <CommandSeparator />
            <CommandGroup heading="Akun">
              <CommandItem
                value="Keluar logout"
                keywords={["sign out", "keluar dari sistem"]}
                onSelect={() => {
                  setOpen(false);
                  void logout();
                }}
                className={ITEM_CLASS}
              >
                <LogOutIcon aria-hidden className="text-muted-foreground" />
                <span className="font-medium">Keluar</span>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
