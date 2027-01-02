"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, Suspense, type ReactNode } from "react";
import Link from "next/link";
import { HALAMAN } from "@/components/workspace/muatan";
import { warm } from "@/components/workspace/Common";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Check,
  ChevronDown,
  CircleUserRound,
  ClipboardCheck,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Map as PlotMap,
  Package,
  RefreshCw,
  Sparkles,
  X,
} from "@/components/ikon";
import { readAgent, type Snapshot } from "@/lib/api/agent";
import { hasil, langkah, tahap } from "@/components/agent/aktivitas";
import { getMe, IS_SYNTHETIC, USE_TEAM, getActiveApprovals } from "@/lib/api";
import { keluar, ulangSimulasi } from "@/lib/api/akun";
import { TeamLogin, SignOut } from "./TeamSession";
import { Laman } from "./Laman";
import { AGENT_LAB, LOCAL_LAB, ONLINE_LAB } from "@/lib/api/http-client";
import { canOpen, validateSession } from "@/lib/access";
import { ApiError, type UserMe, type Approval } from "@/lib/types";
import { formatDateId } from "@/lib/format";
import { bacaCatatan, kunci, simpanCatatan, tandai, type Catatan } from "@/lib/pemberitahuan";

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

/** Isi lonceng: keputusan yang menunggu, lalu tiga langkah agen terakhir. */
function Kabar({ open, alerts, dibaca, baca, failed, retry, close }: {
  open: boolean; alerts: Approval[]; dibaca: string[]; baca: (a: Approval) => void; failed: boolean; retry: () => void; close: () => void;
}) {
  const [agen, setAgen] = useState<Snapshot>();
  useEffect(() => {
    if (!open || !AGENT_LAB) return;
    let live = true;
    readAgent().then((data) => { if (live) setAgen(data); }).catch(() => undefined);
    return () => { live = false; };
  }, [open, alerts]);
  return <>
    {failed ? <button className="g-btn" onClick={retry}>Coba muat ulang</button>
      : alerts.length ? alerts.map((a) => {
        const sudah = dibaca.includes(kunci(a));
        return <Link key={kunci(a)} className="k-perlu" data-dibaca={sudah} onClick={() => { baca(a); close(); }}
          href={AGENT_LAB ? "/agen" : "/ringkasan?order=" + encodeURIComponent(a.order_id) + "&review=" + encodeURIComponent(a.id)}>
          <b aria-hidden>{/^G\d$/.test(a.gate) ? a.gate : "!"}</b>
          <span><strong>{a.summary.replace(/^Simulasi · /, "")}</strong><small>Menunggu keputusanmu. Tenggat {formatDateId(a.due_on).replaceAll(" ", "\u00a0")}.</small>
            <em>{sudah ? <><Check size={14} /> Sudah dibaca</> : "Belum dibaca"}</em></span>
        </Link>;
      })
      : <p>Tidak ada keputusan yang menunggu{agen ? ". Status pesanan: " + tahap(agen).toLowerCase() : ""}.</p>}
    {agen && agen.events.length > 0 && <div className="k-langkah">
      <h3>Langkah agen terakhir</h3>
      <ol>{agen.events.slice(-3).reverse().map((e) => <li key={e.seq}><strong>{langkah(e)[0]}</strong><small>{hasil(e)}</small></li>)}</ol>
      <Link className="k-semua" href="/agen#aktivitas" onClick={close}>Lihat semua aktivitas</Link>
    </div>}
  </>;
}

function Header({ user }: { user: UserMe }) {
  const path = usePathname();
  const [alerts, setAlerts] = useState<Approval[]>([]);
  const [loadProfile, reload] = useState(0);
  const [noticeError, setNoticeError] = useState(false);
  const [catatan, setCatatan] = useState<Catatan>(() => bacaCatatan(user.id));
  const [open, setOpen] = useState<"profile" | "inbox" | "data" | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  const inbox = useRef<HTMLButtonElement>(null);
  const profile = useRef<HTMLButtonElement>(null);
  const about = useRef<HTMLButtonElement>(null);
  // Dibaca ulang sebelum ditulis supaya tab lain yang terbuka tidak saling menimpa.
  const catat = useCallback((jenis: keyof Catatan, daftar: Approval[]) => {
    setCatatan((lama) => {
      const simpanan = bacaCatatan(user.id);
      const baru = tandai({ dilihat: [...simpanan.dilihat, ...lama.dilihat], dibaca: [...simpanan.dibaca, ...lama.dibaca] }, jenis, daftar);
      simpanCatatan(user.id, baru);
      return baru;
    });
  }, [user.id]);
  useEffect(() => {
    const samakan = () => setCatatan(bacaCatatan(user.id));
    window.addEventListener("storage", samakan);
    return () => window.removeEventListener("storage", samakan);
  }, [user.id]);
  useEffect(() => {
    let live = true;
    if (user.role !== "MANAGER") return;
    function refresh() {
      getActiveApprovals().then((list) => {
        if (live) {
          const aktif = list.filter((a) => a.active);
          setAlerts(aktif);
          if (inbox.current?.getAttribute("aria-expanded") === "true") catat("dilihat", aktif);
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
  }, [loadProfile, user, path, catat]);
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (!controls.current?.contains(e.target as Node)) setOpen(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        (open === "inbox" ? inbox : open === "data" ? about : profile).current?.focus();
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
  const baru = alerts.filter((a) => !catatan.dilihat.includes(kunci(a))).length;
  const belum = alerts.some((a) => !catatan.dibaca.includes(kunci(a)));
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
              <Icon aria-hidden size={22} weight={at === index ? "fill" : "bold"} />
              {title}
              {at === index && <i className="g-tanda" aria-hidden />}
            </Link>
          ))}
        </nav>
        <div ref={controls} className="g-account">
          {IS_SYNTHETIC && (
            <button ref={about} className="g-demo" aria-expanded={open === "data"} onClick={() => setOpen(open === "data" ? null : "data")}>
              {LOCAL_LAB ? "Lab sintetis · baca" : "Data simulasi"}
            </button>
          )}
          {user.role === "MANAGER" && (
            <button
              ref={inbox}
              className="g-icon g-bell"
              aria-label={"Pemberitahuan, " + baru + " baru, " + alerts.length + " menunggu keputusan"}
              aria-expanded={open === "inbox"}
              onClick={() => {
                if (open !== "inbox") catat("dilihat", alerts);
                setOpen(open === "inbox" ? null : "inbox");
              }}
            >
              <Bell size={24} aria-hidden />
              {baru > 0 && <b aria-hidden>{baru}</b>}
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
          {IS_SYNTHETIC && <section className="g-pop k-data" aria-label="Tentang data simulasi" data-open={open === "data"} inert={open !== "data"}>
            <strong>Semua data di sini contoh</strong>
            <p>Pesanan, lot, petani, dan kebun dibuat untuk demo. Keputusanmu hanya mengubah simulasi milikmu sendiri, dan tidak ada pesan yang dikirim ke petani.</p>
          </section>}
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
              {belum && <button className="k-tandai" onClick={() => catat("dibaca", alerts)}>Tandai semua dibaca</button>}
              <button className="g-icon" aria-label="Tutup" onClick={() => setOpen(null)}>
                <X size={17} />
              </button>
            </div>
            <Kabar open={open === "inbox"} alerts={alerts} dibaca={catatan.dibaca} baca={(a) => catat("dibaca", [a])} failed={noticeError} retry={() => reload((v) => v + 1)} close={() => setOpen(null)} />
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
      {user && <Suspense fallback={<div className="g-head" />}><Header key={user.id} user={user} /></Suspense>}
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
