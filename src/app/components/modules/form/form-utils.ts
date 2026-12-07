/** Atribut input ID/kode: jangan dikoreksi atau dikapitalisasi otomatis. */
export const ID_INPUT = {
  autoComplete: "off",
  autoCorrect: "off",
  autoCapitalize: "off",
  spellCheck: false,
} as const;

export const PATCH_OPS = ["add", "remove", "replace", "move", "copy", "test"];

/**
 * Galat JSON Patch (RFC 6902) yang mudah dipahami, atau null bila valid.
 * PATCH Satu Sehat memakai array operasi, bukan resource FHIR.
 */
export function patchError(parsed: unknown): string | null {
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return "JSON Patch harus berupa array operasi, mis. [{ \"op\": \"replace\", \"path\": \"/status\", \"value\": \"amended\" }].";
  }
  for (const [i, op] of parsed.entries()) {
    const n = i + 1;
    if (!op || typeof op !== "object" || Array.isArray(op)) return `Operasi ke-${n} harus berupa objek.`;
    const o = op as Record<string, unknown>;
    if (typeof o.op !== "string" || !PATCH_OPS.includes(o.op)) {
      return `Operasi ke-${n}: "op" harus salah satu dari ${PATCH_OPS.join(", ")}.`;
    }
    if (typeof o.path !== "string" || !o.path.startsWith("/")) return `Operasi ke-${n}: "path" harus diawali “/”, mis. /status.`;
    if (["add", "replace", "test"].includes(o.op) && !("value" in o)) return `Operasi ke-${n}: "${o.op}" butuh "value".`;
  }
  return null;
}

/** Jumlah pesan galat react-hook-form (termasuk di dalam daftar bertingkat). */
export function countErrors(node: unknown): number {
  if (!node || typeof node !== "object") return 0;
  const o = node as Record<string, unknown>;
  if (typeof o.message === "string" && typeof o.type === "string") return 1;
  return Object.entries(o).reduce((n, [k, v]) => (k === "ref" ? n : n + countErrors(v)), 0);
}
