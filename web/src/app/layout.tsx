import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import AppShell from "@/components/AppShell";
import "./globals.css";
import "./gayo.css";
import "./workspace.css";
import "./agen.css";

const instrument = localFont({
  src: "./instrument.woff2",
  weight: "400 700",
  variable: "--font-plus-jakarta-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SiapEUDR · Koperasi Arabika Gayo",
  description: "Pantau stok, bukti asal dan kesiapan pesanan kopi koperasi.",
  icons: { icon: "/assets/gayo/mark.svg" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className={instrument.variable}>
      <body className={instrument.className}>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
