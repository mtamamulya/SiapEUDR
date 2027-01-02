import type { Metadata } from "next";
import { Suspense } from "react";
import { Masuk } from "@/components/publik/Masuk";

export const metadata: Metadata = { title: "Masuk · SiapEUDR" };

export default function MasukPage() {
  return <Suspense fallback={null}><Masuk /></Suspense>;
}
