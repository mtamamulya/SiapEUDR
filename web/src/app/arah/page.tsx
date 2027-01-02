import Link from "next/link";
export default function Arah() {
  return (
    <main style={{ padding: "48px 24px", maxWidth: 560, margin: "auto", fontSize: 18, lineHeight: 2 }}>
      <h1 style={{ fontSize: 28, fontWeight: 700 }}>Pilih arah dashboard</h1>
      <p>Masuk ke demo dulu, lalu buka salah satu.</p>
      <ol>
        <li><Link href="/arah/kerawang" style={{ textDecoration: "underline" }}>Kerawang</Link></li>
        <li><Link href="/arah/peta" style={{ textDecoration: "underline" }}>Peta kebun</Link></li>
        <li><Link href="/arah/muatan" style={{ textDecoration: "underline" }}>Muatan kontainer</Link></li>
      </ol>
    </main>
  );
}
