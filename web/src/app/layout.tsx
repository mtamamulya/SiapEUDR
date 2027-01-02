import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";
import "./gayo.css";
import "./workspace.css";
import "./agen.css";
import "./cukil.css";
import "./foto.css";
import "./gerak.css";

const instrument = localFont({
  src: "./instrument.woff2",
  weight: "400 700",
  variable: "--font-plus-jakarta-sans",
  display: "swap",
});
// Huruf stensil seperti cap pada karung goni ekspor.
const stensil = localFont({
  src: "./stensil.woff2",
  weight: "700 900",
  variable: "--font-stensil",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SiapEUDR · Kopi Gayo siap ekspor",
  description: "Agen AI untuk pengurus koperasi kopi Gayo: memeriksa stok, bukti asal dan peta kebun sebelum pesanan dikirim ke Uni Eropa.",
  icons: { icon: "/assets/gayo/mark.svg" },
};
export const viewport: Viewport = { themeColor: "#06372f" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className={instrument.variable + " " + stensil.variable}>
      <body className={instrument.className}>{children}</body>
    </html>
  );
}
