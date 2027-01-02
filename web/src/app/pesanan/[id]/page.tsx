"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "@/components/AppShell";
import OrderDetail from "@/components/OrderDetail";
import { Loading } from "@/components/workspace/Common";

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const user = useSession();
  const orderId = typeof params?.id === "string" ? params.id : "";

  if (!user) return <Loading label="Memeriksa akses pesanan" />;
  if (user.role !== "MANAGER") {
    return (
      <section className="g-panel g-empty" role="alert">
        <h1>Halaman khusus pengurus</h1>
        <Link href="/tugas" className="g-btn g-primary">Buka tugas saya</Link>
      </section>
    );
  }
  return <OrderDetail key={orderId} orderId={orderId} />;
}
