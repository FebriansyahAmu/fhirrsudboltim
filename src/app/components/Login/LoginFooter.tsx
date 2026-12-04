// Di lg+ informasi ini sudah ada di panel merek, jadi hanya tampil di mobile.
export default function LoginFooter() {
  return (
    <p className="mt-10 text-center text-xs text-muted-foreground lg:hidden">
      © 2026 RSUD Bolaang Mongondow Timur · Integrasi Satu Sehat FHIR R4
    </p>
  );
}
