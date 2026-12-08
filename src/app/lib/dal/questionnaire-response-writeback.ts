// lib/dal/questionnaire-response-writeback.ts
// ─────────────────────────────────────────────────────────────
// QuestionnaireResponse (pengkajian resep Q0007): PERIKSA + SEGARKAN REFERENSI.
//
// Baris `questionnaire_response` dibangun proc SIMGOS
// `telaahResepToQuestionnaireResponse`. Trigger before_insert/update-nya
// mengisi subject / encounter / author / source dari kunjungan farmasi
// (`kunjungan.REF = refId`) — tetapi HANYA saat INSERT/UPDATE. Baris yang lahir
// sebelum Encounter-nya terkirim tetap kosong selamanya → Satu Sehat menolak
// ("Reference is mandatory : QuestionnaireResponse.source").
//
// 🔒 Tulis = HANYA `simgosRefreshQuestionnaireResponseRefs` (UPDATE `send = 1`
//    terkunci, tulis tersanksi ke-9) — trigger SIMGOS sendiri yang mengisi ulang
//    referensinya. Selain itu murni BACA (`simgosQuery`).
// ─────────────────────────────────────────────────────────────

import {
  QR_ENCOUNTER_OK_SQL,
  QR_CORE_READY_SQL,
  QR_SUBJECT_OK_SQL,
  QR_UNSENT_SQL,
  qrRefOk,
  simgosQuery,
  simgosRefreshQuestionnaireResponseRefs,
} from "@/app/lib/db/simgos";

/** Contoh kunci per temuan (cukup untuk chip "lihat payload"). */
const SAMPLE = 40;
/** Ukuran potongan segarkan — membatasi lama kunci baris per UPDATE. */
const CHUNK = 500;
/** Batas putaran (≈ 10 rb baris) agar baris yang tetap gagal tidak berputar terus. */
const MAX_ROUNDS = 20;

export interface QuestionnaireResponseCheck {
  total: number;
  sent: number;
  /** Belum terkirim, sudah siap (send=1 + referensi lengkap) → tinggal dikirim. */
  ready: number;
  /** Belum siap, tetapi Encounter & pasiennya sudah ada → bisa disegarkan. */
  refreshable: number;
  /** Encounter kunjungannya belum terkirim / pasiennya belum ada. */
  waitingEncounter: number;
  /** Encounter ada, tetapi subject tak terbentuk (ranap yang dilipat ke Encounter IGD). */
  noSubject: string[];
  noSubjectCount: number;
  /** Referensi inti lengkap, tetapi apoteker (author) kosong → tertahan. */
  noAuthor: string[];
  noAuthorCount: number;
  /**
   * Belum terkirim: jawaban 3.3 (alergi/ROTD) tidak sesuai catatan alergi resep —
   * "Ada" padahal catatannya kosong/"-"/"tidak ada"/"disangkal" (proc SIMGOS
   * menganggap teks apa pun = ada), atau "Tidak ada" padahal ada catatan lain.
   */
  allergyMismatch: string[];
  allergyMismatchCount: number;
}

type CheckRow = {
  total: number | bigint;
  sent: number | bigint | null;
  ready: number | bigint | null;
  refreshable: number | bigint | null;
  waitingEncounter: number | bigint | null;
  noSubjectCount: number | bigint | null;
  noSubject: string | null;
  noAuthorCount: number | bigint | null;
  noAuthor: string | null;
};

/** Contoh kunci lewat GROUP_CONCAT — 40 × 22 karakter tetap di bawah batas bawaan 1.024. */
const sampleKeys = (cond: string) =>
  `SUBSTRING_INDEX(GROUP_CONCAT(IF(${cond}, x.refId, NULL) ORDER BY x.refId DESC SEPARATOR ','), ',', ${SAMPLE})`;

/** Catatan alergi resep yang bermakna "tidak ada alergi" (huruf kecil, dipangkas). */
const NO_ALLERGY_TEXTS = [
  "",
  "-",
  "--",
  "tidak",
  "tidak ada",
  "tdk ada",
  "disangkal",
  "tidak ada / disangkal",
  "negatif",
  "nihil",
];

/** Jawaban 3.3 di struktur SIMGOS (grup tersarang) atau Q0007 setingkat. */
const Q33_SQL =
  "COALESCE(JSON_EXTRACT(q.`item`, '$[0].item[5].item[2].answer[0].valueBoolean'), " +
  "JSON_EXTRACT(q.`item`, '$[2].item[2].answer[0].valueBoolean'))";

const splitKeys = (v: string | null) =>
  v
    ? v
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
    : [];
const num = (v: number | bigint | null | undefined) => Number(v ?? 0);

