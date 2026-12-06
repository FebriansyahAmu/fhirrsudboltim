"use client";

import { useId, useState } from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

const MAX_LENGTH = 32;
/** Server hanya menerima alfanumerik (tanpa wildcard) — bersihkan sejak diketik. */
const clean = (v: string) => v.replace(/[^A-Za-z0-9]/g, "").slice(0, MAX_LENGTH);

interface KeySearchProps {
  /** Kolom yang dicari, mis. "No. Pendaftaran". */
  label: string;
  /** Kata kunci yang sedang diterapkan ke daftar. */
  value: string;
  /** Proses kirim berjalan → pencarian dikunci (tetap bisa difokus). */
  disabled?: boolean;
  onSearch: (key: string) => void;
}

/**
 * Cari baris berdasarkan awalan key (mis. No. Pendaftaran). Diterapkan saat
 * Enter / "Cari" — tidak tiap ketikan, agar daftar tidak dimuat ulang terus.
 */
export function KeySearch({ label, value, disabled, onSearch }: KeySearchProps) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  // Ikuti perubahan dari luar (mis. dikosongkan saat memilih saringan catatan).
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setDraft(value);
  }

  const apply = (key: string) => {
    if (!disabled) onSearch(key);
  };

  const clear = () => {
    setDraft("");
    if (value) apply("");
  };

  return (
    <form
      noValidate
      className="flex w-full min-w-0 items-center gap-1.5 @lg/sync:ml-auto @lg/sync:w-auto"
      onSubmit={(e) => {
        e.preventDefault();
        apply(draft);
      }}
    >
      <label htmlFor={id} className="sr-only">
        Cari {label}
      </label>
      <InputGroup className="min-w-0 flex-1 @lg/sync:w-56 @lg/sync:flex-none">
        <InputGroupAddon>
          <SearchIcon aria-hidden className="size-3.5" />
        </InputGroupAddon>
        <InputGroupInput
          id={id}
          type="search"
          name="key"
          value={draft}
          readOnly={disabled}
          aria-disabled={disabled || undefined}
          onChange={(e) => setDraft(clean(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Escape" && (draft || value)) {
              e.preventDefault();
              clear();
            }
          }}
          placeholder={`Cari ${label}…`}
          enterKeyHint="search"
          maxLength={MAX_LENGTH}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className="font-mono text-xs placeholder:font-sans md:text-xs [&::-webkit-search-cancel-button]:appearance-none"
        />
        {draft && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-xs" aria-label="Hapus pencarian" title="Hapus pencarian (Esc)" onClick={clear}>
              <XIcon aria-hidden />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        aria-disabled={disabled || undefined}
        title={disabled ? "Dikunci selama pengiriman" : undefined}
        className="aria-disabled:opacity-60"
      >
        Cari
      </Button>
    </form>
  );
}
