// lib/ihs/location-payload.ts
// ─────────────────────────────────────────────────────────────
// Location: lengkapi payload staging SIMGOS yang belum sepenuhnya FHIR — murni
// read-side (tidak menulis apa pun ke SIMGOS).
//
// Tiga tabel, arti `status` (tinyint) berbeda:
//   • location (ruangan)          trigger: 1 aktif · 3 nonaktif; 0 = baris lama
//                                 sebelum trigger (aktif — semua terkirim aktif).
//   • location_ruang_kamar        master.ruang_kamar.STATUS: 1 aktif · 0 nonaktif.
//   • location_tempat_tidur       master.ruang_kamar_tidur.STATUS (referensi
//                                 JENIS=20): 0 tidak aktif · 1 kosong ·
//                                 2 reservasi · 3 terisi.
// Satu Sehat menolak `status` berupa angka → dipetakan ke kode FHIR. Tempat
// tidur juga mendapat `operationalStatus` (v2-0116) dari status huniannya.
// `mode` kosong → "instance" (lokasi fisik nyata).
// ─────────────────────────────────────────────────────────────

export const LOCATION_MODULES = ["location", "location-room", "location-bed"] as const;
export type LocationModule = (typeof LOCATION_MODULES)[number];

export const isLocationModule = (m: string): m is LocationModule =>
  (LOCATION_MODULES as readonly string[]).includes(m);

export const BED_STATUS_SYSTEM = "http://terminology.hl7.org/CodeSystem/v2-0116";

/** Status hunian tempat tidur SIMGOS → operationalStatus FHIR. */
export const BED_OPERATIONAL: Record<number, { code: string; display: string }> = {
  0: { code: "C", display: "Closed" },
  1: { code: "U", display: "Unoccupied" },
  // Reservasi: tempat tidur tidak tersedia untuk pasien lain → dianggap terisi.
  2: { code: "O", display: "Occupied" },
  3: { code: "O", display: "Occupied" },
};

/** Kode status FHIR untuk nilai tinyint staging per modul. */
export function locationStatusCode(module: LocationModule, raw: unknown): "active" | "inactive" | "suspended" {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (module === "location") return n === 3 ? "inactive" : n === 2 ? "suspended" : "active";
  // Kamar & tempat tidur: 0 (atau kosong) = nonaktif di master.
  return n === 0 || Number.isNaN(n) ? "inactive" : "active";
}

/**
 * Petakan `status`, isi `mode`, dan (tempat tidur) `operationalStatus` pada
 * payload hasil `getModulePayload`. Mengembalikan nama field yang diisi/diubah.
 */
export function normalizeLocationPayload(module: LocationModule, payload: Record<string, unknown>): string[] {
  const enriched: string[] = [];
  const raw = payload.status;
  if (typeof raw !== "string" || !/^(active|inactive|suspended)$/.test(raw)) {
    payload.status = locationStatusCode(module, raw);
    enriched.push("status");
  }
  if (payload.mode == null || payload.mode === "") {
    payload.mode = "instance";
    enriched.push("mode");
  }
  if (module === "location-bed" && payload.operationalStatus == null) {
    const n = typeof raw === "number" ? raw : Number(raw);
    const op = BED_OPERATIONAL[n];
    if (op) {
      payload.operationalStatus = { system: BED_STATUS_SYSTEM, ...op };
      enriched.push("operationalStatus");
    }
  }
  return enriched;
}