/**
 * Periksa kesehatan antrean pengkajian resep (BACA saja). Dihitung di server
 * DB → satu baris hasil (mengirim ribuan baris lewat jaringan jauh lebih lambat).
 * `getEncounter` hanya dihitung bila referensi inti belum lengkap.
 */
export async function checkQuestionnaireResponse(): Promise<QuestionnaireResponseCheck> {
  const noAllergy = NO_ALLERGY_TEXTS.map(() => "?").join(", ");
  const [rows, allergyRows] = await Promise.all([
    simgosQuery<CheckRow>(
      "SELECT COUNT(*) AS total, SUM(x.sent) AS sent, " +
        "SUM(NOT x.sent AND x.core AND x.authorOk) AS ready, " +
        "SUM(NOT x.sent AND NOT x.core AND x.encOk AND x.subjOk) AS refreshable, " +
        "SUM(NOT x.sent AND NOT x.core AND NOT x.encOk) AS waitingEncounter, " +
        "SUM(NOT x.sent AND NOT x.core AND x.encOk AND NOT x.subjOk) AS noSubjectCount, " +
        `${sampleKeys("NOT x.sent AND NOT x.core AND x.encOk AND NOT x.subjOk")} AS noSubject, ` +
        "SUM(NOT x.sent AND x.core AND NOT x.authorOk) AS noAuthorCount, " +
        `${sampleKeys("NOT x.sent AND x.core AND NOT x.authorOk")} AS noAuthor ` +
        "FROM (SELECT q.`refId` AS refId, " +
        `NOT ${QR_UNSENT_SQL} AS sent, ` +
        `${QR_CORE_READY_SQL} AS core, ` +
        `${qrRefOk("q.`author`", "Practitioner")} AS authorOk, ` +
        `IF(NOT ${QR_UNSENT_SQL} OR ${QR_CORE_READY_SQL}, 1, ${QR_ENCOUNTER_OK_SQL}) AS encOk, ` +
        `IF(NOT ${QR_UNSENT_SQL} OR ${QR_CORE_READY_SQL}, 1, ${QR_SUBJECT_OK_SQL}) AS subjOk ` +
        "FROM `kemkes-ihs`.`questionnaire_response` q) x",
    ),
    simgosQuery<{ n: number | bigint | null; sampleKeys: string | null }>(
      "SELECT COUNT(*) AS n, " +
        `SUBSTRING_INDEX(GROUP_CONCAT(y.refId ORDER BY y.refId DESC SEPARATOR ','), ',', ${SAMPLE}) AS sampleKeys ` +
        "FROM (SELECT q.`refId` AS refId, " +
        `${Q33_SQL} AS v33, ` +
        `LOWER(TRIM(IFNULL(op.\`ALERGI_OBAT\`, ''))) IN (${noAllergy}) AS noAllergy ` +
        "FROM `kemkes-ihs`.`questionnaire_response` q " +
        "JOIN `layanan`.`order_resep` op ON op.`NOMOR` = q.`refId` " +
        `WHERE ${QR_UNSENT_SQL}) y ` +
        "WHERE (y.v33 = CAST('true' AS JSON) AND y.noAllergy) OR (y.v33 = CAST('false' AS JSON) AND NOT y.noAllergy)",
      NO_ALLERGY_TEXTS,
    ),
  ]);
  const r = rows[0];
  const a = allergyRows[0];
  return {
    total: num(r?.total),
    sent: num(r?.sent),
    ready: num(r?.ready),
    refreshable: num(r?.refreshable),
    waitingEncounter: num(r?.waitingEncounter),
    noSubject: splitKeys(r?.noSubject ?? null),
    noSubjectCount: num(r?.noSubjectCount),
    noAuthor: splitKeys(r?.noAuthor ?? null),
    noAuthorCount: num(r?.noAuthorCount),
    allergyMismatch: splitKeys(a?.sampleKeys ?? null),
    allergyMismatchCount: num(a?.n),
  };
}

/**
 * Segarkan referensi: `limit` → UJI N baris terbaru; tanpa `limit` → semua
 * sisanya per potongan 500 (berhenti saat potongan tidak penuh).
 */
export async function refreshQuestionnaireResponseRefs(
  limit?: number,
): Promise<{ updated: number }> {
  if (limit != null) {
    return {
      updated: await simgosRefreshQuestionnaireResponseRefs(
        Math.min(Math.max(1, limit), CHUNK),
      ),
    };
  }
  let updated = 0;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const n = await simgosRefreshQuestionnaireResponseRefs(CHUNK);
    updated += n;
    if (n < CHUNK) break;
  }
  return { updated };
}
