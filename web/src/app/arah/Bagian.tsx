import Link from "next/link";
import { MENU } from "./data";

export function Menu({ className }: { className: string }) {
  return (
    <nav className={className} aria-label="Menu utama">
      {MENU.map(([href, nama], i) => <Link key={href} href={href} aria-current={i === 0 ? "page" : undefined}>{nama}</Link>)}
    </nav>
  );
}
export function Tunggu({ gagal }: { gagal: boolean }) {
  return gagal
    ? <p role="alert" style={{ padding: 32 }}>Data belum dapat dimuat. <Link href="/masuk" style={{ textDecoration: "underline" }}>Masuk ke demo</Link> lalu buka lagi halaman ini.</p>
    : <p role="status" style={{ padding: 32 }}>Memuat data…</p>;
}
