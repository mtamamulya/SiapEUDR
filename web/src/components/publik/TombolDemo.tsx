"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LoaderCircle } from "@/components/ikon";
import { bukaDemo } from "@/lib/api/akun";
import { ONLINE_LAB } from "@/lib/api/http-client";
import { ApiError } from "@/lib/types";

/** Masuk ke demo dengan sekali klik. Di mode lokal tidak ada sesi yang perlu dibuka. */
export function TombolDemo({ children, className, tujuan = "/ringkasan" }: { children: ReactNode; className: string; tujuan?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <span className="p-tombol">
      <button type="button" className={className} disabled={busy} onClick={async () => {
        setBusy(true);
        setError("");
        try {
          if (ONLINE_LAB) await bukaDemo();
          router.push(tujuan, { transitionTypes: ["maju"] });
        } catch (e) {
          setError(e instanceof ApiError ? e.message : "Demo belum terbuka. Coba lagi.");
          setBusy(false);
        }
      }}>
        {busy ? "Membuka…" : children} {busy ? <LoaderCircle className="a-spin" /> : <ArrowRight />}
      </button>
      {error && <small role="alert">{error}</small>}
    </span>
  );
}
