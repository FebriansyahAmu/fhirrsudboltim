// app/api/ihs/[module]/[key]/route.ts
// GET payload FHIR (draft) yang dirakit dari satu baris staging SIMGOS.
// 🔒 Read-only (SELECT). Terautentikasi + rate-limited. Untuk preview/autofill.

import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/app/lib/session";
import { checkRateLimit, RATE_LIMITS, SYNC_LIMIT_PREFIX } from "@/app/lib/rate-limit";
import { getModuleSpec } from "@/app/lib/ihs/registry";
import { getModulePayload } from "@/app/lib/ihs/module-sync";
import { getPatientCreatePayload, isPatientSent } from "@/app/lib/ihs/patient.source";
import { getRejectedVillageCodes, stripRejectedVillage } from "@/app/lib/ihs/patient-village";
import { resolveEncounterParticipant } from "@/app/lib/ihs/encounter-participant";
import { resolveEncounterDiagnosis } from "@/app/lib/ihs/encounter-diagnosis";
import { resolveTtvActual, isTtvJenis } from "@/app/lib/ihs/ttv-actual";
import {
  resolveEncounterSubject,
  resolvePatientRefByNopen,
} from "@/app/lib/ihs/encounter-subject";
import { resolveEncounterRefByNopen } from "@/app/lib/ihs/encounter-ref";
import { resolveLabRebuildByRefId } from "@/app/lib/ihs/lab-loinc";
import {
  destaleCompositionSection,
  pruneCompositionSectionArray,
  type EmptyMode,
} from "@/app/lib/ihs/composition-section";
import { subjectRefOf } from "@/app/lib/ihs/registry";
import { isLocationModule, normalizeLocationPayload } from "@/app/lib/ihs/location-payload";
import { enrichOrganizationPayload } from "@/app/lib/ihs/organization-payload";
import type { DependsRef } from "@/app/lib/ihs/registry";
import {
  enrichDiagnosticReportPerformer,
  enrichLabObservationPerformer,
  enrichLabPerformer,
} from "@/app/lib/ihs/servicerequest-performer";

/** Referensi (string) pada payload utk sebuah dependensi; null bila kosong. */
function readRef(payload: Record<string, unknown>, dep: DependsRef): string | null {
  const val = payload[dep.refCol];
  if (!val || typeof val !== "object") return null;
  const isArr = dep.refPath.startsWith("$[");
  const obj = isArr ? (Array.isArray(val) ? val[0] : null) : val;
  if (!obj || typeof obj !== "object") return null;
  const ref = (obj as Record<string, unknown>).reference;
  return typeof ref === "string" && ref.trim() ? ref : null;
}

