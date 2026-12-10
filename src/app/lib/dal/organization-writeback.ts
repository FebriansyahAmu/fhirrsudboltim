// lib/dal/organization-writeback.ts
// ─────────────────────────────────────────────────────────────
// PEMICU HILIR Organization → Location (ruangan).
//
// Trigger SIMGOS `organization_after_update` membuat baris `location` ruangan
// (atau mengisi managingOrganization-nya) saat `organization.send` beralih
// 1→0. Pengirim SIMGOS selalu meng-set send=0 setelah kirim (60/60 baris
// terkirim ber-send 0); write-back app ini hanya menulis id → tanpa langkah
// ini, unit yang dikirim dari app tak pernah mendapat baris Location dan rantai
// ruangan → kamar → tempat tidur berhenti di situ. Pola sama dgn
// Medication / ServiceRequest / Observation. Disetujui pengguna 2026-12-10
// (Fase 6u, "ya mulai").
//
// Turunan unit (refId berawalan refId ini) sudah ditandai siap oleh trigger yang
// sama saat id terisi (automaticexecute) — tidak disentuh di sini.
//
// KEAMANAN: satu-satunya tulis = `simgosExecute` (UPDATE saja). Kolom KONSTAN
// (`send`), nilai di-bind, tabel dikunci. Idempotent (hanya send=1). id HARUS
// UUID (dari Satu Sehat) — baris induk RS (id kode DTO) tak tersentuh.
// ─────────────────────────────────────────────────────────────

import { simgosExecute } from "@/app/lib/db/simgos";

/** Kode unit SIMGOS (master.ruangan.ID, char 10, angka). */
const REFID_RE = /^\d{1,10}$/;

const UUID_RE_SQL =
  "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$";

/**
 * FORWARD: setel `organization.send = 0` untuk satu unit yang SUDAH terkirim
 * (id UUID) & masih `send=1` → trigger membuat baris Location ruangannya.
 */
export async function markOrganizationSent(refId: string): Promise<number> {
  if (!REFID_RE.test(refId)) return 0;
  const sql =
    "UPDATE `kemkes-ihs`.`organization` SET `send` = 0 " +
    "WHERE `refId` = ? AND `send` = 1 AND `id` REGEXP ?";
  return simgosExecute(sql, [refId, UUID_RE_SQL]);
}

/**
 * Gerbang dari route POST /api/fhir setelah Organization SUKSES (2xx). DIPANGGIL
 * SESUDAH write-back id (handleClinicalPostResult) agar trigger memakai id baru.
 * Hanya baris panel (`module=organization&key=<kode unit>`). Fire-and-forget:
 * kegagalan hanya di-log.
 */
export async function maybeMarkOrganizationSent(params: {
  searchParams: URLSearchParams;
  resource: string;
  status: number;
}): Promise<void> {
  const { searchParams, resource, status } = params;
  if (status < 200 || status >= 300) return;
  if (resource !== "Organization") return;
  if (searchParams.get("module") !== "organization") return;
  const key = searchParams.get("key");
  if (!key || !REFID_RE.test(key)) return;
  try {
    const n = await markOrganizationSent(key);
    if (n > 0) {
      console.log(`[organization send-flag] refId=${key} send→0 (${n}) → memicu baris Location`);
    }
  } catch (err) {
    console.error(`[organization send-flag] gagal set send=0 utk refId=${key}:`, err);
  }
}
