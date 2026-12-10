// lib/ihs/registry.ts
// ─────────────────────────────────────────────────────────────
// Registry spec sinkronisasi 28 modul IHS (SIMGOS → Satu Sehat).
// Satu sumber kebenaran: tabel staging, kolom penanda kirim (`id`),
// kunci sumber, flag kesiapan, dan kolom yang ditampilkan.
//
// Tambah modul baru = tambah satu entri di sini (lihat workflow doc).
// Semua nilai bersifat internal/tepercaya (bukan input user).
// ─────────────────────────────────────────────────────────────

export type SyncReadyFlag = "send" | "statusRequest" | "get" | null;
export type SyncCellType =
  | "text"
  | "json-name"
  | "nik"
  | "date"
  | "datetime"
  | "code"
  /** Status Encounter (kode FHIR) — klien menampilkannya sebagai chip berlabel. */
  | "status"
  /** Kelas kunjungan Encounter (kode v3-ActCode) — klien menampilkannya sebagai chip. */
  | "class"
  /** Tanggal dari awalan YYMMDD (mis. No. Pendaftaran "2612051006" → 05 Des 2026). */
  | "yymmdd";

/** Satu ketergantungan referensi (resource lain yang harus terkirim dulu). */
export interface DependsRef {
  refCol: string; // kolom JSON pemegang referensi, mis. "subject"
  refPath: string; // path ke reference, mis. "$.reference"
  label: string; // nama resource dependensi, mis. "Patient"
}

export interface SyncColumn {
  col: string; // nama kolom di tabel staging
  label: string; // judul kolom di UI
  type: SyncCellType;
  /**
   * Bila diisi, nilai diekstrak SERVER-SIDE dari kolom JSON via
   * JSON_EXTRACT (mis. "$.display") — hanya skalar yang ditarik, jauh lebih
   * ringan daripada mentransfer seluruh blob JSON.
   */
  jsonPath?: string;
  /**
   * Sumber cadangan bila (col, jsonPath) null — dipakai untuk kolom polimorfik
   * seperti Observation.value[x] (valueQuantity / valueString /
   * valueCodeableConcept / valueBoolean). Nilai pertama yang tak-null dipakai.
   * Dikomposisi di JS (bukan COALESCE SQL) agar aman dari campuran collation.
   */
  alt?: { col: string; jsonPath?: string }[];
  /**
   * Pemetaan nilai mentah → label tampil (mis. {"1":"Resep","2":"Penyerahan"}).
   * Diterapkan server-side saat merakit cell; nilai di luar peta ditampilkan apa
   * adanya.
   */
  valueMap?: Record<string, string>;
  /**
   * Kolom VIRTUAL: tidak dibaca dari tabel staging (tanpa SELECT) — nilainya
   * diisi pengayaan server-side modul (mis. Practitioner "Profesi" dari master
   * pegawai). Tanpa pengayaan, sel tetap kosong.
   */
  virtual?: boolean;
}

export interface IhsModuleSpec {
  module: string; // slug URL, mis. "patient"
  resourceType: string; // "Patient"
  table: string; // tabel staging di `kemkes-ihs`
  keyCol: string; // kunci sumber utama (mis. refId)
  /**
   * Kolom kunci TAMBAHAN — hanya untuk tabel ber-PK komposit di mana keyCol
   * TIDAK unik (mis. `observation` PK=(refId,jenis); `medication`
   * PK=(refId,barang,group_racikan)). Bila diisi, key baris = keyCol digabung
   * semua keyCols dengan "_" (mis. "989_5", "1410…_780_0") agar unik untuk
   * React & lookup payload. Nilai kolom TIDAK boleh mengandung "_".
   */
  keyCols?: string[];
  keyLabel: string; // judul kolom kunci
  /**
   * Kolom & label untuk fitur "cari" (enableKeySearch). Default: keyCol/keyLabel.
   * Dipakai bila pencarian memakai kolom BERBEDA dari kunci baris — mis.
   * Patient dicari via `nik` (bukan refId/NORM). Prefix match, ramah indeks.
   */
  searchCol?: string;
  searchLabel?: string;
  readyFlag: SyncReadyFlag; // flag "siap kirim"
  /**
   * Ekspresi SQL "siap" pengganti `readyFlag = 1` (konstanta registry, bukan
   * input). Dipakai bila flag SIMGOS menyesatkan — mis. Practitioner: `get=1`
   * justru menandai NIK rusak, jadi siap = NIK 16 digit (bisa dicari).
   */
  readyExpr?: string;
  orderCol: string; // kolom untuk ORDER BY DESC
  columns: SyncColumn[]; // kolom tambahan yang ditampilkan
  /** Kolom yang dikonversi ke boolean saat merakit payload FHIR. */
  boolCols?: string[];
  /** Kolom bookkeeping tambahan yang dikecualikan dari payload. */
  payloadExclude?: string[];
  /**
   * Bila true, baris "belum terkirim" bisa dirakit payload-nya langsung dari
   * tabel SUMBER (mis. `master.pasien`) — bukan dari staging yang kosong.
   * Dipakai untuk alur "POST manual". Assembler-nya modul-spesifik.
   */
  createFromMaster?: boolean;
  /**
   * Sumber "Nama" cadangan dari tabel master, untuk mengisi kolom bertipe
   * `json-name` yang kosong pada baris skeleton (belum terkirim). Di-JOIN
   * lewat `keyCol` = kunci baris (mis. NORM). Read-only.
   */
  masterName?: {
    schema: string; // mis. "master"
    table: string; // mis. "pasien"
    keyCol: string; // kolom kunci di master (cocok dgn key baris), mis. "NORM"
    nameCol: string; // kolom nama, mis. "NAMA"
  };
  /**
   * Deteksi baris "pernah dikirim tapi belum punya id": cocokkan kolom NIK
   * staging dengan identifier yang pernah di-POST (delivery_logs) untuk
   * `logResourceType`. Read dari DB kita sendiri.
   */
  attemptMatch?: {
    logResourceType: string; // mis. "Patient"
    nikCol: string; // kolom NIK di staging, mis. "nik"
  };
  /**
   * Filter tanggal. Dua bentuk:
   *  - `yymmdd-prefix`: kolom ter-index diawali `YYMMDD` (mis. refId encounter
   *    `2608310007`, atau `nopen` No. Pendaftaran `2608270011`) — range indeks,
   *    sangat ringan.
   *  - `timestamp`: kolom DATETIME/TIMESTAMP biasa (mis. `getDate` pada
   *    Practitioner) — difilter `BETWEEN from 00:00:00 AND to 23:59:59`.
   */
  dateKey?:
    | {
        kind: "yymmdd-prefix";
        keyLength: number; // total panjang nilai kolom (mis. 10) untuk padding range
        /** Kolom yang di-filter. Default: keyCol. Mis. "nopen" bila keyCol bukan tanggal. */
        col?: string;
      }
    | {
        kind: "timestamp";
        col: string; // kolom DATETIME/TIMESTAMP yang di-filter (mis. "getDate")
      };
  /**
   * Ketergantungan referensi: resource ini butuh resource lain terkirim dulu.
   * Bila baris belum terkirim DAN referensinya belum terbentuk (mis.
   * encounter.subject.reference = `Patient/<id>` belum ada), tampilkan notice
   * "Menunggu <label>". Deteksi via JSON_EXTRACT server-side.
   *
   * Bisa satu referensi ATAU beberapa (mis. MedicationRequest butuh Medication
   * DAN Encounter) — baris "menunggu" bila SALAH SATU referensi belum ada,
   * dan chip menampilkan nama referensi yang masih kurang.
   */
  dependsOn?: DependsRef | DependsRef[];
  /**
   * Kolom pemegang referensi Patient (subject) untuk resource KLINIS — dipakai
   * MELENGKAPI payload saat kolom itu BASI/null. Kolom `subject`/`patient`
   * dimaterialisasi trigger SIMGOS HANYA saat baris dibuat (dan hanya bila
   * pasien sudah punya IHS id saat itu); bila Patient di-POST BELAKANGAN,
   * kolomnya tetap null → payload gagal ("subject mandatory"). Kita resolusi
   * live via `nopen` → `Patient/<id>` (read-only), sama seperti Encounter.subject.
   *
   * Default (bila tak diisi) untuk modul dependen-Encounter:
   * `{ refCol: "subject", refPath: "$.reference" }`. AllergyIntolerance memakai
   * kolom `patient`, jadi diisi eksplisit. Resource definitional (Medication)
   * tak punya subject → biarkan kosong (dan bukan dependen-Encounter).
   */
  subjectRef?: DependsRef;
  /**
   * Bila diisi, tiap baris menampilkan tombol "Detail" yang menuju
   * `${detailBase}/${key}` — halaman rincian resource (mis. encounter →
   * kumpulan Condition/Observation/Procedure/… berdasar No. Pendaftaran).
   */
  detailBase?: string;
  /**
   * Kondisi dasar (WHERE) untuk MEMBATASI baris modul ini pada tabel yang
   * TERCAMPUR — mis. hanya LAB (kategori "Laboratory procedure", code
   * 108252007) dari `service_request` yang juga memuat Radiologi. Diterapkan
   * ke SEMUA kueri (summary + rows). Nilai internal/tepercaya.
   */
  baseFilter?: {
    col: string; // kolom sumber (mis. "category")
    jsonPath?: string; // path skalar (mis. "$[0].coding[0].code")
    equals: string; // nilai yang harus cocok
  };
}

