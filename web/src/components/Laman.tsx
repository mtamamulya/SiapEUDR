"use client";

import { Suspense, ViewTransition, type ReactNode } from "react";
import { usePathname } from "next/navigation";

function Isi({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <ViewTransition key={path} default="none" update="isi"
      enter={{ maju: "geser-maju", mundur: "geser-mundur", default: "laman" }}
      exit={{ maju: "geser-maju", mundur: "geser-mundur", default: "laman" }}>
      <div className="laman">{children}</div>
    </ViewTransition>
  );
}

/** Satu halaman. Isi lama dan baru bertukar dengan View Transition, sementara bilah atas dan menu tetap diam. */
export function Laman({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="laman" />}><Isi>{children}</Isi></Suspense>;
}
