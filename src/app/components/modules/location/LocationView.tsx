"use client";

import { BedDoubleIcon, BedSingleIcon, DoorOpenIcon, MapPinIcon } from "lucide-react";
import { ResourceModuleView, type MethodInfo } from "@/app/components/modules/ResourceModuleView";
import type { SyncKind } from "@/app/components/sync/SyncKindPanel";
import type { SatuSehatEnv } from "@/app/lib/satusehat-env";
import type { HttpMethod } from "@/app/lib/types/api";
import LocationForm from "./LocationForm";
import { LOCATION_BED_EXTENSION, LOCATION_KAMAR_EXTENSION, LOCATION_ROOM_EXTENSION } from "./location-sync";

const METHODS: HttpMethod[] = ["POST", "GET", "PUT", "PATCH"];

const METHOD_INFO: Partial<Record<HttpMethod, MethodInfo>> = {
  POST: {
    title: "Daftarkan lokasi",
    desc: "Pilih jenjang (ruangan, kamar, tempat tidur), isi nama, status, induk, dan organisasi pengelola — atau muat dari panel SIMGOS.",
  },
  GET: {
    title: "Cari lokasi",
    desc: "Ambil satu lokasi berdasarkan ID, atau cari dengan identifier, nama, organisasi pengelola, atau lokasi induk.",
  },
  PUT: {
    title: "Perbarui penuh",
    desc: "Timpa seluruh isi lokasi yang sudah ada (butuh ID). Dari panel SIMGOS: Payload → Gunakan untuk PUT.",
  },
  PATCH: {
    title: "Perbarui sebagian",
    desc: "Ubah bagian tertentu dengan JSON Patch, mis. hunian tempat tidur (operationalStatus) atau status lokasi (butuh ID).",
  },
};

// Tiga tabel SIMGOS berantai: ruangan → kamar → tempat tidur.
const KINDS: readonly SyncKind[] = [
  {
    module: "location",
    label: "Ruangan",
    short: "Ruangan",
    icon: DoorOpenIcon,
    description:
      "Instalasi, poli, dan ruang dari master ruangan SIMGOS (kunci kode ruangan). Baris dibuat SIMGOS setelah Organization ruangannya terkirim; ruangan nonaktif tidak perlu dikirim.",
    extension: LOCATION_ROOM_EXTENSION,
  },
  {
    module: "location-room",
    label: "Kamar",
    short: "Kamar",
    icon: BedDoubleIcon,
    description:
      "Kamar rawat inap (master ruang kamar). Butuh ruangan induk terkirim (partOf) dan kelas layanan — kelas kosong ditandai chip Kosong. Setelah kamar terkirim, SIMGOS menandai tempat tidurnya siap kirim.",
    extension: LOCATION_KAMAR_EXTENSION,
  },
  {
    module: "location-bed",
    label: "Tempat tidur",
    short: "Bed",
    icon: BedSingleIcon,
    description:
      "Tempat tidur per kamar. Butuh kamar induk terkirim; hunian SIMGOS (kosong / reservasi / terisi) dikirim sebagai operationalStatus. Tempat tidur nonaktif dilewati antrean.",
    extension: LOCATION_BED_EXTENSION,
  },
];

export function LocationView({ env }: { env: SatuSehatEnv }) {
  return (
    <ResourceModuleView
      env={env}
      resourceType="Location"
      icon={MapPinIcon}
      description="Ruangan, kamar, dan tempat tidur fasilitas — sinkron dari SIMGOS ke Satu Sehat."
      methods={METHODS}
      methodInfo={METHOD_INFO}
      kinds={KINDS}
      Form={LocationForm}
    />
  );
}
