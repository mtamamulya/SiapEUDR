"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getActiveApprovals, getOrders, getStockSummary } from "@/lib/api";
import {
  formatDateId,
  formatIdr,
  formatKg,
  ORDER_STATUS_LABEL,
} from "@/lib/format";
import { ORDER_STATUS_META, STOCK_GROUP_META, STOCK_GROUPS } from "@/lib/stock-labels";
import type { Approval, Order, StockGroup, StockSummary } from "@/lib/types";

const GROUP_DESCRIPTIONS: Record<StockGroup, string> = {
  ready: "Bukti lengkap dan siap dipakai",
  missing: "Menunggu konfirmasi dokumen",
  held: "Perlu tinjauan peta atau data",
  allocated: "Sudah dikunci pesanan lain",
};

interface DashboardData {
  stock: StockSummary;
  orders: Order[];
  approvals: Approval[];
}

export default function RingkasanPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [stock, orders, approvals] = await Promise.all([
          getStockSummary(),
          getOrders(),
          getActiveApprovals(),
        ]);
        if (!cancelled) {
          setData({ stock, orders, approvals });
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Gagal memuat ringkasan data koperasi."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [retryKey]);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-live="polite">
        <div className="h-10 w-56 animate-pulse rounded-xl bg-slate-200/80" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-2xl bg-white shadow-card"
            />
          ))}
        </div>
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="space-y-5 xl:col-span-8">
            <div className="h-40 animate-pulse rounded-2xl bg-white shadow-card" />
            <div className="h-52 animate-pulse rounded-2xl bg-white shadow-card" />
          </div>
          <div className="space-y-5 xl:col-span-4">
            <div className="h-48 animate-pulse rounded-2xl bg-white shadow-card" />
            <div className="h-36 animate-pulse rounded-2xl bg-white shadow-card" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <section
        role="alert"
        className="rounded-2xl bg-[#FCEEEE] p-6 text-[#9E352A] shadow-card"
      >
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-[#B91C1C]"
          />
          Gagal memuat data
        </div>
        <h1 className="mt-2 text-lg font-bold text-[#0F172A]">
          Ringkasan belum bisa dimuat
        </h1>
        <p className="mt-1 text-sm text-[#9E352A]">
          {error ?? "Data koperasi tidak ditemukan."}
        </p>
        <button
          type="button"
          onClick={() => setRetryKey((k) => k + 1)}
          className="mt-4 rounded-xl bg-[#B91C1C] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#991B1B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] focus-visible:ring-offset-2"
        >
          Coba lagi
        </button>
      </section>
    );
  }

  const { stock, orders, approvals } = data;
  const activeOrder = orders[0] ?? null;
  // Status keputusan menunggu dihitung dari approval aktif, bukan status order.
  const activeG1 = approvals.find((a) => a.active && a.gate === "G1") ?? null;

  // Selisih tampilan sementara sebelum perhitungan server dijalankan.
  const targetKg = activeOrder?.target_kg ?? 0;
  const readyForOrderKg = activeOrder ? Math.min(stock.ready, targetKg) : 0;
  const shortageKg = activeOrder ? Math.max(0, targetKg - stock.ready) : 0;
  const readyPct =
    targetKg > 0 ? Math.min(100, Math.round((readyForOrderKg / targetKg) * 100)) : 0;
  const shortagePct = targetKg > 0 ? Math.max(0, 100 - readyPct) : 0;

  return (
    <div className="space-y-6">
      {/* Header transparan langsung di atas kanvas #F5F6F8 */}
      <header className="flex flex-wrap items-end justify-between gap-4 bg-transparent">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-[28px]">
            Ringkasan
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Total stok terdaftar{" "}
            <strong className="font-semibold text-[#0F172A] tabular-nums">
              {formatKg(stock.total)}
            </strong>{" "}
            · data sintetis simulasi koperasi
          </p>
        </div>

        <Link
          href="/pesanan/baru"
          className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[#1F4A3A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#17392C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F6F8]"
        >
          + Buat pesanan
        </Link>
      </header>

      {/* Baris KPI: 4 kartu tanpa outline dengan subtle bottom shadow */}
      <section aria-labelledby="judul-stok">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="judul-stok" className="text-sm font-semibold text-[#475569]">
            Status stok ({formatKg(stock.total)})
          </h2>
          <Link
            href="/stok"
            className="text-xs font-semibold text-[#1F4A3A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] rounded"
          >
            Buka semua stok dan kebun →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {STOCK_GROUPS.map((group) => {
            const meta = STOCK_GROUP_META[group];
            const amount = stock[group];
            const sharePct =
              stock.total > 0 ? Math.round((amount / stock.total) * 100) : 0;

            return (
              <Link
                key={group}
                href={`/stok?group=${group}`}
                className="group flex flex-col justify-between rounded-2xl bg-white p-5 shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-[#475569]">
                    {meta.shortLabel}
                  </p>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`}
                    />
                    {meta.tag}
                  </span>
                </div>

                <div className="mt-4">
                  <p className="text-2xl font-bold tracking-tight text-[#0F172A] tabular-nums">
                    {formatKg(amount)}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[#64748B]">
                    <span>{GROUP_DESCRIPTIONS[group]}</span>
                    <span className="shrink-0 font-semibold text-[#475569] tabular-nums">
                      {sharePct}%
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Grid utama 2 kolom */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Kolom kiri */}
        <div className="space-y-5 xl:col-span-8">
          {/* Kartu Kesiapan stok pesanan aktif */}
          <section
            aria-labelledby="judul-kesiapan"
            className="rounded-2xl bg-white p-5 shadow-card sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2
                  id="judul-kesiapan"
                  className="text-base font-bold text-[#0F172A]"
                >
                  Kesiapan stok pesanan aktif
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  {activeOrder
                    ? `Perbandingan stok siap pakai terhadap target ${activeOrder.buyer_alias} (${formatKg(targetKg)})`
                    : "Belum ada pesanan aktif untuk dihitung kesiapannya."}
                </p>
              </div>
              {activeOrder && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                    shortageKg > 0
                      ? "bg-[#FDF5E8] text-[#9A5B13]"
                      : "bg-[#ECF7F1] text-[#166534]"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      shortageKg > 0 ? "bg-[#C67D24]" : "bg-[#1F4A3A]"
                    }`}
                  />
                  {readyPct}% siap
                </span>
              )}
            </div>

            {activeOrder ? (
              <div className="mt-5 space-y-4">
                <div
                  className="flex h-4 w-full overflow-hidden rounded-full bg-[#F1F3F6]"
                  role="img"
                  aria-label={`Stok siap ${formatKg(readyForOrderKg)} (${readyPct}%), kekurangan ${formatKg(shortageKg)} (${shortagePct}%)`}
                >
                  <div
                    className="h-full bg-[#1F4A3A] transition-all"
                    style={{ width: `${readyPct}%` }}
                  />
                  {shortagePct > 0 && (
                    <div
                      className="h-full bg-[#C67D24] transition-all"
                      style={{ width: `${shortagePct}%` }}
                    />
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-[#F8F9FB] px-4 py-3">
                    <div className="flex items-center gap-2 text-xs text-[#64748B]">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full bg-[#1F4A3A]"
                      />
                      Stok siap
                    </div>
                    <p className="mt-1 text-lg font-bold text-[#0F172A] tabular-nums">
                      {formatKg(stock.ready)}
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#F8F9FB] px-4 py-3">
                    <div className="flex items-center gap-2 text-xs text-[#64748B]">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full bg-[#C67D24]"
                      />
                      Kekurangan stok
                    </div>
                    <p className="mt-1 text-lg font-bold text-[#9A5B13] tabular-nums">
                      {shortageKg > 0 ? formatKg(shortageKg) : "Cukup"}
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#F8F9FB] px-4 py-3">
                    <p className="text-xs text-[#64748B]">Target pesanan</p>
                    <p className="mt-1 text-lg font-bold text-[#0F172A] tabular-nums">
                      {formatKg(targetKg)}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl bg-[#F8F9FB] p-4 text-sm text-[#475569]">
                Buat pesanan baru untuk memantau kecukupan stok siap dialokasikan.
              </div>
            )}
          </section>

          {/* Kartu Pesanan aktif */}
          <section
            aria-labelledby="judul-pesanan"
            className="overflow-hidden rounded-2xl bg-white shadow-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5 pb-4 sm:px-6">
              <div>
                <h2
                  id="judul-pesanan"
                  className="text-base font-bold text-[#0F172A]"
                >
                  Pesanan aktif
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  {orders.length} pesanan terdaftar pada sesi ini
                </p>
              </div>
              <Link
                href="/pesanan"
                className="text-xs font-semibold text-[#1F4A3A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] rounded"
              >
                Lihat semua pesanan →
              </Link>
            </div>

            {orders.length === 0 ? (
              <div className="border-t border-[#EEF0F3] px-5 py-8 text-center sm:px-6">
                <p className="text-sm text-[#475569]">
                  Belum ada pesanan aktif saat ini.
                </p>
                <Link
                  href="/pesanan/baru"
                  className="mt-3 inline-block text-sm font-semibold text-[#1F4A3A] hover:underline"
                >
                  Buat pesanan pertama
                </Link>
              </div>
            ) : (
              <>
                {/* Tabel desktop & tablet */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="bg-[#F8F9FB] text-xs font-semibold text-[#64748B]">
                      <tr>
                        <th className="px-6 py-3">Pembeli</th>
                        <th className="px-4 py-3 text-right">Target</th>
                        <th className="px-4 py-3 text-right">Anggaran</th>
                        <th className="px-4 py-3">Tenggat</th>
                        <th className="px-6 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF0F3]">
                      {orders.map((order) => {
                        const statusMeta = ORDER_STATUS_META[order.status];
                        return (
                          <tr
                            key={order.id}
                            className="transition hover:bg-[#F8F9FB]/70"
                          >
                            <td className="px-6 py-4">
                              <Link
                                href="/pesanan"
                                className="font-semibold text-[#0F172A] hover:text-[#1F4A3A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] rounded"
                              >
                                {order.buyer_alias} ({order.country})
                              </Link>
                              <p className="mt-0.5 text-xs text-[#64748B]">
                                {order.commodity} · Grade {order.grade} · Versi{" "}
                                {order.order_version}
                              </p>
                            </td>
                            <td className="px-4 py-4 text-right font-semibold text-[#0F172A] whitespace-nowrap tabular-nums">
                              {formatKg(order.target_kg)}
                            </td>
                            <td className="px-4 py-4 text-right text-[#475569] whitespace-nowrap tabular-nums">
                              {order.budget_idr === null
                                ? "Belum tersedia"
                                : formatIdr(order.budget_idr)}
                            </td>
                            <td className="px-4 py-4 text-[#475569] whitespace-nowrap tabular-nums">
                              {formatDateId(order.due_on)}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${statusMeta.badgeClass}`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                                />
                                {ORDER_STATUS_LABEL[order.status]}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Daftar ringkas ponsel (< md) */}
                <div className="divide-y divide-[#EEF0F3] border-t border-[#EEF0F3] md:hidden">
                  {orders.map((order) => {
                    const statusMeta = ORDER_STATUS_META[order.status];
                    return (
                      <div key={order.id} className="space-y-3 p-5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <Link
                              href="/pesanan"
                              className="text-sm font-bold text-[#0F172A] hover:text-[#1F4A3A]"
                            >
                              {order.buyer_alias} ({order.country})
                            </Link>
                            <p className="mt-0.5 text-xs text-[#64748B]">
                              {order.commodity} · Grade {order.grade} · Versi{" "}
                              {order.order_version}
                            </p>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                          >
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                            />
                            {ORDER_STATUS_LABEL[order.status]}
                          </span>
                        </div>

                        <dl className="grid grid-cols-2 gap-3 text-xs">
                          <div>
                            <dt className="text-[#64748B]">Target</dt>
                            <dd className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                              {formatKg(order.target_kg)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#64748B]">Tenggat</dt>
                            <dd className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                              {formatDateId(order.due_on)}
                            </dd>
                          </div>
                          <div className="col-span-2">
                            <dt className="text-[#64748B]">Anggaran</dt>
                            <dd className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                              {order.budget_idr === null
                                ? "Belum tersedia"
                                : formatIdr(order.budget_idr)}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>

        {/* Kolom kanan */}
        <div className="space-y-5 xl:col-span-4">
          {/* Kartu prioritas Gerbang G1 */}
          <section
            aria-labelledby="judul-g1"
            className="relative overflow-hidden rounded-2xl bg-white p-5 shadow-card sm:p-6"
          >
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-1 bg-[#C67D24]"
            />

            {activeG1 ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDF5E8] px-2.5 py-1 text-[11px] font-semibold text-[#9A5B13]">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[#C67D24]"
                    />
                    Menunggu keputusan
                  </span>
                  <span className="text-xs font-semibold text-[#64748B]">
                    Gerbang {activeG1.gate}
                  </span>
                </div>

                <div>
                  <h2
                    id="judul-g1"
                    className="text-base font-bold leading-snug text-[#0F172A]"
                  >
                    {activeG1.summary}
                  </h2>
                  <p className="mt-1.5 text-xs text-[#64748B]">
                    {shortageKg > 0
                      ? `Stok siap masih kurang ${formatKg(shortageKg)} dari target pesanan aktif.`
                      : "Stok siap saat ini mencukupi target pesanan aktif."}
                  </p>
                </div>

                <dl className="grid grid-cols-2 gap-3 rounded-xl bg-[#F8F9FB] p-3.5 text-xs">
                  <div>
                    <dt className="text-[#64748B]">Tenggat</dt>
                    <dd className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                      {formatDateId(activeG1.due_on)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#64748B]">Revisi izin</dt>
                    <dd className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                      Revisi {activeG1.revision}
                    </dd>
                  </div>
                </dl>

                <Link
                  href="/pesanan"
                  className="inline-flex min-h-10 w-full items-center justify-center rounded-xl bg-[#1F4A3A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#17392C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] focus-visible:ring-offset-2"
                >
                  Tinjau keputusan G1
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                <h2
                  id="judul-g1"
                  className="text-base font-bold text-[#0F172A]"
                >
                  Keputusan persetujuan
                </h2>
                <p className="text-sm text-[#64748B]">
                  Tidak ada persetujuan Gerbang G1–G3 yang menunggu keputusan
                  saat ini.
                </p>
              </div>
            )}
          </section>

          {/* Kartu Tugas menunggu (jujur: belum ada fixture/API tugas di src/lib/) */}
          <section
            aria-labelledby="judul-tugas"
            className="rounded-2xl bg-white p-5 shadow-card sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="judul-tugas"
                className="text-base font-bold text-[#0F172A]"
              >
                Tugas menunggu
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F3F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#334155]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[#64748B]"
                />
                Tahap C03
              </span>
            </div>

            <p className="mt-2.5 text-sm leading-relaxed text-[#475569]">
              Data tugas lapangan belum tersedia pada simulasi lokal saat ini.
              Daftar tugas petugas, balasan bebas, dan tinjauan bukti
              dilanjutkan pada integrasi C03.
            </p>

            <Link
              href="/tugas"
              className="mt-4 inline-flex items-center text-xs font-semibold text-[#1F4A3A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] rounded"
            >
              Buka halaman Tugas →
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
