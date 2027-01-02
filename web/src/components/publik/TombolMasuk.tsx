"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CircleUserRound } from "@/components/ikon";
import { getMe } from "@/lib/api";
import { ONLINE_LAB } from "@/lib/api/http-client";

/** Orang yang sesinya masih aktif langsung ditawari dashboard. */
export function TombolMasuk() {
  const [aktif, setAktif] = useState(false);
  useEffect(() => {
    let live = true;
    if (ONLINE_LAB) getMe().then(() => { if (live) setAktif(true); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return aktif || !ONLINE_LAB
    ? <Link className="g-btn p-masuk-tombol" href="/ringkasan" transitionTypes={["maju"]}>Buka dashboard <ArrowRight /></Link>
    : <Link className="g-btn p-masuk-tombol" href="/masuk" transitionTypes={["maju"]}><CircleUserRound /> Masuk</Link>;
}
