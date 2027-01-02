import type { ReactNode } from "react";
import { Laman } from "@/components/Laman";

export default function PublikLayout({ children }: { children: ReactNode }) {
  return <Laman>{children}</Laman>;
}
