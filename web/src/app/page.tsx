import { Suspense } from "react";
import Overview, { OverviewLoading } from "@/components/overview/Overview";

export default function RingkasanPage() {
  return (
    <Suspense fallback={<OverviewLoading />}>
      <Overview />
    </Suspense>
  );
}
