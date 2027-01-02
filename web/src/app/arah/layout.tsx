import type { ReactNode } from "react";
// Purwarupa arah dashboard. Hanya untuk dipilih, tidak dipakai halaman lain.
export const metadata = { title: "Arah dashboard · SiapEUDR", robots: { index: false } };
export default function ArahLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