/** Set referensi Encounter pada payload sesuai bentuk path (objek / array). */
function writeRef(payload: Record<string, unknown>, dep: DependsRef, ref: string): void {
  payload[dep.refCol] = dep.refPath.startsWith("$[")
    ? [{ reference: ref }]
    : { reference: ref };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ module: string; key: string }> },
) {
  const limited = checkRateLimit(request, RATE_LIMITS.sync, SYNC_LIMIT_PREFIX.payload);
  if (limited) return limited;

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  }

  const { module, key } = await params;
  const spec = getModuleSpec(module);
  if (!spec) {
    return NextResponse.json(
      { error: `Modul IHS '${module}' belum terdaftar` },
      { status: 404 },
    );
  }

  // Batasi bentuk key (alfanumerik/underscore/dash) — cegah nilai aneh.
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(key)) {
    return NextResponse.json({ error: "Key tidak valid" }, { status: 400 });
  }

  // source=master → rakit payload dari tabel SUMBER (alur POST manual),
  // bukan dari staging yang bisa kosong utk baris belum-terkirim.
  const source = request.nextUrl.searchParams.get("source");

  // Patient: sakelar "Lewati kode desa ditolak" (Rule 10621) — read-side.
  const skipVillage =
    spec.module === "patient" && request.nextUrl.searchParams.get("skipVillage") === "1";

  try {
    // Patient BELUM terkirim: kolom JSON staging selalu kosong (SIMGOS hanya
    // mencari by NIK) → rakit dari master, sama untuk Payload, Kirim antrian,
    // dan Auto kirim. `source=staging` memaksa staging; `source=master` memaksa
    // master. Baris terkirim tetap dari staging (dasar PUT).
    if (spec.module === "patient" && spec.createFromMaster && source !== "staging") {
      const sent = source === "master" ? false : await isPatientSent(key);
      if (sent === false) {
        const result = await getPatientCreatePayload(key);
        if (!result) {
          return NextResponse.json(
            { error: "Data pasien tidak ditemukan di master" },
            { status: 404 },
          );
        }
        const enriched = ["master"];
        if (skipVillage) {
          const removed = stripRejectedVillage(result.payload, await getRejectedVillageCodes());
          if (removed.length) enriched.push("address.village");
        }
        return NextResponse.json({ ...result, enriched });
      }
    }
    if (source === "master") {
      return NextResponse.json(
        { error: `Modul '${module}' tidak mendukung rakit dari sumber` },
        { status: 400 },
      );
    }

    const result = await getModulePayload(spec, key);
    if (!result) {
      return NextResponse.json({ error: "Data tidak ditemukan" }, { status: 404 });
    }

    // Encounter: lengkapi subject (Pasien) & participant (DPJP) otomatis bila
    // kosong — Satu Sehat mewajibkan keduanya. Resolusi via JOIN ke SIMGOS
    // (read-only). Hanya mengisi bila belum ada; tidak menimpa.
    const enriched: string[] = [];
    if (spec.module === "encounter") {
      const payload = result.payload as Record<string, unknown>;

      // subject: kolom encounter.subject SIMGOS bisa BASI (null) bila Patient
      // di-POST setelah Encounter dibuat. Resolusi live via NORM → patient.id.
      const subj = payload.subject;
      const subjRef =
        subj && typeof subj === "object" && !Array.isArray(subj)
          ? (subj as Record<string, unknown>).reference
          : undefined;
      if (typeof subjRef !== "string" || !subjRef.trim()) {
        const subject = await resolveEncounterSubject(key);
        if (subject) {
          payload.subject = subject;
          enriched.push("subject");
        }
      }

      // participant (DPJP) — profil Kemkes mewajibkannya (RuleNumber 10336).
      const part = payload.participant;
      const hasPart = Array.isArray(part) && part.length > 0;
      if (!hasPart) {
        const participant = await resolveEncounterParticipant(key);
        if (participant) {
          payload.participant = participant;
          enriched.push("participant");
        }
      }

      // diagnosis: Satu Sehat Rule 10457 mewajibkan Encounter (selesai) punya
      // `diagnosis`. Kolom staging kerap NULL karena hanya dibangun trigger saat
      // encounter.send 0→1 (yg tak pernah dipicu app). Bila kosong & ada Condition
      // TERKIRIM untuk NOPEN ini, bangun read-side dari Condition (SELECT identik
      // trigger) → PUT/POST lolos. key Encounter = refId = NOPEN. Tak menimpa bila
      // sudah ada. Untuk konsistensi permanen di staging, jalankan writeback
      // "Lengkapi Diagnosis" (simgosReconcileEncounterDiagnosis).
      const diag = payload.diagnosis;
      const hasDiag = Array.isArray(diag) && diag.length > 0;
      if (!hasDiag) {
        const diagnosis = await resolveEncounterDiagnosis(key);
        if (diagnosis) {
          payload.diagnosis = diagnosis;
          enriched.push("diagnosis");
        }
      }

      // TURUNKAN status → 'in-progress' bila 'finished' TAPI diagnosis tetap tak
      // bisa dilampirkan (Condition belum terkirim). Ini memperbaiki bug urutan
      // lifecycle: reconcile menandai `finished` di staging tanpa cek Condition,
      // padahal Satu Sehat menuntut `diagnosis` untuk finished (Rule 10457) — dan
      // Condition BARU bisa dikirim SETELAH Encounter ada (Condition mereferensi
      // Encounter/id). Chicken-and-egg. Jalur yang benar: POST 'in-progress' dulu
      // (tanpa diagnosis) → kirim Condition → PUT 'finished'+diagnosis (re-PUT).
      // Bentuk in-progress yang terbukti diterima Satu Sehat: period TANPA end &
      // entri statusHistory terakhir TERBUKA (Rule 10122 hanya menuntut end utk
      // transisi yang sudah selesai). Karena itu period.end dibuang di sini, dan
      // blok penutup statusHistory di bawah otomatis dilewati (gerbang 'finished').
      const diagReady =
        Array.isArray(payload.diagnosis) && payload.diagnosis.length > 0;
      if (payload.status === "finished" && !diagReady) {
        payload.status = "in-progress";
        enriched.push("status→in-progress");
      }

      // in-progress ⟹ TANPA period.end. Bentuk in-progress yang terbukti
      // diterima Satu Sehat adalah period `{start}` saja (encounter dianggap
      // masih berjalan). Berlaku untuk yang baru diturunkan DI ATAS maupun yang
      // status staging-nya memang sudah in-progress tapi period.end-nya basi
      // (mis. baris yang di-revert `simgosRevertEncounterInProgress`, yg period-
      // nya tetap punya end). No-op bila memang sudah tanpa end.
      if (
        payload.status === "in-progress" &&
        payload.period &&
        typeof payload.period === "object"
      ) {
        delete (payload.period as Record<string, unknown>).end;
      }

      // statusHistory: Satu Sehat Rule 10122 mewajibkan SETIAP entri punya period
      // start DAN end. SIMGOS menyimpan status berjalan (mis. in-progress) dengan
      // period TERBUKA (tanpa end). Setelah status dinaikkan ke 'finished', period
      // terbuka itu HARUS ditutup = saat kunjungan berakhir (period.end / KELUAR),
      // kalau tidak PUT/POST ditolak. Rantai kronologis: end tiap entri = start
      // entri berikutnya; entri terakhir = period.end Encounter. start yang kosong
      // = end entri sebelumnya (entri pertama = period.start). Read-side, non-
      // destruktif — HANYA mengisi yang kosong, tak pernah menimpa. Hanya untuk
      // status 'finished' (encounter berjalan sah punya period terakhir terbuka).
      if (payload.status === "finished" && Array.isArray(payload.statusHistory)) {
        const hist = payload.statusHistory as Array<Record<string, unknown>>;
        const encPeriod =
          payload.period && typeof payload.period === "object"
            ? (payload.period as Record<string, unknown>)
            : null;
        const asStr = (v: unknown): string | null =>
          typeof v === "string" && v.trim() !== "" ? v : null;
        const encStart = asStr(encPeriod?.start);
        const encEnd = asStr(encPeriod?.end);
        let touched = false;
        for (let i = 0; i < hist.length; i++) {
          const entry = hist[i];
          if (!entry || typeof entry !== "object") continue;
          let period =
            entry.period && typeof entry.period === "object"
              ? (entry.period as Record<string, unknown>)
              : null;
          if (!period) {
            period = {};
            entry.period = period;
          }
          // start kosong → end entri sebelumnya (yg mungkin baru terisi di iterasi
          // ini), atau start Encounter untuk entri pertama.
          if (!asStr(period.start)) {
            const prev = i > 0 ? hist[i - 1] : null;
            const prevPeriod =
              prev && typeof prev === "object" && typeof prev.period === "object"
                ? (prev.period as Record<string, unknown>)
                : null;
            const fill = asStr(prevPeriod?.end) ?? encStart;
            if (fill) {
              period.start = fill;
              touched = true;
            }
          }
          // end kosong → start entri berikutnya, atau end Encounter untuk entri
          // terakhir (kasus utama: in-progress terbuka → ditutup di KELUAR).
          if (!asStr(period.end)) {
            const next = i < hist.length - 1 ? hist[i + 1] : null;
            const nextPeriod =
              next && typeof next === "object" && typeof next.period === "object"
                ? (next.period as Record<string, unknown>)
                : null;
            const fill = asStr(nextPeriod?.start) ?? encEnd;
            if (fill) {
              period.end = fill;
              touched = true;
            }
          }
        }
        if (touched) enriched.push("statusHistory");
      }
    }

    // Data klinis dependen-Encounter dgn referensi Encounter YATIM: resolusi
    // Encounter MILIK nopen-nya (mis. Encounter ranap yg sudah dibuat & dikirim)
    // dan isikan agar bisa dikirim. Tidak menimpa yg sudah ada.
    const encDeps = (
      Array.isArray(spec.dependsOn)
        ? spec.dependsOn
        : spec.dependsOn
          ? [spec.dependsOn]
          : []
    ).filter((d) => d.label === "Encounter");
    if (encDeps.length > 0 && result.nopen) {
      const payload = result.payload as Record<string, unknown>;
      for (const dep of encDeps) {
        if (readRef(payload, dep)) continue; // sudah ada, jangan timpa
        const encRef = await resolveEncounterRefByNopen(result.nopen);
        if (encRef) {
          writeRef(payload, dep, encRef);
          if (!enriched.includes("encounter")) enriched.push("encounter");
        }
      }
    }

    // Subject (Pasien) untuk resource klinis: kolom `subject`/`patient` bisa
    // BASI (null) bila Patient di-POST setelah baris klinis dibuat (trigger
    // memateralisasi subject hanya saat itu). Tanpa ini Satu Sehat menolak
    // ("Reference is mandatory : <Resource>.subject"). Resolusi live via
    // nopen → Patient/<id> (+display). Tidak menimpa; hanya bila kosong &
    // pasien sudah punya IHS id (kalau belum, biarkan → baris tetap menunggu).
    const subjRefSpec = subjectRefOf(spec);
    if (spec.module !== "encounter" && subjRefSpec && result.nopen) {
      const payload = result.payload as Record<string, unknown>;
      if (!readRef(payload, subjRefSpec)) {
        const subject = await resolvePatientRefByNopen(result.nopen);
        if (subject) {
          // Tulis objek subject PENUH ({reference, display}) — bukan hanya ref.
          payload[subjRefSpec.refCol] = subjRefSpec.refPath.startsWith("$[")
            ? [subject]
            : subject;
          if (!enriched.includes(subjRefSpec.refCol)) {
            enriched.push(subjRefSpec.refCol);
          }
        }
      }
    }

    // ServiceRequest LAB: performer WAJIB (RuleNumber 10377). Sebagian order lab
    // belum punya petugas (`petugas_tindakan_medis` kosong) → performer null →
    // ditolak. Bila operator mengaktifkan (?performerDefault=1), sisipkan performer
    // ke PAYLOAD — HANYA data tahun 2026+ (2025 ke bawah dilewati). performer[0] =
    // dr. Sp.PK (lead statis); performer[1] = analis DINAMIS yang benar-benar
    // mengerjakan tindakan ini (join langsung tindakan_medis.ID=refId → pengguna →
    // pegawai/practitioner), fallback ke analis default bila tak teresolusi. Read-
    // side saja: kolom DB tak bisa ditulis balik (trigger service_request_before_
    // update selalu menghitung ulang performer dari petugas).
    if (
      spec.module === "servicerequest-lab" &&
      request.nextUrl.searchParams.get("performerDefault") === "1"
    ) {
      const payload = result.payload as Record<string, unknown>;
      if (await enrichLabPerformer(payload, result.nopen, key)) {
        enriched.push("performer");
      }
    }

    // DiagnosticReport LAB: performer WAJIB (RuleNumber 10384). Kunjungan lab
    // tanpa catatan hasil lab → tak ada dokter → performer NULL → ditolak. Dengan
    // centang performer default (?performerDefault=1), sisipkan [Organization RS,
    // dr. Sp.PK] — susunan laporan terkirim. Read-side, 2026+ saja.
    if (
      spec.module === "diagnostic-report" &&
      request.nextUrl.searchParams.get("performerDefault") === "1" &&
      (await enrichDiagnosticReportPerformer(result.payload as Record<string, unknown>, result.nopen))
    ) {
      enriched.push("performer");
    }

    // Location (ruangan · kamar · tempat tidur): kolom staging belum sepenuhnya
    // FHIR. `status` tersimpan tinyint (artinya beda per tabel) → KODE FHIR,
    // `mode` kosong → "instance", tempat tidur → operationalStatus dari hunian.
    // Lihat lib/ihs/location-payload.ts. id di-write-back id-only by refId
    // (handleClinicalPostResult).
    if (isLocationModule(spec.module)) {
      enriched.push(...normalizeLocationPayload(spec.module, result.payload as Record<string, unknown>));
    }

    // Organization: `active` staging bisa basi (disalin trigger hanya saat baris
    // di-update) → ambil live dari master.ruangan; `identifier` kosong → kode
    // unit. SELECT saja. Lihat lib/ihs/organization-payload.ts.
    if (spec.module === "organization") {
      enriched.push(...(await enrichOrganizationPayload(key, result.payload as Record<string, unknown>)));
    }

    // Observation LAB (jenis=6): tabel SIMGOS `parameter_hasil_to_loinc` rusak
    // (semua → placeholder 11477-7; sebagian tak termapping → code null → gagal
    // 10010). RAKIT ULANG dari peta kita (lab_loinc_map) untuk parameter yang
    // AKTIF & bernilai valid: override `code`, susun ulang `value` dari HASIL,
    // dan tambah `interpretation`. Forward-only — baris yang sudah terkirim tak
    // dikirim ulang; parameter yang belum di-katalog dibiarkan apa adanya.
    if (spec.module === "observation") {
      const [refId, jenis] = key.split("_");
      if (jenis === "6") {
        const payload = result.payload as Record<string, unknown>;
        const rb = await resolveLabRebuildByRefId(refId);
        if (rb) {
          payload.code = rb.code;
          delete payload.valueQuantity;
          delete payload.valueString;
          if (rb.valueQuantity) payload.valueQuantity = rb.valueQuantity;
          if (rb.valueString != null) payload.valueString = rb.valueString;
          if (rb.interpretation) payload.interpretation = rb.interpretation;
          else delete payload.interpretation;
          enriched.push("code");
        }
        // performer WAJIB (RuleNumber 10383). Order lab tanpa petugas → performer
        // NULL (sumbernya sama dengan ServiceRequest). Dengan centang performer
        // default, sisipkan susunan yang sama dengan ServiceRequest-nya:
        // Organization + dr. Sp.PK + analis dinamis. Read-side, 2026+ saja.
        if (
          request.nextUrl.searchParams.get("performerDefault") === "1" &&
          (await enrichLabObservationPerformer(payload, result.nopen, refId))
        ) {
          enriched.push("performer");
        }
      }
    }

    // Observation TTV (tabel `observation`, jenis 1-5 = nadi/napas/sistolik/
    // diastolik/suhu) — data AKTUAL dari sumbernya `medicalrecord.tanda_vital`
    // (lihat lib/ihs/ttv-actual.ts):
    //   • issued   → MAX(jam periksa, jam input) bila staging masih kosong.
    //   • encounter → Encounter milik kunjungan tempat TTV DIUKUR (EMER/IMP/AMB),
    //     bukan Encounter IGD asal hasil "lipatan" getEncounter(). Bila Encounter
    //     milik sendiri belum terkirim, referensi yang salah DIBUANG (jangan kirim
    //     TTV ranap ke Encounter IGD) → tandai "menunggu" agar dikirim setelah
    //     Encounter-nya ada.
    if (spec.module === "observation") {
      const [refId, jenisStr] = key.split("_");
      if (isTtvJenis(Number(jenisStr))) {
        const payload = result.payload as Record<string, unknown>;
        const ttv = await resolveTtvActual(refId);
        if (ttv) {
          if ((payload.issued == null || payload.issued === "") && ttv.issued) {
            payload.issued = ttv.issued;
            enriched.push("issued");
          }
          const cur = payload.encounter;
          const curRef =
            cur && typeof cur === "object" && !Array.isArray(cur)
              ? (cur as Record<string, unknown>).reference
              : undefined;
          if (ttv.encounter) {
            if (curRef !== ttv.encounter.reference) {
              payload.encounter = ttv.encounter;
              enriched.push("encounter");
            }
          } else if (ttv.ownNopen && typeof curRef === "string" && curRef) {
            // Encounter kunjungan sendiri belum terkirim → ref yang ada pasti
            // milik pendaftaran lain (lipatan) → jangan dikirim ke sana.
            delete payload.encounter;
            enriched.push("encounter:menunggu");
          }
        }
      }
    }

    // Observation (SEMUA jenis): Satu Sehat kini mewajibkan `issued` (Rule 10296
    // "Element not found: Observation.issued") — sebelumnya tidak, makanya
    // Observation lama tanpa `issued` dulu diterima. Kolom staging `issued` ada
    // di semua tabel keluarga observation, tapi ETL SIMGOS HANYA mengisinya untuk
    // LAB (jenis=6, = effectiveDateTime); TTV (jenis 1-5) & observasi lain selalu
    // NULL → dibuang perakit → ditolak. TTV sudah diisi nilai AKTUAL di blok atas;
    // ini CADANGAN untuk observasi lain (& TTV yg sumbernya tak ketemu): isi dari
    // `effectiveDateTime` — meniru konvensi ETL lab SIMGOS. Hanya bila belum ada &
    // effectiveDateTime berformat instant FHIR (detik + zona waktu); tak menimpa.
    if (spec.resourceType === "Observation") {
      const payload = result.payload as Record<string, unknown>;
      const eff = payload.effectiveDateTime;
      const INSTANT_RE =
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
      if (
        (payload.issued == null || payload.issued === "") &&
        typeof eff === "string" &&
        INSTANT_RE.test(eff)
      ) {
        payload.issued = eff;
        enriched.push("issued");
      }
    }

    // Medication: SIMGOS kerap gagal menghitung `ingredient[].strength.
    // denominator` → tersimpan {code:null, value:0, system:null} (setelah
    // sanitasi generik jadi {value:0} tanpa system). TIGA aturan menolaknya:
    //  (a) Rule 10028 "Invalid coding system" bila system null/kosong;
    //  (b) FHIR Ratio rat-1 "(numerator.empty() xor denominator.exists()) and
    //      (numerator.exists() or extension.exists())" — numerator & denominator
    //      WAJIB sama-sama ada → denominator tak boleh dibuang; dan
    //  (c) Rule 10028 juga menolak code UCUM tak sah (mis. "1" → "Code not found").
    // Perbaikan: bila denominator rusak (hilang / tanpa system valid / value<=0),
    // CERMIN unit numerator — salin `code` & `system` numerator (yang PASTI sah,
    // karena numerator sendiri lolos validasi) ke denominator; nilai denominator
    // dipertahankan bila >0, selain itu ikut nilai numerator (rasio 1). Ini persis
    // konvensi baris yang SUDAH diterima Satu Sehat (mis. "25 mg / 25 mg").
    // Numerator UCUM yang valid tidak disentuh.
    if (spec.module === "medication") {
      const payload = result.payload as Record<string, unknown>;
      const ings = payload.ingredient;
      if (Array.isArray(ings)) {
        for (const ing of ings) {
          if (!ing || typeof ing !== "object") continue;
          const strength = (ing as Record<string, unknown>).strength;
          if (!strength || typeof strength !== "object") continue;
          const st = strength as Record<string, unknown>;
          // Numerator harus punya code+system UCUM valid; kalau tidak, tak ada
          // acuan yang bisa dicermin → biarkan apa adanya (tak muncul di data).
          const num = st.numerator;
          if (!num || typeof num !== "object") continue;
          const numObj = num as Record<string, unknown>;
          const numCode = numObj.code;
          const numSys = numObj.system;
          const numVal = numObj.value;
          const numValidCode = typeof numCode === "string" && numCode.trim() !== "";
          const numValidSys = typeof numSys === "string" && numSys.trim() !== "";
          if (!numValidCode || !numValidSys) continue;

          const den = st.denominator;
          const denObj =
            den && typeof den === "object" ? (den as Record<string, unknown>) : null;
          const sys = denObj?.system;
          const code = denObj?.code;
          const val = denObj?.value;
          const validSys = typeof sys === "string" && sys.trim() !== "";
          const validCode = typeof code === "string" && code.trim() !== "";
          const validVal = typeof val === "number" && val > 0;
          if (!denObj || !validSys || !validCode || !validVal) {
            st.denominator = {
              value: validVal ? (val as number) : typeof numVal === "number" ? numVal : 1,
              code: numCode,
              system: numSys,
            };
            if (!enriched.includes("ingredient")) enriched.push("ingredient");
          }
        }
      }
    }

    // Composition (Resume Medis): `section` tersimpan bisa BASI — di-materialize
    // sekali oleh prosedur SIMGOS saat resource rujukan belum punya id, lalu
    // beku. Rakit ulang read-only dari id TERKINI + buang entry null/section
    // kosong (lihat composition-section.ts) agar lolos FHIR cmp-1. Non-destruktif:
    //   • ?rebuild=0 → lewati (kembalikan section ASLI apa adanya, untuk revert).
    //   • ?empty=drop → section yang tetap kosong DIBUANG (default: fill/placeholder).
    // Respons menyertakan `destale.original` agar UI bisa revert tanpa fetch ulang.
    let destale: {
      original: unknown;
      changes: string[];
      recovered: string[];
      emptied: string[];
      nullRefsRemoved: number;
    } | null = null;
    if (spec.resourceType === "Composition") {
      const doRebuild = request.nextUrl.searchParams.get("rebuild") !== "0";
      // Default "fill": section yang tetap kosong diisi placeholder agar
      // struktur resume utuh. `?empty=drop` untuk hanya mengirim section berisi.
      const mode: EmptyMode =
        request.nextUrl.searchParams.get("empty") === "drop" ? "drop" : "fill";
      if (doRebuild) {
        const payload = result.payload as Record<string, unknown>;
        const originalSection = payload.section;
        // Rawat Inap punya prosedur rakit-ulang (by nopen). Rawat Jalan / fallback:
        // prune-only pada section yang sudah ada.
        if (spec.module === "composition-resume" && result.nopen) {
          const ds = await destaleCompositionSection(
            result.nopen,
            originalSection,
            mode,
          );
          if (ds) {
            payload.section = ds.section;
            if (!enriched.includes("section")) enriched.push("section");
            destale = {
              original: originalSection ?? null,
              changes: ds.changes,
              recovered: ds.recovered,
              emptied: ds.emptied,
              nullRefsRemoved: ds.nullRefsRemoved,
            };
          }
        } else {
          const pr = pruneCompositionSectionArray(originalSection, mode);
          if (pr) {
            payload.section = pr.section;
            if (!enriched.includes("section")) enriched.push("section");
            destale = {
              original: originalSection ?? null,
              changes: pr.nullRefsRemoved
                ? [`Referensi null dibuang: ${pr.nullRefsRemoved}`]
                : ["Section dibersihkan"],
              recovered: [],
              emptied: [],
              nullRefsRemoved: pr.nullRefsRemoved,
            };
          }
        }
      }
    }

    if (skipVillage) {
      const removed = stripRejectedVillage(
        result.payload as Record<string, unknown>,
        await getRejectedVillageCodes(),
      );
      if (removed.length) enriched.push("address.village");
    }

    const body: Record<string, unknown> = { ...result };
    if (enriched.length) body.enriched = enriched;
    if (destale) body.destale = destale;
    return NextResponse.json(body);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Gagal membaca data SIMGOS";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