/** Label tipe fisik Location (location-physical-type) untuk sel tabel. */
const LOCATION_PHYSICAL_LABEL: Record<string, string> = {
  si: "Area",
  bu: "Gedung",
  wi: "Sayap",
  lvl: "Lantai",
  wa: "Bangsal",
  ro: "Ruang",
  bd: "Tempat tidur",
};

export const IHS_MODULES: Record<string, IhsModuleSpec> = {
  patient: {
    module: "patient",
    resourceType: "Patient",
    table: "patient",
    keyCol: "refId",
    keyLabel: "NORM",
    // Pencarian pasien memakai NIK (kolom `nik`), bukan NORM.
    searchCol: "nik",
    searchLabel: "NIK",
    readyFlag: "statusRequest",
    orderCol: "getDate",
    columns: [
      { col: "nik", label: "NIK", type: "code" },
      // Nama: staging kosong utk baris belum terkirim → diganti nama master
      // (enrichMasterName). Kolom "Mode" dihapus: httpRequest selalu GET.
      { col: "name", label: "Nama", type: "json-name" },
      { col: "getDate", label: "Diperbarui", type: "date" },
    ],
    boolCols: ["active", "deceasedBoolean"],
    payloadExclude: ["multipleBirthBoolean", "multipleBirthInteger"],
    createFromMaster: true,
    masterName: {
      schema: "master",
      table: "pasien",
      keyCol: "NORM",
      nameCol: "NAMA",
    },
    attemptMatch: { logResourceType: "Patient", nikCol: "nik" },
  },

  encounter: {
    module: "encounter",
    resourceType: "Encounter",
    table: "encounter",
    keyCol: "refId",
    keyLabel: "No. Pendaftaran",
    readyFlag: "send",
    // refId = PK ber-encoding tanggal → ORDER pakai PK (tanpa filesort).
    orderCol: "refId",
    columns: [
      // Skalar ringan diekstrak server-side dari kolom JSON (bukan blob penuh).
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "status", label: "Status", type: "status" },
      { col: "class", label: "Kelas", type: "class", jsonPath: "$.code" },
      { col: "period", label: "Mulai", type: "datetime", jsonPath: "$.start" },
      { col: "sendDate", label: "Diproses", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10 },
    dependsOn: { refCol: "subject", refPath: "$.reference", label: "Patient" },
    detailBase: "/encounter",
  },

  allergy: {
    module: "allergy",
    resourceType: "AllergyIntolerance",
    table: "allergy_intolerance",
    keyCol: "refId",
    keyLabel: "ID Alergi",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "patient", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Alergen", type: "text", jsonPath: "$.coding[0].display" },
      // Kategori dari riwayat_alergi.JENIS; kosong → `[null]` → ditolak Satu Sehat
      // (Rule 10075) → chip "Kosong" (requiredCells di klien). Status klinis
      // selalu active/confirmed → tidak ditampilkan.
      {
        col: "category",
        label: "Kategori",
        type: "text",
        jsonPath: "$[0]",
        valueMap: {
          null: "",
          medication: "Obat",
          food: "Makanan",
          environment: "Lingkungan",
          biologic: "Biologis",
        },
      },
      { col: "code", label: "Keterangan", type: "text", jsonPath: "$.text", valueMap: { null: "", "-": "" } },
      { col: "recordedDate", label: "Direkam", type: "date" },
    ],
    // AllergyIntolerance dikirim BERDASARKAN encounter → butuh encounter.reference.
    // Belum terkirim + reference kosong ⇒ "Menunggu Encounter" (pasien belum
    // punya kunjungan yang terkirim ke Satu Sehat).
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
    // Subject Pasien di kolom `patient` (bukan `subject`) — override default.
    subjectRef: { refCol: "patient", refPath: "$.reference", label: "Patient" },
    // Filter tanggal via prefix yymmdd pada No. Pendaftaran (nopen, 10 digit).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
  },

  // ── ServiceRequest: satu resource, beberapa jenis tindakan ──
  // Semua butuh encounter.reference untuk dikirim → dependsOn Encounter.

  // Laboratorium — dari tabel `service_request` yang TERCAMPUR (LAB + Radiologi);
  // difilter hanya kategori "Laboratory procedure" (code 108252007).
  "servicerequest-lab": {
    module: "servicerequest-lab",
    resourceType: "ServiceRequest",
    table: "service_request",
    keyCol: "refId",
    keyLabel: "No. Layanan",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Layanan", type: "text", jsonPath: "$.text" },
      { col: "performer", label: "Petugas", type: "text", jsonPath: "$[0].display" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "occurrenceDateTime", label: "Waktu", type: "date" },
    ],
    baseFilter: {
      col: "category",
      jsonPath: "$[0].coding[0].code",
      equals: "108252007",
    },
    // Filter tanggal by No. Pendaftaran (nopen, ter-index, encoding YYMMDD).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Jadwal Kontrol — tabel khusus.
  "servicerequest-jadwal": {
    module: "servicerequest-jadwal",
    resourceType: "ServiceRequest",
    table: "service_request_jadwal_kontrol",
    keyCol: "refId",
    keyLabel: "No. Layanan",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Layanan", type: "text", jsonPath: "$.coding[0].display" },
      { col: "performer", label: "Dokter", type: "text", jsonPath: "$[0].display" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "occurrenceDateTime", label: "Waktu", type: "date" },
    ],
    // Filter tanggal by No. Pendaftaran (nopen, ter-index, encoding YYMMDD).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Pemeriksaan EKG — tabel khusus.
  "servicerequest-ekg": {
    module: "servicerequest-ekg",
    resourceType: "ServiceRequest",
    table: "service_request_pemeriksaan_ekg",
    keyCol: "refId",
    keyLabel: "No. Layanan",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Layanan", type: "text", jsonPath: "$.coding[0].display" },
      { col: "performer", label: "Petugas", type: "text", jsonPath: "$[0].display" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "occurrenceDateTime", label: "Waktu", type: "date" },
    ],
    // Filter tanggal by No. Pendaftaran (nopen, ter-index, encoding YYMMDD).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Rencana Rawat Inap (Surat Perintah Rawat Inap) — tabel khusus.
  "servicerequest-ranap": {
    module: "servicerequest-ranap",
    resourceType: "ServiceRequest",
    table: "service_request_perencana_rawat_inap",
    keyCol: "refId",
    keyLabel: "No. Layanan",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Layanan", type: "text", jsonPath: "$.text" },
      { col: "requester", label: "Dokter pengirim", type: "text", jsonPath: "$.display" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "occurrencePeriod", label: "Mulai", type: "date", jsonPath: "$.start" },
    ],
    // Filter tanggal by No. Pendaftaran (nopen, ter-index, encoding YYMMDD).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Specimen — harus terkait ServiceRequest yang SUDAH terkirim (punya id).
  // request = [{ reference: "ServiceRequest/<id>" }]; kosong ⇒ "Menunggu ServiceRequest".
  specimen: {
    module: "specimen",
    resourceType: "Specimen",
    table: "specimen",
    keyCol: "refId",
    keyLabel: "No. Spesimen",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "type", label: "Jenis", type: "text", jsonPath: "$.coding[0].display" },
      // Verifikasi tautan ServiceRequest: terisi "ServiceRequest/<id>" bila SR-nya
      // SUDAH terkirim (punya id); kosong ⇒ baris ditandai "Menunggu ServiceRequest".
      {
        col: "request",
        label: "ServiceRequest",
        type: "code",
        jsonPath: "$[0].reference",
      },
      // Kolom status dibuang (Fase 6i): 100% baris "available", tidak informatif.
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "receivedTime", label: "Diterima", type: "date" },
    ],
    // Filter tanggal by No. Pendaftaran (nopen, ter-index, encoding YYMMDD).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: {
      refCol: "request",
      refPath: "$[0].reference",
      label: "ServiceRequest",
    },
  },

  // ── Condition: satu resource, beberapa jenis (tabel berbeda) ──
  // Semua butuh encounter.reference untuk dikirim → dependsOn Encounter.

  // Diagnosis kunjungan — tabel utama.
  condition: {
    module: "condition",
    resourceType: "Condition",
    table: "condition",
    keyCol: "refId",
    keyLabel: "No. Diagnosis",
    // Cari baris berdasarkan No. Pendaftaran (nopen), bukan refId (id diagnosa).
    searchCol: "nopen",
    searchLabel: "No. Pendaftaran",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Diagnosis", type: "text", jsonPath: "$.coding[0].display" },
      { col: "code", label: "Kode", type: "code", jsonPath: "$.coding[0].code" },
      {
        col: "clinicalStatus",
        label: "Status",
        type: "code",
        jsonPath: "$.coding[0].code",
      },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
    ],
    // Filter tanggal by No. Pendaftaran (nopen, ter-index, encoding YYMMDD).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Anamnesis (riwayat keluhan).
  "condition-anamnesis": {
    module: "condition-anamnesis",
    resourceType: "Condition",
    table: "condition_anamnesis",
    keyCol: "refId",
    keyLabel: "No. Diagnosis",
    searchCol: "nopen",
    searchLabel: "No. Pendaftaran",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Kondisi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "clinicalStatus",
        label: "Status",
        type: "code",
        jsonPath: "$.coding[0].code",
      },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "recordedDate", label: "Direkam", type: "date" },
    ],
    // Filter tanggal by No. Pendaftaran (nopen, ter-index, encoding YYMMDD).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Riwayat penyakit dahulu.
  "condition-riwayat": {
    module: "condition-riwayat",
    resourceType: "Condition",
    table: "condition_riwayat_penyakit_dahulu",
    keyCol: "refId",
    keyLabel: "No. Diagnosis",
    searchCol: "nopen",
    searchLabel: "No. Pendaftaran",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Kondisi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "clinicalStatus",
        label: "Status",
        type: "code",
        jsonPath: "$.coding[0].code",
      },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "recordedDate", label: "Direkam", type: "date" },
    ],
    // Filter tanggal by No. Pendaftaran (nopen, ter-index, encoding YYMMDD).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Hasil Patologi Anatomi.
  "condition-hasil-pa": {
    module: "condition-hasil-pa",
    resourceType: "Condition",
    table: "condition_hasil_pa",
    keyCol: "refId",
    keyLabel: "No. Diagnosis",
    searchCol: "nopen",
    searchLabel: "No. Pendaftaran",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Kondisi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "clinicalStatus",
        label: "Status",
        type: "code",
        jsonPath: "$.coding[0].code",
      },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "recordedDate", label: "Direkam", type: "date" },
    ],
    // Filter tanggal by No. Pendaftaran (nopen, ter-index, encoding YYMMDD).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Penilaian Tumor (staging).
  "condition-penilaian-tumor": {
    module: "condition-penilaian-tumor",
    resourceType: "Condition",
    table: "condition_penilaian_tumor",
    keyCol: "refId",
    keyLabel: "No. Diagnosis",
    searchCol: "nopen",
    searchLabel: "No. Pendaftaran",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Kondisi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "clinicalStatus",
        label: "Status",
        type: "code",
        jsonPath: "$.coding[0].code",
      },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "recordedDate", label: "Direkam", type: "date" },
    ],
    // Filter tanggal by No. Pendaftaran (nopen, ter-index, encoding YYMMDD).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // ── CarePlan: satu resource, dua jenis (tabel berbeda) ──
  // CarePlan dikirim dalam konteks kunjungan → butuh encounter.reference
  // (baru terbentuk setelah Encounter terkirim) ⇒ dependsOn Encounter.

  // Rencana Perawatan — tabel utama.
  careplan: {
    module: "careplan",
    resourceType: "CarePlan",
    table: "care_plan",
    keyCol: "refId",
    keyLabel: "No. Rencana",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "title", label: "Rencana", type: "text" },
      {
        col: "category",
        label: "Kategori",
        type: "text",
        jsonPath: "$[0].coding[0].display",
      },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "created", label: "Dibuat", type: "date" },
    ],
    // Filter tanggal by No. Pendaftaran (nopen, ter-index, encoding YYMMDD).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Rencana Kontrol (jadwal kontrol ulang) — tabel khusus.
  "careplan-jadwal": {
    module: "careplan-jadwal",
    resourceType: "CarePlan",
    table: "care_plan_jadwal_kontrol",
    keyCol: "refId",
    keyLabel: "No. Rencana",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "title", label: "Rencana Kontrol", type: "text" },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "created", label: "Dibuat", type: "date" },
    ],
    // Filter tanggal by No. Pendaftaran (nopen, ter-index, encoding YYMMDD).
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // ── ClinicalImpression: satu resource, dua jenis (tabel berbeda) ──
  // Kesan/penilaian klinis dikirim dalam konteks kunjungan → butuh
  // encounter.reference (terbentuk setelah Encounter terkirim) ⇒ dependsOn Encounter.

  // Anamnesis (riwayat keluhan) — tabel khusus.
  "clinicalimpression-anamnesis": {
    module: "clinicalimpression-anamnesis",
    resourceType: "ClinicalImpression",
    table: "clinical_impression_anamnesis",
    keyCol: "refId",
    keyLabel: "No. Kesan",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Penilaian", type: "text", jsonPath: "$.coding[0].display" },
      { col: "summary", label: "Ringkasan", type: "text" },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "date", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Diagnosa (kesan/rasional klinis) — tabel khusus.
  "clinicalimpression-diagnosa": {
    module: "clinicalimpression-diagnosa",
    resourceType: "ClinicalImpression",
    table: "clinical_impression_diagnosa",
    keyCol: "refId",
    keyLabel: "No. Kesan",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Penilaian", type: "text", jsonPath: "$.coding[0].display" },
      { col: "summary", label: "Ringkasan", type: "text" },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "date", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // ── Observation: satu resource, banyak jenis (tabel berbeda) ──
  // Semua dikirim dalam konteks kunjungan → butuh encounter.reference
  // (terbentuk setelah Encounter terkirim) ⇒ dependsOn Encounter.
  // Kolom "Nilai" polimorfik: valueQuantity.$.value → valueString →
  // valueCodeableConcept.display → valueBoolean (alt disesuaikan per tabel).

  // Observasi umum / TTV — tabel utama (besar).
  observation: {
    module: "observation",
    resourceType: "Observation",
    table: "observation",
    keyCol: "refId",
    keyCols: ["jenis"], // PK komposit (refId, jenis) → refId tidak unik.
    keyLabel: "No. Observasi",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Observasi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "valueQuantity",
        label: "Nilai",
        type: "text",
        jsonPath: "$.value",
        alt: [{ col: "valueString" }],
      },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "effectiveDateTime", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Anamnesis / riwayat lainnya.
  "observation-anamnesis": {
    module: "observation-anamnesis",
    resourceType: "Observation",
    table: "observation_anamnesis_riwayat_lainnya",
    keyCol: "refId",
    keyLabel: "No. Observasi",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Observasi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "valueQuantity",
        label: "Nilai",
        type: "text",
        jsonPath: "$.value",
        alt: [
          { col: "valueString" },
          { col: "valueCodeableConcept", jsonPath: "$.coding[0].display" },
        ],
      },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "effectiveDateTime", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Faktor risiko.
  "observation-faktor-risiko": {
    module: "observation-faktor-risiko",
    resourceType: "Observation",
    table: "observation_faktor_risiko",
    keyCol: "refId",
    keyCols: ["jenis"], // PK komposit (refId, jenis).
    keyLabel: "No. Observasi",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Observasi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "valueQuantity",
        label: "Nilai",
        type: "text",
        jsonPath: "$.value",
        alt: [
          { col: "valueString" },
          { col: "valueCodeableConcept", jsonPath: "$.coding[0].display" },
        ],
      },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "effectiveDateTime", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Nutrisi (mis. Body surface area).
  "observation-nutrisi": {
    module: "observation-nutrisi",
    resourceType: "Observation",
    table: "observation_nutrisi",
    keyCol: "refId",
    keyCols: ["jenis"], // PK komposit (refId, jenis).
    keyLabel: "No. Observasi",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Observasi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "valueQuantity",
        label: "Nilai",
        type: "text",
        jsonPath: "$.value",
        alt: [{ col: "valueString" }],
      },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "effectiveDateTime", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Pemeriksaan EKG.
  "observation-ekg": {
    module: "observation-ekg",
    resourceType: "Observation",
    table: "observation_pemeriksaan_ekg",
    keyCol: "refId",
    keyLabel: "No. Observasi",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Observasi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "valueQuantity",
        label: "Nilai",
        type: "text",
        jsonPath: "$.value",
        alt: [
          { col: "valueString" },
          { col: "valueCodeableConcept", jsonPath: "$.coding[0].display" },
        ],
      },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "effectiveDateTime", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Penilaian EPFRA.
  "observation-epfra": {
    module: "observation-epfra",
    resourceType: "Observation",
    table: "observation_penilaian_epfra",
    keyCol: "refId",
    keyLabel: "No. Observasi",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Observasi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "valueQuantity",
        label: "Nilai",
        type: "text",
        jsonPath: "$.value",
        alt: [
          { col: "valueString" },
          { col: "valueCodeableConcept", jsonPath: "$.coding[0].display" },
        ],
      },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "effectiveDateTime", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Penilaian GRACE risk score.
  "observation-grace": {
    module: "observation-grace",
    resourceType: "Observation",
    table: "observation_penilaian_grace_risk_skor",
    keyCol: "refId",
    keyLabel: "No. Observasi",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Observasi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "valueQuantity",
        label: "Nilai",
        type: "text",
        jsonPath: "$.value",
        alt: [
          { col: "valueString" },
          { col: "valueCodeableConcept", jsonPath: "$.coding[0].display" },
        ],
      },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "effectiveDateTime", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Penilaian nyeri (punya valueBoolean).
  "observation-nyeri": {
    module: "observation-nyeri",
    resourceType: "Observation",
    table: "observation_penilaian_nyeri",
    keyCol: "refId",
    keyLabel: "No. Observasi",
    readyFlag: "send",
    orderCol: "refId",
    // valueBoolean tinyint → boolean FHIR (bukan 0/1) saat merakit payload.
    boolCols: ["valueBoolean"],
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Observasi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "valueQuantity",
        label: "Nilai",
        type: "text",
        jsonPath: "$.value",
        alt: [
          { col: "valueString" },
          { col: "valueCodeableConcept", jsonPath: "$.coding[0].display" },
          { col: "valueBoolean" },
        ],
      },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "effectiveDateTime", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Penilaian skala Humpty Dumpty (risiko jatuh anak).
  "observation-humpty-dumpty": {
    module: "observation-humpty-dumpty",
    resourceType: "Observation",
    table: "observation_penilaian_skala_humpty_dumpty",
    keyCol: "refId",
    keyLabel: "No. Observasi",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Observasi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "valueQuantity",
        label: "Nilai",
        type: "text",
        jsonPath: "$.value",
        alt: [
          { col: "valueString" },
          { col: "valueCodeableConcept", jsonPath: "$.coding[0].display" },
        ],
      },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "effectiveDateTime", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Penilaian skala Morse (risiko jatuh dewasa).
  "observation-morse": {
    module: "observation-morse",
    resourceType: "Observation",
    table: "observation_penilaian_skala_morse",
    keyCol: "refId",
    keyLabel: "No. Observasi",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Observasi", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "valueQuantity",
        label: "Nilai",
        type: "text",
        jsonPath: "$.value",
        alt: [
          { col: "valueString" },
          { col: "valueCodeableConcept", jsonPath: "$.coding[0].display" },
        ],
      },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "effectiveDateTime", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // ── Procedure: satu resource, dua jenis (tabel berbeda) ──
  // Tindakan dikirim dalam konteks kunjungan → butuh encounter.reference
  // (terbentuk setelah Encounter terkirim) ⇒ dependsOn Encounter.

  // Tindakan umum — tabel utama.
  procedure: {
    module: "procedure",
    resourceType: "Procedure",
    table: "procedure",
    keyCol: "refId",
    keyLabel: "No. Tindakan",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Tindakan", type: "text", jsonPath: "$.coding[0].display" },
      { col: "code", label: "Kode", type: "code", jsonPath: "$.coding[0].code" },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      // SIMGOS tidak pernah mengisi performedPeriod → tanggal diambil dari
      // No. Pendaftaran (selaras dengan saringan tanggal).
      { col: "nopen", label: "Tgl. daftar", type: "yymmdd" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // Tindakan medis — tabel khusus.
  "procedure-tindakan-medis": {
    module: "procedure-tindakan-medis",
    resourceType: "Procedure",
    table: "procedure_tindakan_medis",
    keyCol: "refId",
    keyLabel: "No. Tindakan",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "code", label: "Tindakan", type: "text", jsonPath: "$.coding[0].display" },
      { col: "code", label: "Kode", type: "code", jsonPath: "$.coding[0].code" },
      { col: "status", label: "Status", type: "code" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      // SIMGOS tidak pernah mengisi performedPeriod → tanggal diambil dari
      // No. Pendaftaran (selaras dengan saringan tanggal).
      { col: "nopen", label: "Tgl. daftar", type: "yymmdd" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // ── QuestionnaireResponse (pengkajian resep Q0007) ──
  // Dikirim dalam konteks kunjungan → butuh encounter.reference
  // (terbentuk setelah Encounter terkirim) ⇒ dependsOn Encounter.
  // Status (100% completed) & Kuesioner (100% Q0007) tidak ditampilkan. Jawaban
  // SIMGOS hampir tetap; satu-satunya yang bervariasi = 3.3 alergi/ROTD (dari
  // ALERGI_OBAT). Proc SIMGOS menyarangkan grup 2 & 3 di dalam grup 1 → 3.3 ada
  // di item[0].item[5].item[2]; cadangan untuk struktur Q0007 setingkat.
  "questionnaire-response": {
    module: "questionnaire-response",
    resourceType: "QuestionnaireResponse",
    table: "questionnaire_response",
    keyCol: "refId",
    keyLabel: "No. resep",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "author", label: "Apoteker", type: "text", jsonPath: "$.display" },
      {
        col: "item",
        label: "Alergi/ROTD",
        type: "text",
        jsonPath: "$[0].item[5].item[2].answer[0].valueBoolean",
        alt: [{ col: "item", jsonPath: "$[2].item[2].answer[0].valueBoolean" }],
        valueMap: { true: "Ada", false: "Tidak ada" },
      },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "nopen", label: "Tgl. daftar", type: "yymmdd" },
      { col: "authored", label: "Diisi", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
  },

  // ── Medication (definisi obat / KFA) ──
  // Resource DEFINITIONAL (obat) — tidak terikat Encounter/pasien, jadi TIDAK
  // ada dependsOn. PK komposit (refId, barang, group_racikan) → keyCols.
  medication: {
    module: "medication",
    resourceType: "Medication",
    table: "medication",
    keyCol: "refId",
    keyCols: ["barang", "group_racikan"], // PK komposit → refId tidak unik.
    keyLabel: "Ref obat",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "code", label: "Obat", type: "text", jsonPath: "$.coding[0].display" },
      { col: "code", label: "Kode KFA", type: "code", jsonPath: "$.coding[0].code" },
      { col: "form", label: "Bentuk", type: "text", jsonPath: "$.coding[0].display" },
      {
        col: "jenis",
        label: "Jenis",
        type: "text",
        valueMap: { "1": "Resep", "2": "Penyerahan" },
      },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      // Status selalu `active` (100% data) → diganti tanggal kunjungan.
      { col: "nopen", label: "Tgl. daftar", type: "yymmdd" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
  },

  // ── MedicationRequest (resep obat) ──
  // Butuh DUA referensi: Medication (obat harus terkirim dulu) DAN Encounter
  // (dalam konteks kunjungan). Baris "menunggu" bila salah satu belum ada.
  // PK komposit (refId, barang, group_racikan) → keyCols.
  "medication-request": {
    module: "medication-request",
    resourceType: "MedicationRequest",
    table: "medication_request",
    keyCol: "refId",
    keyCols: ["barang", "group_racikan"],
    keyLabel: "No. resep",
    readyFlag: "send",
    orderCol: "refId",
    // reportedBoolean tinyint → boolean FHIR saat merakit payload.
    boolCols: ["reportedBoolean"],
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      {
        col: "medicationReference",
        label: "Obat",
        type: "text",
        jsonPath: "$.display",
      },
      { col: "requester", label: "Dokter", type: "text", jsonPath: "$.display" },
      // Status selalu `completed` (100% data) → diganti rute & aturan pakai.
      {
        col: "dosageInstruction",
        label: "Rute",
        type: "text",
        jsonPath: "$[0].route.coding[0].code",
        valueMap: {
          O: "Oral",
          P: "Parenteral",
          "inj.intravenous": "Injeksi IV",
          ointment: "Salep",
          lamella: "Lamela",
          ocular: "Mata",
          R: "Rektal",
          Inhal: "Inhalasi",
          otic: "Telinga",
        },
      },
      // Teks aturan pakai (KETERANGAN order resep) — kosong di ±60% data.
      { col: "dosageInstruction", label: "Aturan pakai", type: "text", jsonPath: "$[0].text" },
      { col: "authoredOn", label: "Tgl. resep", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    // Dua dependensi — Medication & Encounter (keduanya harus terkirim dulu).
    dependsOn: [
      {
        refCol: "medicationReference",
        refPath: "$.reference",
        label: "Medication",
      },
      { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
    ],
  },

  // ── MedicationDispense (penyerahan obat) ──
  // Butuh TIGA referensi: Medication, Encounter (kolom `context`), dan
  // MedicationRequest (authorizingPrescription — resep harus terkirim dulu).
  // Tabel SIMGOS: `medication_dispanse` (ejaan apa adanya di DB).
  // PK komposit (refId, barang, group_racikan) → keyCols.
  "medication-dispense": {
    module: "medication-dispense",
    resourceType: "MedicationDispense",
    table: "medication_dispanse",
    keyCol: "refId",
    keyCols: ["barang", "group_racikan"],
    keyLabel: "No. Penyerahan",
    readyFlag: "send",
    orderCol: "refId",
    // Status selalu `completed` → diganti satuan + apoteker (kolom Jumlah dibuang:
    // di 1280 tabel 7 kolom memotong Catatan; jumlah ada di Payload). Satuan
    // kosong (sistem null dari `barang_to_bza` SATUAN tak terpetakan) ditolak
    // Satu Sehat Rule 10050 → chip "Kosong" (requiredCells di klien).
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      {
        col: "medicationReference",
        label: "Obat",
        type: "text",
        jsonPath: "$.display",
      },
      {
        col: "quantity",
        label: "Satuan",
        type: "text",
        jsonPath: "$.code",
        // JSON null → string "null" setelah JSON_UNQUOTE → kosong.
        valueMap: { null: "", "/mL": "per mL" },
      },
      {
        col: "performer",
        label: "Apoteker",
        type: "text",
        jsonPath: "$[0].actor.display",
      },
      { col: "whenHandedOver", label: "Diserahkan", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    // Tiga dependensi — Medication, Encounter (context), MedicationRequest.
    dependsOn: [
      {
        refCol: "medicationReference",
        refPath: "$.reference",
        label: "Medication",
      },
      { refCol: "context", refPath: "$.reference", label: "Encounter" },
      {
        refCol: "authorizingPrescription",
        refPath: "$[0].reference",
        label: "MedicationRequest",
      },
    ],
  },

  // ── MedicationStatement (riwayat penggunaan obat) ──
  // Baris DIBUAT trigger `medication_dispanse_after_update` begitu
  // MedicationDispense punya `id` (terkirim) → urutan kirim: Dispense dulu.
  // Payload tak merujuk Dispense; butuh DUA referensi: Medication DAN Encounter
  // (kolom `context`). PK komposit (refId, barang, group_racikan) → keyCols.
  "medication-statement": {
    module: "medication-statement",
    resourceType: "MedicationStatement",
    table: "medication_statement",
    keyCol: "refId",
    keyCols: ["barang", "group_racikan"],
    keyLabel: "No. Penyerahan",
    readyFlag: "send",
    orderCol: "refId",
    // Status selalu `completed` & No. Pendaftaran sudah ada di kunci → diganti
    // frekuensi (jadwal SELALU terisi dari signa, periode selalu 1 hari) dan
    // keterangan (teks aturan pakai — kosong ±60%, tidak wajib).
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      {
        col: "medicationReference",
        label: "Obat",
        type: "text",
        jsonPath: "$.display",
      },
      {
        col: "dosage",
        label: "Frekuensi",
        type: "text",
        jsonPath: "$[0].timing.repeat.frequency",
        valueMap: {
          null: "",
          "0": "0× (signa kosong)",
          "1": "1× sehari",
          "2": "2× sehari",
          "3": "3× sehari",
          "4": "4× sehari",
          "5": "5× sehari",
          "6": "6× sehari",
        },
      },
      {
        col: "dosage",
        label: "Keterangan",
        type: "text",
        jsonPath: "$[0].text",
        valueMap: { null: "" },
      },
      { col: "effectiveDateTime", label: "Tgl. pakai", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    // Dua dependensi — Medication & Encounter (context).
    dependsOn: [
      {
        refCol: "medicationReference",
        refPath: "$.reference",
        label: "Medication",
      },
      { refCol: "context", refPath: "$.reference", label: "Encounter" },
    ],
  },

  // ── DiagnosticReport (laporan diagnostik / hasil lab) ──
  // Laporan mengagregasi hasil Observation (result[]) dalam konteks kunjungan,
  // atas dasar ServiceRequest (basedOn) & Specimen. Butuh DUA referensi inti:
  // Encounter (konteks) DAN Observation (hasil harus terkirim dulu) — baris
  // "menunggu" bila salah satu belum ada. PK tunggal (refId unik) → tanpa keyCols.
  "diagnostic-report": {
    module: "diagnostic-report",
    resourceType: "DiagnosticReport",
    table: "diagnostic_report",
    keyCol: "refId",
    keyLabel: "No. Laporan",
    readyFlag: "send",
    orderCol: "refId",
    // Status selalu `final` → tidak ditampilkan. Pelaksana = dokter penulis
    // catatan hasil lab (performer[1]); kosong → ditolak Rule 10384 → chip
    // "Kosong" (requiredCells di klien), bisa diisi sakelar Performer default.
    columns: [
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      {
        col: "code",
        label: "Pemeriksaan",
        type: "text",
        jsonPath: "$.coding[0].display",
      },
      {
        col: "category",
        label: "Kategori",
        type: "text",
        jsonPath: "$[0].coding[0].code",
        valueMap: {
          null: "",
          CH: "Kimia klinik",
          HM: "Hematologi",
          IMM: "Imunologi",
          MB: "Mikrobiologi",
          RAD: "Radiologi",
        },
      },
      {
        col: "performer",
        label: "Pelaksana",
        type: "text",
        jsonPath: "$[1].display",
        valueMap: { null: "" },
      },
      { col: "effectiveDateTime", label: "Tanggal", type: "date" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    // Dua dependensi inti — Encounter (konteks) & Observation (hasil/result[]).
    dependsOn: [
      { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
      { refCol: "result", refPath: "$[0].reference", label: "Observation" },
    ],
  },

  // ── Composition (Resume Medis) ──
  // Dokumen FHIR (discharge summary / resume medis). Kolom sudah FHIR-shaped
  // (type/subject/encounter/author/section/…) dibangun ETL SIMGOS, jadi payload
  // dirakit generik. Dependen Encounter + subject Patient (di-resolusi live bila
  // kolomnya basi). DUA sumber terpisah:
  //   • `composition`        → Resume Rawat Jalan. PK `refId` (int, unik).
  //   • `composition_resume` → Resume Rawat Inap.  PK `nopen` (char, unik).
  composition: {
    module: "composition",
    resourceType: "Composition",
    table: "composition",
    keyCol: "refId",
    keyLabel: "Ref Resume",
    searchCol: "nopen",
    searchLabel: "No. Pendaftaran",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "title", label: "Judul", type: "text" },
      { col: "type", label: "Jenis", type: "text", jsonPath: "$.coding[0].display" },
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "status", label: "Status", type: "code" },
      { col: "date", label: "Tanggal", type: "date" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: [
      { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
    ],
  },

  "composition-resume": {
    module: "composition-resume",
    resourceType: "Composition",
    table: "composition_resume",
    keyCol: "nopen",
    keyLabel: "No. Pendaftaran",
    readyFlag: "send",
    orderCol: "nopen",
    columns: [
      { col: "title", label: "Judul", type: "text" },
      { col: "type", label: "Jenis", type: "text", jsonPath: "$.coding[0].display" },
      { col: "subject", label: "Pasien", type: "text", jsonPath: "$.display" },
      { col: "status", label: "Status", type: "code" },
      { col: "date", label: "Tanggal", type: "date" },
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
    ],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    dependsOn: [
      { refCol: "encounter", refPath: "$.reference", label: "Encounter" },
    ],
  },

  // ── EpisodeOfCare (episode perawatan / program penyakit) ──
  // Baris `eof` dibangun proc `episodeOfCare` (dipicu app saat Condition dx-utama
  // ber-kode EOC terkirim — lihat episode-of-care-writeback.ts). Resource ini
  // merujuk Patient & Organization; TIDAK bergantung Encounter (justru Encounter
  // yang merujuk EpisodeOfCare). Butuh `patient.reference` → "Menunggu Patient"
  // bila kosong. PK `refId` (int, = medicalrecord.diagnosa.ID).
  "episode-of-care": {
    module: "episode-of-care",
    resourceType: "EpisodeOfCare",
    table: "eof",
    keyCol: "refId",
    keyLabel: "Ref EOC",
    readyFlag: "send",
    orderCol: "refId",
    columns: [
      { col: "patient", label: "Pasien", type: "text", jsonPath: "$.display" },
      {
        col: "type",
        label: "Jenis",
        type: "text",
        jsonPath: "$[0].coding[0].display",
      },
      // Tanpa kolom Status: proc `episodeOfCare` selalu menulis `active` (100%
      // baris) — tidak informatif, dan tabel lebih lega di layar sempit.
      { col: "nopen", label: "No. Pendaftaran", type: "code" },
      { col: "period", label: "Mulai", type: "date", jsonPath: "$.start" },
    ],
    // Kolom internal SIMGOS (bukan field FHIR) — jangan ikut ke payload.
    payloadExclude: ["type_eoc", "method_kirim"],
    dateKey: { kind: "yymmdd-prefix", keyLength: 10, col: "nopen" },
    // Bergantung Patient (bukan Encounter): "Menunggu Patient" bila ref kosong.
    dependsOn: { refCol: "patient", refPath: "$.reference", label: "Patient" },
  },

  // ── Practitioner (tenaga kesehatan / nakes) ──
  // Resource MASTER nasional: TIDAK dibuat (POST) dari sini — di-RESOLUSI dari
  // Satu Sehat berdasarkan NIK (GET /Practitioner?identifier=nik|<refId>), lalu
  // id + name + meta + dst. di-write-back ke `kemkes-ihs.practitioner` (kolom
  // yang masih kosong). refId = NIK (PK). `getDate` = kapan terakhir diproses
  // → dipakai filter tanggal (timestamp). Tidak bergantung resource lain.
  // Pencarian berdasarkan refId (NIK). "Siap" = NIK 16 digit yang belum ber-ID
  // — flag `get` SIMGOS justru menandai NIK rusak, jadi tidak dipakai. Profesi
  // (+ nama pegawai untuk baris belum ber-ID) diisi pengayaan dari master pegawai.
  practitioner: {
    module: "practitioner",
    resourceType: "Practitioner",
    table: "practitioner",
    keyCol: "refId",
    keyLabel: "NIK",
    searchCol: "refId",
    searchLabel: "NIK",
    readyFlag: null,
    readyExpr: "`refId` REGEXP '^[0-9]{16}$'",
    orderCol: "getDate",
    columns: [
      { col: "name", label: "Nama", type: "json-name" },
      { col: "refId", label: "Profesi", type: "text", virtual: true },
      {
        col: "identifier",
        label: "No. Nakes",
        type: "code",
        jsonPath: "$[0].value",
      },
      {
        col: "gender",
        label: "Jenis kelamin",
        type: "text",
        valueMap: { male: "Laki-laki", female: "Perempuan", other: "Lainnya", unknown: "Tidak diketahui" },
      },
      { col: "getDate", label: "Diperbarui", type: "date" },
    ],
    // Filter tanggal via kolom timestamp `getDate` (bukan encoding YYMMDD).
    dateKey: { kind: "timestamp", col: "getDate" },
  },

  // ── Location (lokasi fasilitas: poli, ruangan, gedung) ──
  // Resource fasilitas yang DIBUAT (POST) ke Satu Sehat lalu id-nya di-write-back
  // ke `kemkes-ihs.location` (via handleClinicalPostResult, id-only by refId).
  // refId = ID ruangan internal SIMGOS (PK). `send` = flag siap. `sendDate` =
  // timestamp (filter tanggal). Kolom staging BELUM sepenuhnya FHIR: `status`
  // tinyint (dipetakan ke kode di route), `mode` kosong (di-default "instance"),
  // `flag` internal (dikecualikan). physicalType/managingOrganization/partOf sudah
  // dibangun trigger `location_before_update`. Pencarian berdasarkan refId (kode).
  location: {
    module: "location",
    resourceType: "Location",
    table: "location",
    keyCol: "refId",
    keyLabel: "Kode Ruangan",
    searchCol: "refId",
    searchLabel: "Kode Ruangan",
    readyFlag: "send",
    orderCol: "sendDate",
    columns: [
      { col: "name", label: "Nama", type: "text" },
      {
        // Trigger: kode ruangan 9 digit = ruang (ro), selain itu area/instalasi (si).
        col: "physicalType",
        label: "Tipe",
        type: "text",
        jsonPath: "$.coding[0].code",
        valueMap: LOCATION_PHYSICAL_LABEL,
      },
      // Trigger: 1 = aktif, 3 = nonaktif (master ruangan); 0 = baris lama sebelum
      // trigger (dikirim sebagai aktif — lihat location-payload.ts).
      { col: "status", label: "Status", type: "text", valueMap: { "0": "Aktif", "1": "Aktif", "2": "Ditangguhkan", "3": "Nonaktif" } },
      { col: "sendDate", label: "Diperbarui", type: "date" },
    ],
    // `status` tinyint & `mode` kosong di-perbaiki di route; `flag`/`alias` bukan
    // field FHIR yang valid dari staging → jangan ikut ke payload.
    payloadExclude: ["flag", "alias"],
    // Filter tanggal via kolom timestamp `sendDate`.
    dateKey: { kind: "timestamp", col: "sendDate" },
  },

  // ── Location · Kamar (master.ruang_kamar → `location_ruang_kamar`) ──
  // Dibuat event SIMGOS `ruangKamarToLocation` (sinkronisasi#19); trigger
  // membangun identifier `<id>-<ruangan>`, nama "KAMAR, RUANGAN", kelas layanan
  // (extension LocationServiceClass dari kelas kamar), managingOrganization dan
  // partOf = Location ruangan (null bila ruangan belum terkirim → send=0).
  // `status` = master.ruang_kamar.STATUS (1 aktif / 0 nonaktif). id ditulis balik
  // id-only by refId (handleClinicalPostResult); trigger after_update lalu
  // menandai tempat tidur kamar itu siap kirim.
  "location-room": {
    module: "location-room",
    resourceType: "Location",
    table: "location_ruang_kamar",
    keyCol: "refId",
    keyLabel: "ID Kamar",
    searchCol: "refId",
    searchLabel: "ID Kamar",
    readyFlag: "send",
    orderCol: "sendDate",
    columns: [
      { col: "name", label: "Nama", type: "text" },
      {
        col: "extension",
        label: "Kelas",
        type: "text",
        jsonPath: "$[0].valueCodeableConcept.coding[0].display",
      },
      { col: "status", label: "Status", type: "text", valueMap: { "0": "Nonaktif", "1": "Aktif" } },
      { col: "sendDate", label: "Diperbarui", type: "date" },
    ],
    payloadExclude: ["alias", "ruangan"],
    dependsOn: { refCol: "partOf", refPath: "$.reference", label: "Ruangan" },
    dateKey: { kind: "timestamp", col: "sendDate" },
  },

  // ── Location · Tempat tidur (master.ruang_kamar_tidur → `location_tempat_tidur`) ──
  // Dibuat event SIMGOS `ruangKamarTidurToLocation` (sinkronisasi#23, tiap
  // perubahan tempat tidur → send=1). Trigger: identifier `<id>-<kamar>`, nama
  // "BED, KAMAR, RUANGAN", kelas & organisasi dari kamar, partOf = Location kamar.
  // `status` = master.ruang_kamar_tidur.STATUS (referensi JENIS=20): 0 tidak
  // aktif · 1 kosong · 2 reservasi · 3 terisi → status + operationalStatus FHIR
  // (location-payload.ts). Siap = send=1 DAN aktif (tempat tidur nonaktif tidak
  // dikirim).
  "location-bed": {
    module: "location-bed",
    resourceType: "Location",
    table: "location_tempat_tidur",
    keyCol: "refId",
    keyLabel: "ID Tempat tidur",
    searchCol: "refId",
    searchLabel: "ID Tempat tidur",
    readyFlag: "send",
    readyExpr: "`send` = 1 AND `status` <> 0",
    orderCol: "sendDate",
    columns: [
      { col: "name", label: "Nama", type: "text" },
      {
        col: "extension",
        label: "Kelas",
        type: "text",
        jsonPath: "$[0].valueCodeableConcept.coding[0].display",
      },
      {
        col: "status",
        label: "Hunian",
        type: "text",
        valueMap: { "0": "Nonaktif", "1": "Kosong", "2": "Reservasi", "3": "Terisi" },
      },
      { col: "sendDate", label: "Diperbarui", type: "date" },
    ],
    payloadExclude: ["alias", "ruang_kamar"],
    dependsOn: { refCol: "partOf", refPath: "$.reference", label: "Kamar" },
    dateKey: { kind: "timestamp", col: "sendDate" },
  },

  // ── Organization (fasilitas / departemen: instalasi, poli, unit) ──
  // Resource fasilitas yang DIBUAT (POST) ke Satu Sehat lalu id-nya di-write-back
  // ke `kemkes-ihs.organization` (via handleClinicalPostResult, id-only by refId).
  // refId = ID unit internal SIMGOS (PK). `send` = flag siap. `sendDate` =
  // timestamp (filter tanggal). `active` tinyint → boolean FHIR (boolCols).
  // type/partOf dibangun trigger HANYA bila unit induk (refId tanpa 2 digit
  // terakhir) sudah ber-id → partOf kosong = "Menunggu Induk". Setelah id
  // terisi, trigger menandai turunan siap; app lalu set send=0 (organization-
  // writeback) → trigger membuat baris Location ruangan. `active` & identifier
  // dilengkapi read-side (organization-payload.ts). `flag`/`alias` bukan field
  // FHIR valid → dikecualikan. Pencarian berdasarkan refId (kode unit).
  organization: {
    module: "organization",
    resourceType: "Organization",
    table: "organization",
    keyCol: "refId",
    keyLabel: "Kode Unit",
    searchCol: "refId",
    searchLabel: "Kode Unit",
    readyFlag: "send",
    orderCol: "sendDate",
    // active tinyint (0/1) → boolean FHIR (Organization.active).
    boolCols: ["active"],
    columns: [
      { col: "name", label: "Nama", type: "text" },
      // Virtual: jenjang dari panjang kode & nama unit induk (enrichOrganizationRows).
      { col: "level", label: "Jenjang", type: "text", virtual: true },
      { col: "parent", label: "Induk", type: "text", virtual: true },
      // Live dari master.ruangan (staging bisa basi) — ditimpa enrichOrganizationRows.
      { col: "active", label: "Status", type: "text", valueMap: { "0": "Nonaktif", "1": "Aktif" } },
      { col: "sendDate", label: "Diperbarui", type: "date" },
    ],
    dependsOn: { refCol: "partOf", refPath: "$.reference", label: "Induk" },
    // `flag`/`alias` (char kosong; FHIR alias = array) bukan field valid dari
    // staging → jangan ikut ke payload.
    payloadExclude: ["flag", "alias"],
    // Filter tanggal via kolom timestamp `sendDate`.
    dateKey: { kind: "timestamp", col: "sendDate" },
  },
};

export function getModuleSpec(module: string): IhsModuleSpec | null {
  return IHS_MODULES[module] ?? null;
}

/** Normalisasi `dependsOn` (satu objek / array / kosong) → array. */
export function depsList(spec: IhsModuleSpec): DependsRef[] {
  if (!spec.dependsOn) return [];
  return Array.isArray(spec.dependsOn) ? spec.dependsOn : [spec.dependsOn];
}

/**
 * Kolom pemegang referensi Patient (subject) untuk resource KLINIS. Eksplisit
 * dari `spec.subjectRef` (mis. AllergyIntolerance → `patient`), atau default
 * `{ refCol: "subject", refPath: "$.reference" }` untuk modul dependen-Encounter.
 * Resource lain (Patient/Encounter/Medication) → null.
 */
export function subjectRefOf(spec: IhsModuleSpec): DependsRef | null {
  if (spec.subjectRef) return spec.subjectRef;
  if (depsList(spec).some((d) => d.label === "Encounter")) {
    return { refCol: "subject", refPath: "$.reference", label: "Patient" };
  }
  return null;
}

/**
 * Ketergantungan Encounter (kolom pemegang `Encounter.reference`, mis.
 * `encounter` atau `context` pada MedicationDispense). null bila tak ada.
 */
export function encounterDepOf(spec: IhsModuleSpec): DependsRef | null {
  return depsList(spec).find((d) => d.label === "Encounter") ?? null;
}
