"use client";

import { startTransition, useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, RefreshCcw, Search, X } from "@/components/ikon";
import Link from "next/link";
import { ORDER_STATUS_LABEL } from "@/lib/format";
import type { OrderStatus, StockGroup } from "@/lib/types";
import { labels } from "../overview/shared";

export function Heading({
  title,
  subtitle,
  actions,
  back,
}: {
  title: string;
  subtitle: ReactNode;
  actions?: ReactNode;
  back?: [string, string];
}) {
  return (
    <>
      {back && (
        <Link href={back[0]} className="g-link w-back">
          <ArrowLeft size={16} />
          {back[1]}
        </Link>
      )}
      <header className="g-heading w-heading">
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        {actions && <div className="g-actions">{actions}</div>}
      </header>
    </>
  );
}

export function SearchBox({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div className="g-search w-search">
      <Search size={17} />
      <input
        autoComplete="off"
        placeholder={label}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button aria-label="Hapus pencarian" onClick={() => onChange("")}>
          <X size={15} />
        </button>
      )}
    </div>
  );
}

export function Status({ group, children }: { group: StockGroup; children?: ReactNode }) {
  return (
    <span className="g-status" data-group={group}>
      <i />
      {children ?? labels[group]}
    </span>
  );
}

const orderTone: Record<OrderStatus, StockGroup> = {
  DRAFT: "allocated",
  CHECKING: "missing",
  WAITING_DATA: "missing",
  READY: "ready",
  ALLOCATED: "allocated",
  PUBLISHED: "ready",
  BLOCKED: "held",
};
export function OrderStatusLabel({ status }: { status: OrderStatus }) {
  return <Status group={orderTone[status]}>{ORDER_STATUS_LABEL[status]}</Status>;
}

export function Loading({ label = "Memuat data" }: { label?: string }) {
  return (
    <div className="g-loader" role="status">
      <span className="sr-only">{label}</span>
      <div />
      <div />
      <div />
    </div>
  );
}
export function Unavailable({
  message,
  retry,
  children,
}: {
  message: string;
  retry?: () => void;
  children?: ReactNode;
}) {
  return (
    <section role="alert" className="g-empty g-panel">
      <h2>{message}</h2>
      {retry && (
        <button onClick={retry} className="g-btn">
          <RefreshCcw /> Coba lagi
        </button>
      )}
      {children}
    </section>
  );
}

// Hasil terakhir tiap pemuat, agar perpindahan halaman langsung menampilkan isi lalu memperbaruinya.
// Dikosongkan saat keputusan berubah, dan saat pengguna berganti supaya data tidak terbawa ke orang berikutnya.
let kept = new WeakMap<object, unknown>();
if (typeof window !== "undefined") {
  for (const event of ["siapeudr:signed-out", "siapeudr:changed"]) {
    window.addEventListener(event, () => { kept = new WeakMap(); });
  }
}

/** Ambil data halaman lain lebih dulu saat peramban senggang. Kegagalan ditangani halaman itu sendiri. */
export async function warm(loaders: (() => Promise<unknown>)[]) {
  for (const load of loaders) {
    if (kept.has(load)) continue;
    const store = kept;
    await load().then((data) => { if (!store.has(load)) store.set(load, data); }).catch(() => undefined);
  }
}

// The caller provides a stable loader, with no fallback to demo records on API errors.
export function useResource<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>(() => kept.get(load) as T | undefined);
  const [failed, setFailed] = useState(false);
  const [seq, setSeq] = useState(0);
  useEffect(() => {
    let live = true;
    load()
      .then((next) => {
        if (!live) return;
        kept.set(load, next);
        startTransition(() => setData(next));
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [load, seq]);
  return {
    data,
    failed,
    retry: () => {
      setFailed(false);
      setSeq((n) => n + 1);
    },
  };
}
