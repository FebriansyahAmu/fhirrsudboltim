// app/api/ihs/[module]/reconcile/route.ts
// POST — RECONCILE MASSAL staging SIMGOS. 🔒 Terautentikasi + rate-limited.
// Tulis = UPDATE tersanksi; tidak menyentuh Satu Sehat.
//   • module=observation → Observation LAB (jenis=6): perbaiki kode 11477-7 ke
//     katalog LOINC + value/interpretation, per batch (cursor refId).
//   • module=specimen → salin id ServiceRequest terkirim (service_request.id,
//     UUID) ke specimen.request untuk spesimen ber-refId sama (sekali jalan).
//   • module=episode-of-care → action=check: BACA kesehatan `eof`; default:
//     CALL proc `episodeOfCare` utk Condition layak tanpa `eof` (tulis ke-3).
//   • module=questionnaire-response → action=check: BACA kesiapan pengkajian
//     resep; default: UPDATE `send=1` terkunci (tulis ke-9) → trigger SIMGOS
//     mengisi ulang subject/encounter/author/source yang basi.
//   • module=medication + action=check → BACA saja (checkMedication)
//   • module=medication + action=build → CALL proc SIMGOS pembangun `medication`
//     untuk satu jendela tanggal lampau (backfill resep/penyerahan terlewat).
//   • module=medication-request + action=check → BACA saja
//     (checkMedicationRequest); tanpa aksi tulis.
//   • module=medication-dispense + action=check → BACA saja
//     (checkMedicationDispense: SIMGOS + log kirim); tanpa aksi tulis.
//   • module=medication-statement + action=check → BACA saja
//     (checkMedicationStatement: SIMGOS + log kirim); tanpa aksi tulis.
//   • module=allergy + action=check → BACA saja (checkAllergyIntolerance:
//     SIMGOS + catatan baris + log kirim); tanpa aksi tulis.
//   • module=diagnostic-report + action=check → BACA saja (checkDiagnosticReport:
//     SIMGOS + catatan baris + log kirim); tanpa aksi tulis.
//   • module=patient + action=check → BACA saja (checkPatient: SIMGOS + log
//     kirim + catatan baris); tanpa aksi tulis.
//   • module=practitioner + action=check → BACA saja (checkPractitioner:
//     SIMGOS pegawai + log cari + catatan baris); tanpa aksi tulis.
//   • module=location | location-room | location-bed + action=check → BACA
//     saja (checkLocation: tiga jenjang + sinkron SIMGOS + log kirim).
//   • module=organization + action=check → BACA saja (checkOrganization:
//     jenjang unit, status basi vs master, sinkron SIMGOS + log kirim).

import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/app/lib/session";
import { checkRateLimit, RATE_LIMITS } from "@/app/lib/rate-limit";
import { reconcileLabObservationsBatch } from "@/app/lib/dal/lab-writeback";
import {
  reconcileSpecimenRequestRefs,
  reconcileSpecimenSendFlags,
} from "@/app/lib/dal/specimen-writeback";
import {
  reconcileServiceRequestSendFlags,
  reconcileMissingLabSpecimens,
} from "@/app/lib/dal/servicerequest-writeback";
import { reconcileObservationSendFlags } from "@/app/lib/dal/observation-writeback";
import { reconcileTtvIssued } from "@/app/lib/dal/ttv-writeback";
import {
  reconcileEncounterFinished,
  reconcileEncounterDiagnosis,
  revertEncounterInProgress,
  listEncounterDurationAnomalies,
} from "@/app/lib/dal/encounter-writeback";
import {
  reconcileMedicationRefs,
  reconcileMedicationSendFlags,
  reconcileMedicationDispenseAuth,
} from "@/app/lib/dal/medication-writeback";
import { buildMedicationForDate } from "@/app/lib/dal/medication-build";
import { checkMedication } from "@/app/lib/dal/medication-check";
import { checkMedicationRequest } from "@/app/lib/dal/medication-request-check";
import { checkMedicationDispense } from "@/app/lib/dal/medication-dispense-check";
import { checkMedicationStatement } from "@/app/lib/dal/medication-statement-check";
import { checkAllergyIntolerance } from "@/app/lib/dal/allergy-intolerance-check";
import { checkDiagnosticReport } from "@/app/lib/dal/diagnostic-report-check";
import { checkPatient } from "@/app/lib/dal/patient-check";
import { checkPractitioner } from "@/app/lib/dal/practitioner-check";
import { checkLocation } from "@/app/lib/dal/location-check";
import { checkOrganization } from "@/app/lib/dal/organization-check";
import { isLocationModule } from "@/app/lib/ihs/location-payload";
import {
  checkEpisodeOfCare,
  reconcileEpisodeOfCareBacklog,
} from "@/app/lib/dal/episode-of-care-writeback";
import {
  checkQuestionnaireResponse,
  refreshQuestionnaireResponseRefs,
} from "@/app/lib/dal/questionnaire-response-writeback";

