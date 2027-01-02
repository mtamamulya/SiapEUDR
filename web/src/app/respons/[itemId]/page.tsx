import { Suspense } from "react";
import FarmerResponse from "@/components/FarmerResponse";
import { Loading } from "@/components/workspace/Common";

export default function ResponsPetaniPage() {
  return (
    <Suspense fallback={<Loading label="Memuat tautan kasus" />}>
      <FarmerResponse />
    </Suspense>
  );
}
