import Link from "next/link";

export default function TugasPlaceholderPage() {
  return (
    <div className="space-y-6">
      <header className="bg-transparent">
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-[28px]">
          Tugas
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Daftar tugas petugas lapangan, balasan bebas, dan tinjauan bukti.
        </p>
      </header>

      <section className="rounded-2xl bg-white p-6 shadow-card sm:p-7">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F3F6] px-2.5 py-1 text-xs font-semibold text-[#334155]">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-[#64748B]"
          />
          Tahap C03
        </span>
        <h2 className="mt-3 text-base font-bold text-[#0F172A]">
          Modul tugas belum diaktifkan
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#475569]">
          Daftar tugas lapangan, balasan bebas petani/petugas, unggahan bukti,
          serta tinjauan pengurus dilanjutkan pada tahap C03 setelah integrasi
          endpoint server tersedia.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/"
            className="rounded-xl bg-[#1F4A3A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#17392C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] focus-visible:ring-offset-2"
          >
            Kembali ke Ringkasan
          </Link>
          <Link
            href="/stok"
            className="rounded-xl bg-[#F5F6F8] px-4 py-2.5 text-sm font-semibold text-[#0F172A] transition hover:bg-[#E9ECEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
          >
            Lihat Stok dan kebun
          </Link>
        </div>
      </section>
    </div>
  );
}
