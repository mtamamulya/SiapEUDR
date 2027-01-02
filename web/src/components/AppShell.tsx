"use client";

import { createContext, useContext, useEffect, useRef, useState, Suspense, type ReactNode } from "react";
import Link from "next/link";
import { HALAMAN } from "@/components/workspace/muatan";
import { warm } from "@/components/workspace/Common";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Bell,
  ChevronDown,
  CircleUserRound,
  ClipboardCheck,
  FlaskConical,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Map as PlotMap,
  Package,
  RefreshCw,
  Sparkles,
  X,
} from "@/components/ikon";
import { getMe, IS_SYNTHETIC, USE_TEAM, getActiveApprovals } from "@/lib/api";
import { keluar, ulangSimulasi } from "@/lib/api/akun";
import { TeamLogin, SignOut } from "./TeamSession";
import { Laman } from "./Laman";
import { AGENT_LAB, LOCAL_LAB, ONLINE_LAB } from "@/lib/api/http-client";
import { canOpen, validateSession } from "@/lib/access";
import { ApiError, type UserMe, type Approval } from "@/lib/types";
import { formatDateId } from "@/lib/format";

const routes = [
  { href: "/ringkasan", icon: LayoutDashboard, title: "Ringkasan" },
  { href: "/stok", icon: PlotMap, title: "Stok & kebun" },
  { href: "/pesanan", icon: Package, title: "Pesanan" },
  { href: "/tugas", icon: ClipboardCheck, title: "Tugas" },
  ...(AGENT_LAB ? [{ href: "/agen", icon: Sparkles, title: "Asisten AI" }] : []),
];
const place = (path: string) =>
  routes.findIndex(({ href }) => path === href || path.startsWith(href + "/") || (href === "/stok" && path.startsWith("/kebun/")));

const Session = createContext<UserMe | null>(null);
export const useSession = () => useContext(Session);

