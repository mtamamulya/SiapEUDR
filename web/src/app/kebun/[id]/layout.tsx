import type { ReactNode } from "react";

// Ekspor statis memerlukan daftar kebun sintetis P001 sampai P100.
export function generateStaticParams() {
  return Array.from({ length: 100 }, (_, i) => ({ id: "P" + String(i + 1).padStart(3, "0") }));
}

export default function PlotLayout({ children }: { children: ReactNode }) {
  return children;
}
