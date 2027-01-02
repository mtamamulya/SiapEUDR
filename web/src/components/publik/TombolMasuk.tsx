"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getMe } from "@/lib/api";
import { ONLINE_LAB } from "@/lib/api/http-client";

/** Masuk dan Daftar selalu terlihat, juga saat sesi demo masih terbuka. Hanya pemilik akun yang melihat Buka dashboard. */
export function TombolMasuk() {
  const [punyaAkun, setPunyaAkun] = useState(false);
  useEffect(() => {
    let live = true;
    if (ONLINE_LAB) getMe().then((user) => { if (live) setPunyaAkun(Boolean(user.account)); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return <div className="p-akun">
    {punyaAkun || !ONLINE_LAB
      ? <Link className="p-tbl p-hijau" href="/ringkasan" transitionTypes={["maju"]}>Buka dashboard</Link>
      : <>
        <Link className="p-tbl" href="/masuk" transitionTypes={["maju"]}>Masuk</Link>
        <Link className="p-tbl p-hijau" href="/masuk?mode=daftar" transitionTypes={["maju"]}>Daftar</Link>
      </>}
  </div>;
}