const DEFAULT_BATCH = 1000;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ module: string }> },
) {
  const limited = checkRateLimit(request, RATE_LIMITS.api, "ihs");
  if (limited) return limited;

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  }

  const { module } = await params;

  // Specimen: DUA aksi.
  //   • action="trigger" → PEMICU HILIR: flip `send=0` pada Specimen terkirim
  //     yang nyangkut send=1 → trigger membangun Observation lab (`limit` = UJI).
  //   • default → salin id SR terkirim ke `specimen.request` (sekali jalan).
  if (module === "specimen") {
    let action: string | undefined;
    let limit: number | undefined;
    try {
      const body = (await request.json()) as { action?: unknown; limit?: unknown };
      if (typeof body?.action === "string") action = body.action;
      const l = Number(body?.limit);
      if (Number.isFinite(l) && l > 0) limit = Math.floor(l);
    } catch {
      // tanpa body → aksi default.
    }
    try {
      if (action === "trigger") {
        const updated = await reconcileSpecimenSendFlags(limit);
        return NextResponse.json({ updated, pilot: limit != null, done: true });
      }
      const updated = await reconcileSpecimenRequestRefs();
      return NextResponse.json({ updated, done: true });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal reconcile Specimen";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  // EpisodeOfCare: DUA aksi.
  //   • action="check" → BACA saja: tunggakan Condition layak tanpa `eof`,
  //     baris tanpa pasien, duplikat aktif, Encounter yang belum merujuk.
  //   • default → BANGUN `eof` untuk Condition dx-utama EOC terkirim yang belum
  //     punya episode (CALL proc tersanksi `episodeOfCare`, idempotent).
  //     `limit` (opsional) → UJI N terbaru dulu.
  if (module === "episode-of-care") {
    let action: string | undefined;
    let limit: number | undefined;
    try {
      const body = (await request.json()) as { action?: unknown; limit?: unknown };
      if (typeof body?.action === "string") action = body.action;
      const l = Number(body?.limit);
      if (Number.isFinite(l) && l > 0) limit = Math.floor(l);
    } catch {
      // tanpa body → aksi default.
    }
    try {
      if (action === "check") {
        return NextResponse.json(await checkEpisodeOfCare());
      }
      const { eligible, built } = await reconcileEpisodeOfCareBacklog(limit);
      return NextResponse.json({ updated: built, eligible, pilot: limit != null, done: true });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal memproses EpisodeOfCare";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  // QuestionnaireResponse: DUA aksi.
  //   • action="check" → BACA saja: siap kirim, referensi basi yang bisa
  //     disegarkan, menunggu Encounter, ranap tanpa subject, tanpa apoteker.
  //   • default → SEGARKAN REFERENSI (UPDATE `send=1` terkunci, tulis ke-9) →
  //     trigger SIMGOS mengisi ulang referensinya. `limit` → UJI N terbaru dulu.
  if (module === "questionnaire-response") {
    let action: string | undefined;
    let limit: number | undefined;
    try {
      const body = (await request.json()) as { action?: unknown; limit?: unknown };
      if (typeof body?.action === "string") action = body.action;
      const l = Number(body?.limit);
      if (Number.isFinite(l) && l > 0) limit = Math.floor(l);
    } catch {
      // tanpa body → aksi default.
    }
    try {
      if (action === "check") {
        return NextResponse.json(await checkQuestionnaireResponse());
      }
      const { updated } = await refreshQuestionnaireResponseRefs(limit);
      return NextResponse.json({ updated, pilot: limit != null, done: true });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal memproses QuestionnaireResponse";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  // MedicationRequest: hanya PERIKSA (baca saja). Resep dibuat trigger SIMGOS
  // dari obat resep terkirim — aksi tulisnya ada di modul medication.
  if (module === "medication-request") {
    let action: string | undefined;
    try {
      const body = (await request.json()) as { action?: unknown };
      if (typeof body?.action === "string") action = body.action;
    } catch {
      // tanpa body → ditolak di bawah.
    }
    if (action !== "check") {
      return NextResponse.json({ error: "Aksi tidak didukung untuk MedicationRequest" }, { status: 400 });
    }
    try {
      return NextResponse.json(await checkMedicationRequest());
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal memeriksa MedicationRequest";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  // MedicationDispense: hanya PERIKSA (baca saja). Penyerahan dibuat trigger
  // SIMGOS dari obat penyerahan terkirim; satuan BZA & apoteker diperbaiki di
  // master SIMGOS, resep lewat modul medication-request.
  if (module === "medication-dispense") {
    let action: string | undefined;
    try {
      const body = (await request.json()) as { action?: unknown };
      if (typeof body?.action === "string") action = body.action;
    } catch {
      // tanpa body → ditolak di bawah.
    }
    if (action !== "check") {
      return NextResponse.json({ error: "Aksi tidak didukung untuk MedicationDispense" }, { status: 400 });
    }
    try {
      return NextResponse.json(await checkMedicationDispense());
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal memeriksa MedicationDispense";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  // MedicationStatement: hanya PERIKSA (baca saja). Riwayat dibuat trigger
  // SIMGOS begitu penyerahan terkirim; penahannya diperbaiki di halaman hulu.
  if (module === "medication-statement") {
    let action: string | undefined;
    try {
      const body = (await request.json()) as { action?: unknown };
      if (typeof body?.action === "string") action = body.action;
    } catch {
      // tanpa body → ditolak di bawah.
    }
    if (action !== "check") {
      return NextResponse.json({ error: "Aksi tidak didukung untuk MedicationStatement" }, { status: 400 });
    }
    try {
      return NextResponse.json(await checkMedicationStatement());
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal memeriksa MedicationStatement";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  // AllergyIntolerance: hanya PERIKSA (baca saja). Rujukan basi diisi saat
  // kirim; flag `send` tidak menahan antrean → tak perlu tulis SIMGOS.
  if (module === "allergy") {
    let action: string | undefined;
    try {
      const body = (await request.json()) as { action?: unknown };
      if (typeof body?.action === "string") action = body.action;
    } catch {
      // tanpa body → ditolak di bawah.
    }
    if (action !== "check") {
      return NextResponse.json({ error: "Aksi tidak didukung untuk AllergyIntolerance" }, { status: 400 });
    }
    try {
      return NextResponse.json(await checkAllergyIntolerance());
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal memeriksa AllergyIntolerance";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  // DiagnosticReport: hanya PERIKSA (baca saja). Performer kosong diisi sakelar
  // Performer default saat kirim (read-side) → tak perlu tulis SIMGOS.
  if (module === "diagnostic-report") {
    let action: string | undefined;
    try {
      const body = (await request.json()) as { action?: unknown };
      if (typeof body?.action === "string") action = body.action;
    } catch {
      // tanpa body → ditolak di bawah.
    }
    if (action !== "check") {
      return NextResponse.json({ error: "Aksi tidak didukung untuk DiagnosticReport" }, { status: 400 });
    }
    try {
      return NextResponse.json(await checkDiagnosticReport());
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal memeriksa DiagnosticReport";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  if (module === "practitioner") {
    let action: string | undefined;
    try {
      const body = (await request.json()) as { action?: unknown };
      if (typeof body?.action === "string") action = body.action;
    } catch {
      // tanpa body → ditolak di bawah.
    }
    if (action !== "check") {
      return NextResponse.json({ error: "Aksi tidak didukung untuk Practitioner" }, { status: 400 });
    }
    try {
      return NextResponse.json(await checkPractitioner());
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal memeriksa Practitioner";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  if (isLocationModule(module)) {
    let action: string | undefined;
    try {
      const body = (await request.json()) as { action?: unknown };
      if (typeof body?.action === "string") action = body.action;
    } catch {
      // tanpa body → ditolak di bawah.
    }
    if (action !== "check") {
      return NextResponse.json({ error: "Aksi tidak didukung untuk Location" }, { status: 400 });
    }
    try {
      return NextResponse.json(await checkLocation());
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal memeriksa Location";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  if (module === "organization") {
    let action: string | undefined;
    try {
      const body = (await request.json()) as { action?: unknown };
      if (typeof body?.action === "string") action = body.action;
    } catch {
      // tanpa body → ditolak di bawah.
    }
    if (action !== "check") {
      return NextResponse.json({ error: "Aksi tidak didukung untuk Organization" }, { status: 400 });
    }
    try {
      return NextResponse.json(await checkOrganization());
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal memeriksa Organization";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  if (module === "patient") {
    let action: string | undefined;
    try {
      const body = (await request.json()) as { action?: unknown };
      if (typeof body?.action === "string") action = body.action;
    } catch {
      // tanpa body → ditolak di bawah.
    }
    if (action !== "check") {
      return NextResponse.json({ error: "Aksi tidak didukung untuk Patient" }, { status: 400 });
    }
    try {
      return NextResponse.json(await checkPatient());
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal memeriksa Patient";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  // Medication: PEMICU HILIR — flip `send=0` pada Medication resep (jenis=1)
  // terkirim yang nyangkut `send=1` → trigger SIMGOS membuat MedicationRequest
  // yang hilang. Dispense (jenis=2) SENGAJA tidak disentuh: authorizingPrescription
  // baru resolve bila Request sudah terkirim, jadi dispense lahir lewat urutan
  // kirim. `limit` (opsional, dari body) → mode UJI (pilot) N baris terbaru
  // sebelum batch penuh. Lalu propagasikan referensi ke baris hilir yang sudah
  // ada (memperbaiki medicationReference basi).
  if (module === "medication") {
    let limit: number | undefined;
    let action: string | undefined;
    let date: string | undefined;
    try {
      const body = (await request.json()) as {
        limit?: unknown;
        action?: unknown;
        date?: unknown;
      };
      if (typeof body?.action === "string") action = body.action;
      if (typeof body?.date === "string") date = body.date;
      const l = Number(body?.limit);
      if (Number.isFinite(l) && l > 0) limit = Math.floor(l);
    } catch {
      // tanpa body → batch penuh.
    }
    // action="build" → BANGUN baris `medication` yang terlewat untuk SATU jendela
    // (`date`-1 … `date`) via CALL proc SIMGOS sendiri (orderResepToMedication +
    // pelayanaResepToMedication). Klien mengulang per jendela dalam rentang.
    // action="check" → BACA saja: kesiapan kirim (tanpa KFA, menunggu Encounter,
    // resep tanpa MedicationRequest, penyerahan yang auth-nya bisa diisi).
    if (action === "check") {
      try {
        return NextResponse.json(await checkMedication());
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Gagal memeriksa Medication";
        return NextResponse.json({ error: msg }, { status: 502 });
      }
    }
    if (action === "build") {
      if (!date) {
        return NextResponse.json({ error: "date wajib diisi" }, { status: 400 });
      }
      try {
        const result = await buildMedicationForDate(date);
        return NextResponse.json(result);
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Gagal membangun Medication";
        return NextResponse.json({ error: msg }, { status: 400 });
      }
    }
    try {
      const created = await reconcileMedicationSendFlags(limit);
      // Pelengkap: rapikan referensi basi pada baris hilir yang sudah ada.
      const refs = await reconcileMedicationRefs();
      // Backfill authorizingPrescription pada dispense yg request-nya kini
      // sudah terkirim (no-op selama belum ada request terkirim).
      const dispenseAuth = await reconcileMedicationDispenseAuth();
      return NextResponse.json({
        updated: created,
        refsUpdated: refs,
        dispenseAuthUpdated: dispenseAuth,
        pilot: limit != null,
        done: true,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal reconcile Medication";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  // ServiceRequest (semua jenis): "Bangun Specimen & ImagingStudy" — DUA
  // mekanisme, keduanya membangun data hilir yang hilang:
  //   (a) flip `send=0` pada SR lab (JENIS=8) & radiologi (JENIS=7) terkirim yang
  //       nyangkut `send=1` → trigger `service_request_after_update` membangun
  //       Specimen / ImagingStudy (kasus order BER-petugas; tunggakan sejak ~10 Agu).
  //   (b) INSERT langsung `specimen` untuk order lab terkirim TANPA petugas
  //       (performer null) yang tak pernah memicu trigger (trigger memaksa send=0
  //       → tak ada transisi). Menyalin persis statement trigger, idempotent.
  // `limit` (opsional) → UJI N baris terbaru dulu sebelum batch penuh (berlaku
  // untuk kedua mekanisme). `updated` = total baris terbentuk (a + b).
  if (module.startsWith("servicerequest")) {
    let limit: number | undefined;
    try {
      const body = (await request.json()) as { limit?: unknown };
      const l = Number(body?.limit);
      if (Number.isFinite(l) && l > 0) limit = Math.floor(l);
    } catch {
      // tanpa body → batch penuh.
    }
    try {
      const sendFlipped = await reconcileServiceRequestSendFlags(limit);
      const specimensInserted = await reconcileMissingLabSpecimens(limit);
      return NextResponse.json({
        updated: sendFlipped + specimensInserted,
        sendFlipped,
        specimensInserted,
        pilot: limit != null,
        done: true,
      });
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "Gagal reconcile ServiceRequest";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  // Encounter: "Sesuaikan status selesai" — setel status='finished' (+ period.end)
  // pada encounter yang benar-benar selesai (kunjungan inti KELUAR & STATUS=2 +
  // ada diagnosa), mem-bypass syarat final tagihan yang membuat sumber SIMGOS
  // mandek 'in-progress'. `limit` (opsional) → UJI N baris terbaru dulu. DB-only.
  if (module === "encounter") {
    let limit: number | undefined;
    let action: string | undefined;
    let from: string | undefined;
    let to: string | undefined;
    const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
    try {
      const body = (await request.json()) as {
        limit?: unknown;
        action?: unknown;
        from?: unknown;
        to?: unknown;
      };
      if (typeof body?.action === "string") action = body.action;
      const l = Number(body?.limit);
      if (Number.isFinite(l) && l > 0) limit = Math.floor(l);
      if (typeof body?.from === "string" && DATE_RE.test(body.from)) from = body.from;
      if (typeof body?.to === "string" && DATE_RE.test(body.to)) to = body.to;
    } catch {
      // tanpa body → batch penuh.
    }
    // action="anomalies" → BACA daftar encounter selesai-berdiagnosa tapi durasi
    // MASUK→KELUAR tidak wajar (disisihkan dari reconcile) untuk ditinjau.
    if (action === "anomalies") {
      try {
        const anomalies = await listEncounterDurationAnomalies(limit);
        return NextResponse.json({ anomalies, count: anomalies.length });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Gagal memuat anomali";
        return NextResponse.json({ error: msg }, { status: 502 });
      }
    }
    // action="revert-inprogress" → KEMBALIKAN status 'finished' → asli SIMGOS
    // untuk encounter tanpa Condition terkirim (tak bisa dikirim finished).
    // Memperbaiki data salah-tanda. UPDATE-only, tak menyentuh send.
    if (action === "revert-inprogress") {
      try {
        const updated = await revertEncounterInProgress({ limit, from, to });
        return NextResponse.json({
          updated,
          pilot: limit != null,
          scoped: from != null || to != null,
          done: true,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Gagal mengembalikan status";
        return NextResponse.json({ error: msg }, { status: 502 });
      }
    }
    // action="diagnosis" → LENGKAPI encounter.diagnosis (staging) dari Condition
    // terkirim untuk encounter yg diagnosis-nya NULL (Rule 10457). UPDATE-only,
    // tak menyentuh send → tak mengklobber status. Scope penuh atau by from/to.
    if (action === "diagnosis") {
      try {
        const updated = await reconcileEncounterDiagnosis({ limit, from, to });
        return NextResponse.json({
          updated,
          pilot: limit != null,
          scoped: from != null || to != null,
          done: true,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Gagal melengkapi diagnosis";
        return NextResponse.json({ error: msg }, { status: 502 });
      }
    }
    // Tanpa from/to → batch penuh; dengan → HANYA encounter dalam rentang tanggal
    // (di-scope via refId YYMMDD, memproses sedikit-sedikit).
    try {
      const updated = await reconcileEncounterFinished({ limit, from, to });
      return NextResponse.json({
        updated,
        pilot: limit != null,
        scoped: from != null || to != null,
        done: true,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal reconcile Encounter";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  if (module !== "observation") {
    return NextResponse.json(
      { error: "Reconcile hanya untuk modul Observation/Specimen" },
      { status: 400 },
    );
  }

  // cursor & batchSize dari body (opsional) atau query string.
  let cursor = 0;
  let batchSize = DEFAULT_BATCH;
  let action: string | undefined;
  let trigLimit: number | undefined;
  let from: string | undefined;
  let to: string | undefined;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  try {
    const body = (await request.json()) as {
      cursor?: unknown;
      batchSize?: unknown;
      action?: unknown;
      limit?: unknown;
      from?: unknown;
      to?: unknown;
    };
    if (body && typeof body === "object") {
      if (typeof body.action === "string") action = body.action;
      const tl = Number(body.limit);
      if (Number.isFinite(tl) && tl > 0) trigLimit = Math.floor(tl);
      const c = Number(body.cursor);
      if (Number.isFinite(c) && c >= 0) cursor = Math.floor(c);
      const b = Number(body.batchSize);
      if (Number.isFinite(b) && b > 0) batchSize = Math.floor(b);
      if (typeof body.from === "string" && DATE_RE.test(body.from)) from = body.from;
      if (typeof body.to === "string" && DATE_RE.test(body.to)) to = body.to;
    }
  } catch {
    // tanpa body → pakai default (mulai dari awal).
  }

  // Observation TTV: action="ttv-issued" → WRITE-BACK `issued` aktual (MAX jam
  // periksa, jam input) dari medicalrecord.tanda_vital ke staging untuk TTV
  // (jenis 1-5) yang masih kosong. Per BATCH (`limit`, wajib) — client mengulang
  // sampai `updated < limit`. ≤50 = pilot (baris terbaru). from/to → rentang.
  if (action === "ttv-issued") {
    if (!trigLimit) {
      return NextResponse.json({ error: "limit wajib diisi" }, { status: 400 });
    }
    try {
      const updated = await reconcileTtvIssued({ limit: trigLimit, from, to });
      return NextResponse.json({
        updated,
        limit: Math.min(trigLimit, 5000),
        scoped: from != null || to != null,
        done: updated < Math.min(trigLimit, 5000),
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal menyesuaikan issued TTV";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  // Observation: action="trigger" → PEMICU HILIR: flip `send=0` pada Observation
  // lab/rad (jenis 6/7) terkirim yang nyangkut send=1 → trigger SIMGOS membangun
  // DiagnosticReport yang hilang (`limit` = UJI N baris terbaru).
  if (action === "trigger") {
    try {
      const updated = await reconcileObservationSendFlags(trigLimit);
      return NextResponse.json({ updated, pilot: trigLimit != null, done: true });
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "Gagal reconcile Observation";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
  }

  // default → rakit ulang LOINC (batch by cursor refId).
  try {
    const res = await reconcileLabObservationsBatch(cursor, batchSize);
    return NextResponse.json(res);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Gagal reconcile SIMGOS";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
