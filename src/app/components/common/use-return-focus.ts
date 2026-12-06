"use client";

import { useCallback, useRef } from "react";

/**
 * Dialog/Sheet Radix yang dibuka lewat state (tanpa Trigger) tidak tahu ke
 * mana fokus harus kembali saat ditutup → fokus jatuh ke <body>. Panggil
 * `capture()` tepat sebelum membuka, lalu pasang `onCloseAutoFocus` di
 * konten dialog: fokus kembali ke tombol pembuka bila masih ada di halaman.
 */
export function useReturnFocus() {
  const ref = useRef<HTMLElement | null>(null);

  const capture = useCallback(() => {
    const el = document.activeElement;
    ref.current = el instanceof HTMLElement && el !== document.body ? el : null;
  }, []);

  const onCloseAutoFocus = useCallback((event: Event) => {
    const el = ref.current;
    ref.current = null;
    if (!el || !el.isConnected) return;
    // Hormati fokus yang sudah dipindah pengguna (mis. klik elemen lain).
    const active = document.activeElement;
    const scope = event.target instanceof Node ? event.target : null;
    if (active && active !== document.body && !(scope && scope.contains(active))) return;
    event.preventDefault();
    el.focus({ preventScroll: true });
  }, []);

  return { capture, onCloseAutoFocus };
}
