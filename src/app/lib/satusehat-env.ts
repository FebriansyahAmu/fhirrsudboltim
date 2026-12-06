// Label lingkungan Satu Sehat untuk UI. Hanya LABEL yang dikirim ke klien —
// URL dasar (dan host-nya) tetap di server.

export type SatuSehatEnv = "sandbox" | "production" | "unknown";

export function getSatuSehatEnv(): SatuSehatEnv {
  const raw = process.env.SATU_SEHAT_BASE_URL;
  if (!raw) return "unknown";
  let host: string;
  try {
    host = new URL(raw).hostname.toLowerCase();
  } catch {
    return "unknown";
  }
  // Host staging/dev Satu Sehat memakai akhiran -stg / -dev / kata sandbox.
  if (/(^|[.-])(stg|dev|sandbox|staging)([.-]|$)/.test(host)) return "sandbox";
  return "production";
}
