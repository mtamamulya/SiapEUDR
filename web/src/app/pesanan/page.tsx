"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getOrders, getStockSummary, IS_DEMO_MODE } from "@/lib/api";
import {
  formatDateId,
  formatIdr,
  formatKg,
  ORDER_STATUS_LABEL,
} from "@/lib/format";
import { ORDER_STATUS_META } from "@/lib/stock-labels";
import type { Order } from "@/lib/types";

export default function PesananPage() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [readyKg, setReadyKg] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      const [ordersResult, stockResult] = await Promise.allSettled([
        getOrders(),
        getStockSummary(),
      ]);
      if (cancelled) return;

      if (ordersResult.status === "rejected") {
        setOrders(null);
        setError(
          ordersResult.reason instanceof Error
            ? ordersResult.reason.message
            : "Gagal memuat daftar pesanan."
        );
      } else {
        setOrders(ordersResult.value);
        setReadyKg(
          stockResult.status === "fulfilled" ? stockResult.value.ready : null
        );
      }
      setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [retryKey]);

  return (
    <div className="space-y-6" aria-busy={loading}>
      {/* Header transparan */}
      <header className="flex flex-wrap items-end justify-between gap-4 bg-transparent">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-[28px]">
            Pesanan
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#64748B]">
            Detail pesanan, jejak agen, dan panel G1–G3 dilanjutkan pada tahap
            C03–C04.
          </p>
        </div>
        <Link
          href="/pesanan/baru"
          className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[#1F4A3A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#17392C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F6F8]"
        >
          + Buat pesanan baru
        </Link>
      </header>

      {IS_DEMO_MODE && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-[#FDF5E8] px-4 py-3 text-xs text-[#9A5B13]">
          <span
            aria-hidden="true"
            className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#C67D24]"
          />
          <p>
            Daftar ini berasal dari data simulasi lokal. Draf baru hanya
            tersimpan di sesi browser dan bukan bukti tersimpan ke server.
          </p>
        </div>
      )}

      {loading ? (
        <section className="space-y-4" aria-label="Memuat pesanan">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-40 animate-pulse rounded-2xl bg-white shadow-card"
            />
          ))}
          <p className="sr-only">Memuat daftar pesanan…</p>
        </section>
      ) : error ? (
        <section
          className="rounded-2xl bg-[#FCEEEE] p-6 text-[#9E352A] shadow-card"
          role="alert"
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-[#B91C1C]"
            />
            Gagal memuat data
          </div>
          <h2 className="mt-2 text-base font-bold text-[#0F172A]">
            Daftar pesanan gagal dimuat
          </h2>
          <p className="mt-1 text-sm text-[#9E352A]">{error}</p>
          <button
            type="button"
            onClick={() => setRetryKey((key) => key + 1)}
            className="mt-4 rounded-xl bg-[#B91C1C] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#991B1B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
          >
            Coba lagi
          </button>
        </section>
      ) : orders?.length === 0 ? (
        <section className="rounded-2xl bg-white p-8 text-center shadow-card">
          <h2 className="text-base font-bold text-[#0F172A]">
            Belum ada pesanan
          </h2>
          <p className="mt-2 text-sm text-[#64748B]">
            Pesanan yang tersedia akan muncul di sini.
          </p>
          <Link
            href="/pesanan/baru"
            className="mt-4 inline-block text-sm font-semibold text-[#1F4A3A] hover:underline"
          >
            Buat pesanan baru
          </Link>
        </section>
      ) : (
        <section className="space-y-4" aria-label="Daftar pesanan">
          {readyKg === null && (
            <p className="rounded-2xl bg-[#F1F3F6] px-4 py-3 text-xs text-[#334155]">
              Ringkasan stok siap belum tersedia; nilai kekurangan ditandai Belum
              tersedia.
            </p>
          )}
          {orders?.map((order) => {
            const shortageKg =
              readyKg === null ? null : Math.max(0, order.target_kg - readyKg);
            const statusMeta = ORDER_STATUS_META[order.status];
            return (
              <article
                key={order.id}
                className="rounded-2xl bg-white p-5 shadow-card sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#0F172A]">
                      {order.buyer_alias} ({order.country})
                    </h2>
                    <p className="mt-0.5 text-sm text-[#64748B]">
                      {order.commodity} · Grade {order.grade} · Versi{" "}
                      {order.order_version}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${statusMeta.badgeClass}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                    />
                    {ORDER_STATUS_LABEL[order.status]}
                  </span>
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-[#EEF0F3] pt-4 sm:grid-cols-4">
                  <div>
                    <dt className="text-xs font-medium text-[#64748B]">
                      Target
                    </dt>
                    <dd className="mt-1 text-sm font-bold text-[#0F172A] tabular-nums">
                      {formatKg(order.target_kg)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-[#64748B]">
                      Kekurangan stok siap
                    </dt>
                    <dd
                      className={`mt-1 text-sm font-bold tabular-nums ${
                        shortageKg !== null && shortageKg > 0
                          ? "text-[#9A5B13]"
                          : "text-[#0F172A]"
                      }`}
                    >
                      {shortageKg === null
                        ? "Belum tersedia"
                        : shortageKg === 0
                          ? "Cukup"
                          : formatKg(shortageKg)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-[#64748B]">
                      Anggaran
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-[#0F172A] tabular-nums">
                      {order.budget_idr === null
                        ? "Belum tersedia"
                        : formatIdr(order.budget_idr)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-[#64748B]">
                      Tenggat
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-[#0F172A] tabular-nums">
                      {formatDateId(order.due_on)}
                    </dd>
                  </div>
                </dl>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
