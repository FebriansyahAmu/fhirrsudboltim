/**
 * Baris kontrol yang digulir mendatar (pemilih jenis, saringan bersegmen):
 * tetap satu baris, scrollbar tipis tetap tampak sebagai petunjuk utama, dan
 * tepi memudar hanya bila masih ada isi ke arah itu (`scroll-fade-x` shadcn,
 * scroll-driven). Peramban tanpa scroll timeline → tanpa pudar, bukan pudar
 * statis di kedua tepi. `scroll-px-6` = ukuran pudar, agar item yang difokus
 * atau digulir ke tampilan tidak berhenti di area pudar.
 */
export const SCROLL_ROW =
  "scroll-fade-x overflow-x-auto [scrollbar-width:thin] scroll-px-6 [--scroll-fade-size:1.5rem] [--scroll-fade-reveal:1.5rem] not-supports-[animation-timeline:scroll()]:[mask-image:none]";
