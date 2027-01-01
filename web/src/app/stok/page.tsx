import { Suspense } from "react";
import StokClient from "@/components/StokClient";

export default function StokPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4" aria-busy="true">
          <div className="h-9 w-56 animate-pulse rounded-xl bg-slate-200/80" />
          <div className="h-12 w-full animate-pulse rounded-2xl bg-white shadow-card" />
          <div className="h-72 w-full animate-pulse rounded-2xl bg-white shadow-card" />
        </div>
      }
    >
      <StokClient />
    </Suspense>
  );
}
