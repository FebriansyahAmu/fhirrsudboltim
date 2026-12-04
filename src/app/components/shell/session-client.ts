"use client";

import { useSyncExternalStore } from "react";

export interface ShellUser {
  username: string;
  role: string;
}

export function roleLabel(role: string): string {
  return role === "admin" ? "Administrator" : "Operator";
}

export function initials(name: string): string {
  const parts = name.trim().split(/[\s_.-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0] ?? "?").slice(0, 2).toUpperCase();
}

/** Keluar lalu muat ulang penuh ke halaman login (cache modul ikut bersih). */
export async function logout(): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  } catch {
    // Abaikan: tetap arahkan ke login.
  }
  window.location.href = "/";
}

const noopSubscribe = () => () => {};

/**
 * Label tombol modifier untuk pintasan: "⌘" di Apple, "Ctrl" di lainnya.
 * Snapshot server "Ctrl" → tidak ada hydration mismatch.
 */
export function useModifierKeyLabel(): string {
  return useSyncExternalStore(
    noopSubscribe,
    () => (/Mac|iPhone|iPad|iPod/.test(navigator.userAgent) ? "⌘" : "Ctrl"),
    () => "Ctrl",
  );
}
