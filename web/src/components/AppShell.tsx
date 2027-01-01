"use client";

import { useEffect, useRef, useState, Suspense, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Bell,
  ChevronDown,
  ClipboardCheck,
  FlaskConical,
  LayoutDashboard,
  Map as PlotMap,
  Package,
  Store,
  ArrowUpRight,
  CircleUserRound,
  X,
} from "lucide-react";
import { getMe, IS_DEMO_MODE, getActiveApprovals } from "@/lib/api";
import type { UserMe, Approval } from "@/lib/types";
import { formatDateId } from "@/lib/format";

const routes = [
  { href: "/", icon: LayoutDashboard, title: "Ringkasan" },
  { href: "/stok", icon: PlotMap, title: "Stok & kebun" },
  { href: "/pesanan", icon: Package, title: "Pesanan" },
  { href: "/tugas", icon: ClipboardCheck, title: "Tugas" },
];

function Header() {
  const path = usePathname();
  const [user, setUser] = useState<UserMe>();
  const [alerts, setAlerts] = useState<Approval[]>([]);
  const [failed, setFailed] = useState(false);
  const [loadProfile, reload] = useState(0);
  const [noticeError, setNoticeError] = useState(false);
  const [open, setOpen] = useState<"profile" | "inbox" | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  const inbox = useRef<HTMLButtonElement>(null);
  const profile = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let live = true;
    getMe()
      .then((person) => {
        if (!live) return;
        setUser(person);
        setFailed(false);
        if (person.role !== "MANAGER") return;
        getActiveApprovals()
          .then((list) => {
            if (live) {
              setAlerts(list.filter((a) => a.active));
              setNoticeError(false);
            }
          })
          .catch(() => {
            if (live) setNoticeError(true);
          });
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [loadProfile]);
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (!controls.current?.contains(e.target as Node)) setOpen(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        (open === "inbox" ? inbox : profile).current?.focus();
        setOpen(null);
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const initials = user?.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
  return (
    <header className="g-head">
      <div className="g-width g-bar">
        <Link href="/" className="g-brand" aria-label="SiapEUDR, halaman ringkasan">
          <Image src="/assets/gayo/mark.svg" width={35} height={35} alt="" priority />
          <span>
            Siap<span>EUDR</span>
          </span>
        </Link>
        <nav className="g-nav" aria-label="Menu utama">
          {routes
            .filter((r) => user?.role !== "FIELD" || r.href === "/tugas")
            .map(({ href, icon: Icon, title }) => {
              const here =
                path === href ||
                (href !== "/" && path.startsWith(href + "/")) ||
                (href === "/stok" && path.startsWith("/kebun/"));
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={here ? "page" : undefined}
                  onClick={() => setOpen(null)}
                >
                  <Icon aria-hidden size={18} />
                  {title}
                </Link>
              );
            })}
        </nav>
        <div ref={controls} className="g-account">
          {(IS_DEMO_MODE || user?.is_demo) && (
            <span className="g-demo">
              <FlaskConical size={15} aria-hidden />
              Data simulasi
            </span>
          )}
          {user?.role === "MANAGER" && (
            <button
              ref={inbox}
              className="g-icon g-bell"
              aria-label={"Pemberitahuan, " + alerts.length + " menunggu"}
              aria-expanded={open === "inbox"}
              onClick={() => setOpen(open === "inbox" ? null : "inbox")}
            >
              <Bell size={20} aria-hidden />
              {alerts.length > 0 && <i />}
            </button>
          )}
          <button
            ref={profile}
            className="g-profile"
            aria-label="Profil koperasi"
            aria-expanded={open === "profile"}
            onClick={() => setOpen(open === "profile" ? null : "profile")}
          >
            <span>{initials || <CircleUserRound size={17} />}</span>
            <ChevronDown aria-hidden size={15} />
          </button>
          {open && (
            <section className="g-pop" aria-label={open === "profile" ? "Profil" : "Pemberitahuan"}>
              <div className="g-flex">
                <strong>{open === "profile" ? "Profil koperasi" : "Pemberitahuan"}</strong>
                <button className="g-icon" aria-label="Tutup" onClick={() => setOpen(null)}>
                  <X size={17} />
                </button>
              </div>
              {open === "profile" ? (
                failed ? (
                  <button className="g-btn" onClick={() => reload((v) => v + 1)}>
                    Muat ulang profil
                  </button>
                ) : (
                  <>
                    <p>
                      {user?.name} · {user?.role === "FIELD" ? "Petugas lapangan" : "Pengurus"}
                    </p>
                    <p>
                      <Store size={16} /> {user?.cooperative_name}
                    </p>
                  </>
                )
              ) : noticeError ? (
                <button className="g-btn" onClick={() => reload((v) => v + 1)}>
                  Coba muat ulang
                </button>
              ) : alerts.length ? (
                alerts.map((a) => (
                  <Link
                    key={a.id}
                    href={
                      "/?order=" + encodeURIComponent(a.order_id) + "&review=" + encodeURIComponent(a.id)
                    }
                    onClick={() => setOpen(null)}
                  >
                    <strong>
                      {a.summary}
                      <ArrowUpRight size={16} />
                    </strong>
                    <small>
                      {a.gate} · Tenggat {formatDateId(a.due_on)}
                    </small>
                  </Link>
                ))
              ) : (
                <p>Belum ada keputusan yang menunggu.</p>
              )}
            </section>
          )}
        </div>
      </div>
    </header>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="g-shell">
      <a className="g-skip" href="#utama">
        Langsung ke isi
      </a>
      <Suspense fallback={<div className="g-head" />}>
        <Header />
      </Suspense>
      <main className="g-width g-main" id="utama">
        {children}
      </main>
    </div>
  );
}
