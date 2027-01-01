"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { getMe, IS_DEMO_MODE } from "@/lib/api";
import type { UserMe } from "@/lib/types";

const NAV_ITEMS = [
  { href: "/", label: "Ringkasan", icon: "grid" },
  { href: "/stok", label: "Stok dan kebun", icon: "map" },
  { href: "/pesanan", label: "Pesanan", icon: "package" },
  { href: "/tugas", label: "Tugas", icon: "check" },
] as const;

type NavIconName = (typeof NAV_ITEMS)[number]["icon"];

function NavIcon({ name, active }: { name: NavIconName; active: boolean }) {
  const stroke = active ? "text-[#1F4A3A]" : "text-[#64748B]";
  if (name === "grid") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        className={`h-[18px] w-[18px] shrink-0 ${stroke}`}
      >
        <rect x="3" y="3" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
        <rect x="11" y="3" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
        <rect x="3" y="11" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
        <rect x="11" y="11" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    );
  }
  if (name === "map") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        className={`h-[18px] w-[18px] shrink-0 ${stroke}`}
      >
        <path
          d="M3 5.5 7.5 3.5 12.5 5.5 17 3.5v11l-4.5 2-5-2-4.5 2v-11Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M7.5 3.5v11M12.5 5.5v11" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    );
  }
  if (name === "package") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        className={`h-[18px] w-[18px] shrink-0 ${stroke}`}
      >
        <path
          d="M10 2.5 17 6.2v7.6L10 17.5 3 13.8V6.2L10 2.5Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M3 6.2 10 10l7-3.8M10 10v7.5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      className={`h-[18px] w-[18px] shrink-0 ${stroke}`}
    >
      <rect x="3" y="3" width="14" height="14" rx="3" stroke="currentColor" strokeWidth="1.6" />
      <path d="m6.7 10.2 2.2 2.2 4.4-4.7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BrandLogo() {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        aria-hidden="true"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1F4A3A] text-xs font-bold text-white"
      >
        SE
      </span>
    );
  }

  return (
    <Image
      src="/assets/img/logo-siapeudr-color.svg"
      alt="Logo SiapEUDR"
      width={28}
      height={28}
      unoptimized
      className="h-7 w-7 shrink-0"
      onError={() => setFailed(true)}
    />
  );
}

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function SidebarNavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Navigasi utama" className="flex-1 space-y-1 px-3 py-2">
      {NAV_ITEMS.map((item) => {
        const active = pathname !== null && isRouteActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] ${
              active
                ? "bg-[#EEF4F1] font-semibold text-[#1F4A3A]"
                : "font-medium text-[#475569] hover:bg-[#F5F6F8] hover:text-[#0F172A]"
            }`}
          >
            <NavIcon name={item.icon} active={active} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveSidebarNav() {
  const pathname = usePathname();
  return <SidebarNavLinks pathname={pathname} />;
}

function MobileNavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Navigasi seluler"
      className="flex flex-wrap gap-2 pt-3 lg:hidden"
    >
      {NAV_ITEMS.map((item) => {
        const active = pathname !== null && isRouteActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-xl px-3 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] ${
              active
                ? "bg-[#1F4A3A] text-white"
                : "bg-white text-[#475569] shadow-card hover:text-[#0F172A]"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveMobileNav() {
  const pathname = usePathname();
  return <MobileNavLinks pathname={pathname} />;
}

export default function AppShell({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserMe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadUser() {
      try {
        setError(null);
        const me = await getMe();
        if (!cancelled) setUser(me);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Gagal memuat profil pengguna."
          );
        }
      }
    }

    void loadUser();
    return () => {
      cancelled = true;
    };
  }, [retryKey]);

  const showDemoBadge = IS_DEMO_MODE || Boolean(user?.is_demo);

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#0F172A]">
      <div className="mx-auto flex min-h-screen max-w-[1440px]">
        {/* Sidebar desktop melayang terpisah (lg ke atas) */}
        <aside className="hidden w-64 shrink-0 lg:sticky lg:top-4 lg:m-4 lg:flex lg:h-[calc(100vh-2rem)] lg:flex-col lg:rounded-2xl lg:bg-white lg:shadow-card">
          <div className="px-5 pt-5 pb-4">
            <Link
              href="/"
              className="flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
            >
              <BrandLogo />
              <div className="min-w-0">
                <p className="text-base font-bold leading-tight tracking-tight text-[#0F172A]">
                  SiapEUDR
                </p>
                <p className="truncate text-xs text-[#64748B]">
                  Koperasi Arabika Gayo
                </p>
              </div>
            </Link>
          </div>

          <Suspense fallback={<SidebarNavLinks pathname={null} />}>
            <ActiveSidebarNav />
          </Suspense>

          <div className="mt-auto space-y-3 border-t border-[#EEF0F3] p-4">
            {showDemoBadge && (
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDF5E8] px-2.5 py-1 text-[11px] font-semibold text-[#9A5B13]">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[#C67D24]"
                  />
                  Data simulasi
                </span>
              </div>
            )}

            <div className="text-xs">
              {user ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-[#0F172A]">
                      {user.name}
                    </span>
                    <span className="shrink-0 rounded-full bg-[#F1F3F6] px-2 py-0.5 text-[11px] font-semibold text-[#334155]">
                      {user.role}
                    </span>
                  </div>
                  <p className="truncate text-[#64748B]">
                    {user.cooperative_name}
                  </p>
                </div>
              ) : error ? (
                <button
                  type="button"
                  onClick={() => setRetryKey((k) => k + 1)}
                  className="w-full rounded-xl bg-[#FCEEEE] px-3 py-2 text-left text-xs font-semibold text-[#9E352A] hover:bg-[#f9e1e1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
                >
                  Profil gagal dimuat · Coba lagi
                </button>
              ) : (
                <span className="text-[#64748B]">Memuat profil...</span>
              )}
            </div>

            <p className="text-[11px] leading-relaxed text-[#64748B]">
              Alat bantu penyaringan data ekspor, bukan jaminan kepatuhan EUDR
              secara hukum.
            </p>
          </div>
        </aside>

        {/* Area konten utama */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Navigasi seluler transparan (< lg), menyatu langsung dengan kanvas #F5F6F8 */}
          <header className="bg-transparent px-4 pt-4 pb-1 lg:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                href="/"
                className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
              >
                <BrandLogo />
                <span className="truncate text-base font-bold tracking-tight text-[#0F172A]">
                  SiapEUDR
                </span>
              </Link>

              <div className="flex flex-wrap items-center gap-1.5">
                {showDemoBadge && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDF5E8] px-2.5 py-1 text-[11px] font-semibold text-[#9A5B13]">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[#C67D24]"
                    />
                    Data simulasi
                  </span>
                )}
                {user ? (
                  <span className="rounded-full bg-[#F1F3F6] px-2.5 py-1 text-[11px] font-semibold text-[#334155]">
                    {user.role}
                  </span>
                ) : error ? (
                  <button
                    type="button"
                    onClick={() => setRetryKey((k) => k + 1)}
                    className="rounded-full bg-[#FCEEEE] px-2.5 py-1 text-[11px] font-semibold text-[#9E352A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
                  >
                    Coba lagi
                  </button>
                ) : null}
              </div>
            </div>

            {user && (
              <p className="mt-1 truncate text-xs text-[#64748B]">
                {user.name} · {user.cooperative_name}
              </p>
            )}

            <Suspense fallback={<MobileNavLinks pathname={null} />}>
              <ActiveMobileNav />
            </Suspense>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-8 sm:px-6 lg:px-8 lg:pt-7">
            {children}
          </main>

          <footer className="px-4 pb-6 text-[11px] text-[#64748B] lg:hidden">
            Alat bantu penyaringan data ekspor, bukan jaminan kepatuhan EUDR
            secara hukum.
          </footer>
        </div>
      </div>
    </div>
  );
}
