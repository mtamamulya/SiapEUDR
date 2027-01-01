import { Suspense } from "react";
import StokClient from "@/components/StokClient";
import { Loading } from "@/components/workspace/Common";
export default function Stock() {
  return (
    <Suspense fallback={<Loading />}>
      <StokClient />
    </Suspense>
  );
}
