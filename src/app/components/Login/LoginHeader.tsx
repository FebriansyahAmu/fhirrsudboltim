import Image from "next/image";

export default function LoginHeader() {
  return (
    <div className="mb-8">
      {/* Lockup logo hanya di bawah lg (panel merek tersembunyi). */}
      <div className="mb-10 flex items-center gap-3 lg:hidden">
        <span className="flex size-10 items-center justify-center rounded-xl bg-card ring-1 ring-border">
          <Image src="/ehis-logo.svg" alt="" width={24} height={24} />
        </span>
        <span className="grid leading-tight">
          <span className="text-sm font-semibold">
            Satu Sehat <span className="text-primary">BOLTIM</span>
          </span>
          <span className="text-xs text-muted-foreground">
            RSUD Bolaang Mongondow Timur
          </span>
        </span>
      </div>

      <h1 className="text-2xl/8 font-semibold tracking-tight">Masuk ke sistem</h1>
      <p className="mt-1.5 text-sm text-pretty text-muted-foreground">
        Gunakan akun operator untuk mengakses dashboard integrasi.
      </p>
    </div>
  );
}