/** Menutup sesi di server lalu memuat halaman dari awal agar tidak ada data yang tertinggal di memori. */
function AccountMenu({ user, close }: { user: UserMe; close: () => void }) {
  const [busy, setBusy] = useState<"keluar" | "ulang">();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState("");
  async function act(kind: "keluar" | "ulang") {
    setBusy(kind);
    setError("");
    try {
      await (kind === "keluar" ? keluar() : ulangSimulasi());
      window.location.assign(kind === "keluar" ? "/" : "/ringkasan");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Belum berhasil. Coba lagi.");
      setBusy(undefined);
    }
  }
  return (
    <div className="k-menu">
      {!user.account && <div className="k-pintu">
        <Link className="g-btn g-primary" href="/masuk" transitionTypes={["mundur"]}>Masuk</Link>
        <Link className="g-btn" href="/masuk?mode=daftar" transitionTypes={["mundur"]}>Daftar</Link>
      </div>}
      <Link href="/akun" onClick={close}>
        <CircleUserRound size={20} /> {user.account ? "Profil dan kata sandi" : "Tentang sesi demo"}
      </Link>
      {sure ? (
        <div className="k-yakin">
          <p>Pesanan, bukti, dan keputusan yang sudah kamu buat di simulasi akan kembali ke awal.</p>
          <div>
            <button className="g-btn g-primary" disabled={Boolean(busy)} onClick={() => act("ulang")}>
              {busy === "ulang" ? "Mengulang…" : "Ya, ulang"}
            </button>
            <button className="g-btn" disabled={Boolean(busy)} onClick={() => setSure(false)}>Batal</button>
          </div>
        </div>
      ) : (
        <button disabled={Boolean(busy)} onClick={() => setSure(true)}><RefreshCw size={20} /> Ulang simulasi</button>
      )}
      <button disabled={Boolean(busy)} onClick={() => act("keluar")}>
        {busy === "keluar" ? <LoaderCircle className="a-spin" size={20} /> : <LogOut size={20} />}
        {user.account ? "Keluar" : "Keluar dari demo"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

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
  useEffect(() => {
    if (user.role !== "MANAGER" || USE_TEAM) return;
    let timer: ReturnType<typeof setTimeout>;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { void warm(HALAMAN); }, 1200);
    };
    later();
    window.addEventListener("siapeudr:changed", later);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("siapeudr:changed", later);
    };
  }, [user]);
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
  const at = place(path);
  return (
    <header className={AGENT_LAB ? "g-head a-lab" : "g-head"}>
      <div className="g-width g-bar">
        <Link href={user.role === "FIELD" ? "/tugas" : "/ringkasan"} className="g-brand" aria-label="SiapEUDR, halaman ringkasan">
          <Image src="/assets/gayo/mark.svg" width={35} height={35} alt="" priority />
          <span>
            Siap<span>EUDR</span>
          </span>
        </Link>
        <nav className="g-nav" aria-label="Menu utama">
          {routes.map(({ href, icon: Icon, title }, index) => (user.role !== "FIELD" || href === "/tugas") && (
            <Link
              key={href}
              href={href}
              aria-current={at === index ? "page" : undefined}
              transitionTypes={at === index ? undefined : [index > at ? "maju" : "mundur"]}
              onClick={() => setOpen(null)}
            >
              <Icon aria-hidden size={22} />
              {title}
              {at === index && <i className="g-tanda" aria-hidden />}
            </Link>
          ))}
        </nav>
        <div ref={controls} className="g-account">
          {IS_SYNTHETIC && (
            <span className="g-demo">
              <FlaskConical size={17} aria-hidden />
              {LOCAL_LAB ? "Lab sintetis · baca" : "Data simulasi"}
            </span>
          )}
          {user.role === "MANAGER" && (
            <button
              ref={inbox}
              className="g-icon g-bell"
              aria-label={"Pemberitahuan, " + alerts.length + " menunggu"}
              aria-expanded={open === "inbox"}
              onClick={() => setOpen(open === "inbox" ? null : "inbox")}
            >
              <Bell size={23} aria-hidden />
              {alerts.length > 0 && <i>{alerts.length}</i>}
            </button>
          )}
          <button
            ref={profile}
            className="g-profile"
            aria-label={"Akun " + user.name}
            aria-expanded={open === "profile"}
            onClick={() => setOpen(open === "profile" ? null : "profile")}
          >
            <span>{initials || <CircleUserRound size={20} />}</span>
            <ChevronDown aria-hidden size={14} />
          </button>
          <section className="g-pop" aria-label="Akun" data-open={open === "profile"} inert={open !== "profile"}>
            <div className="k-orang">
              <span aria-hidden><CircleUserRound size={34} /></span>
              <div>
                <strong>{user.name}</strong>
                <small>{user.account ? "@" + user.username : user.role === "FIELD" ? "Petugas lapangan" : "Pengurus"}</small>
              </div>
            </div>
            <p>{user.cooperative_name}</p>
            {ONLINE_LAB && <AccountMenu user={user} close={() => setOpen(null)} />}
            {USE_TEAM && <SignOut />}
          </section>
          <section className="g-pop" aria-label="Pemberitahuan" data-open={open === "inbox"} inert={open !== "inbox"}>
            <div className="g-flex">
              <strong>Pemberitahuan</strong>
              <button className="g-icon" aria-label="Tutup" onClick={() => setOpen(null)}>
                <X size={17} />
              </button>
            </div>
            {noticeError ? (
              <button className="g-btn" onClick={() => reload((v) => v + 1)}>
                Coba muat ulang
              </button>
            ) : alerts.length ? (
              alerts.map((a) => (
                <Link
                  key={a.id}
                  href={
                    AGENT_LAB ? "/agen" : "/ringkasan?order=" + encodeURIComponent(a.order_id) + "&review=" + encodeURIComponent(a.id)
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
  return <Session.Provider value={user}><Laman>{children}</Laman></Session.Provider>;
}

/** Kerangka dengan ukuran yang sama seperti halaman jadi, supaya isi tidak melompat saat sesi selesai diperiksa. */
function Skeleton() {
  return (
    <>
      <div className="g-head">
        <div className="g-width g-bar">
          <span className="g-brand">
            <Image src="/assets/gayo/mark.svg" width={35} height={35} alt="" priority />
            <span>Siap<span>EUDR</span></span>
          </span>
        </div>
      </div>
      <div className="g-width g-main g-loader" role="status">
        <span className="sr-only">Memeriksa sesi</span>
        <div /><div /><div />
      </div>
    </>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserMe>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const router = useRouter();
  useEffect(() => {
    let live = true;
    if (USE_TEAM) {
      const signOut = () => setUser(undefined);
      window.addEventListener("siapeudr:signed-out", signOut);
      return () => { window.removeEventListener("siapeudr:signed-out", signOut); };
    }
    const edited = (e: Event) => setUser((e as CustomEvent<UserMe>).detail);
    window.addEventListener("siapeudr:profile", edited);
    getMe().then((person) => validateSession(person, IS_SYNTHETIC))
      .then((person) => { if (live) setUser(person); })
      .catch((e) => {
        if (!live) return;
        if (ONLINE_LAB && e instanceof ApiError && e.status === 401) {
          router.replace("/masuk?lanjut=" + encodeURIComponent(window.location.pathname + window.location.search));
        } else setFailed(true);
      });
    return () => {
      live = false;
      window.removeEventListener("siapeudr:profile", edited);
    };
  }, [attempt, router]);

  if (!user && !USE_TEAM && !failed) return <div className="g-shell"><Skeleton /></div>;
  return (
    <div className="g-shell">
      <a className="g-skip" href="#utama">Langsung ke isi</a>
      {user && <Suspense fallback={<div className="g-head" />}><Header user={user} /></Suspense>}
      <main className="g-width g-main" id="utama">
        {user ? (
          <Suspense fallback={<p role="status">Memuat halaman…</p>}>
            <AuthorizedContent user={user}>{children}</AuthorizedContent>
          </Suspense>
        ) : USE_TEAM ? <TeamLogin onReady={setUser} /> : (
          <section className="g-panel g-empty" role="alert">
            <h1>Profil koperasi belum terverifikasi</h1>
            <p>Periksa koneksi, lalu coba lagi.</p>
            <button className="g-btn g-primary" onClick={() => {
              setFailed(false);
              retry((value) => value + 1);
            }}>Coba lagi</button>
          </section>
        )}
      </main>
    </div>
  );
}
