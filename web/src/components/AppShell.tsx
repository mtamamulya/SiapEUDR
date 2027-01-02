"use client";

import { createContext, useContext, useEffect, useRef, useState, Suspense, type ReactNode } from "react";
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
  Sparkles,
  ArrowUpRight,
  CircleUserRound,
  X,
} from "lucide-react";
import { getMe, IS_SYNTHETIC, USE_TEAM, getActiveApprovals } from "@/lib/api";
import { TeamLogin, SignOut } from "./TeamSession";
import { AGENT_LAB, LOCAL_LAB } from "@/lib/api/http-client";
import { canOpen, validateSession } from "@/lib/access";
import type { UserMe, Approval } from "@/lib/types";
import { formatDateId } from "@/lib/format";

const routes = [
  { href: "/", icon: LayoutDashboard, title: "Ringkasan" },
  { href: "/stok", icon: PlotMap, title: "Stok & kebun" },
  { href: "/pesanan", icon: Package, title: "Pesanan" },
  { href: "/tugas", icon: ClipboardCheck, title: "Tugas" },
  ...(AGENT_LAB ? [{ href: "/agen", icon: Sparkles, title: "Asisten AI" }] : []),
];

const Session = createContext<UserMe | null>(null);
export const useSession = () => useContext(Session);

function Header({ user }: { user: UserMe }) {
  const path = usePathname();
  const [alerts, setAlerts] = useState<Approval[]>([]);
  const [loadProfile, reload] = useState(0);
  const [noticeError, setNoticeError] = useState(false);
  const [open, setOpen] = useState<"profile" | "inbox" | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  const inbox = useRef<HTMLButtonElement>(null);
  const profile = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let live = true;
    if (user.role !== "MANAGER") return;
    function refresh() {
      getActiveApprovals().then((list) => {
        if (live) {
          setAlerts(list.filter((a) => a.active));
          setNoticeError(false);
        }
      }).catch(() => { if (live) setNoticeError(true); });
    }
    refresh();
    window.addEventListener("siapeudr:demo", refresh);
    window.addEventListener("siapeudr:changed", refresh);
    return () => {
      live = false;
      window.removeEventListener("siapeudr:demo", refresh);
      window.removeEventListener("siapeudr:changed", refresh);
    };
  }, [loadProfile, user, path]);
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
    <header className={AGENT_LAB ? "g-head a-lab" : "g-head"}>
      <div className="g-width g-bar">
        <Link href={user.role === "FIELD" ? "/tugas" : "/"} className="g-brand" aria-label="SiapEUDR, halaman ringkasan">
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
          {IS_SYNTHETIC && (
            <span className="g-demo">
              <FlaskConical size={15} aria-hidden />
              {LOCAL_LAB ? "Lab sintetis · baca" : "Data simulasi"}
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
                  <>
                    <p>
                      {user?.name} · {user?.role === "FIELD" ? "Petugas lapangan" : "Pengurus"}
                    </p>
                    <p>
                      <Store size={16} /> {user?.cooperative_name}
                    </p>
                    {USE_TEAM && <SignOut />}
                  </>
              ) : noticeError ? (
                <button className="g-btn" onClick={() => reload((v) => v + 1)}>
                  Coba muat ulang
                </button>
              ) : alerts.length ? (
                alerts.map((a) => (
                  <Link
                    key={a.id}
                    href={
                      AGENT_LAB ? "/agen" : "/?order=" + encodeURIComponent(a.order_id) + "&review=" + encodeURIComponent(a.id)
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

function AuthorizedContent({ user, children }: { user: UserMe; children: ReactNode }) {
  const path = usePathname();
  if (!canOpen(user.role, path)) {
    return (
      <section className="g-panel g-empty">
        <h1>Halaman khusus pengurus</h1>
        <Link href="/tugas" className="g-btn g-primary">Buka tugas saya</Link>
      </section>
    );
  }
  return <Session.Provider value={user}>{children}</Session.Provider>;
}

function PublicFarmerShell({ children }: { children: ReactNode }) {
  return (
    <div className="g-shell">
      <a className="g-skip" href="#utama">Langsung ke isi</a>
      <header className="g-head">
        <div className="g-width g-bar">
          <div className="g-brand" aria-label="SiapEUDR, halaman respons satu kasus">
            <Image src="/assets/gayo/mark.svg" width={35} height={35} alt="" priority />
            <span>
              Siap<span>EUDR</span>
            </span>
          </div>
          {IS_SYNTHETIC && (
            <span className="g-demo">
              <FlaskConical size={15} aria-hidden />
              {LOCAL_LAB ? "Lab sintetis · baca" : "Data simulasi"}
            </span>
          )}
        </div>
      </header>
      <main className="g-width g-main" id="utama">
        {children}
      </main>
    </div>
  );
}

function ProtectedShell({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserMe>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    if (USE_TEAM) {
      const signOut = () => setUser(undefined);
      window.addEventListener("siapeudr:signed-out", signOut);
      return () => { window.removeEventListener("siapeudr:signed-out", signOut); };
    }
    getMe().then((person) => validateSession(person, IS_SYNTHETIC))
      .then((person) => { if (live) setUser(person); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [attempt]);

  return (
    <div className="g-shell">
      <a className="g-skip" href="#utama">Langsung ke isi</a>
      {user && <Suspense fallback={<div className="g-head" />}><Header user={user} /></Suspense>}
      <main className="g-width g-main" id="utama">
        {user ? (
          <Suspense fallback={<p role="status">Memuat halaman…</p>}>
            <AuthorizedContent user={user}>{children}</AuthorizedContent>
          </Suspense>
        ) : USE_TEAM ? <TeamLogin onReady={setUser} /> : failed ? (
          <section className="g-panel g-empty" role="alert">
            <h1>Profil koperasi belum terverifikasi</h1>
            <p>Periksa koneksi, alamat API, dan mode data SiapEUDR.</p>
            <button className="g-btn g-primary" onClick={() => {
              setFailed(false);
              retry((value) => value + 1);
            }}>Coba lagi</button>
          </section>
        ) : <p role="status">Memeriksa akses koperasi…</p>}
      </main>
    </div>
  );
}

function ShellRouter({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (path.startsWith("/respons/")) {
    return <PublicFarmerShell>{children}</PublicFarmerShell>;
  }
  return <ProtectedShell>{children}</ProtectedShell>;
}

export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="g-shell"><main className="g-width g-main"><p role="status">Memeriksa akses…</p></main></div>}>
      <ShellRouter>{children}</ShellRouter>
    </Suspense>
  );
}
