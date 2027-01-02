import { DEMO_APPROVALS, DEMO_LOTS, DEMO_STOCK_SUMMARY, listDemoOrders } from "./demo-fixture";
import { initialDemo, type TaskState } from "./task-demo";

// Isolated to one browser session. Never cache task data in a server module.
let current: TaskState | undefined;
export function readDemo(): TaskState {
  if (typeof window === "undefined" || process.env.NEXT_PUBLIC_DEMO_MODE !== "true" ||
      process.env.NEXT_PUBLIC_SYNTHETIC_LAB === "true" || process.env.NEXT_PUBLIC_TEAM_API === "true") {
    throw new Error("Gunakan mode demo lokal.");
  }
  const approval = DEMO_APPROVALS.find((a) => a.active && a.gate === "G1");
  const order = listDemoOrders().find((o) => o.id === approval?.order_id);
  if (!approval || !order) throw new Error("Skenario G1 tidak tersedia.");
  return current ??= initialDemo(order, approval, DEMO_LOTS, DEMO_STOCK_SUMMARY);
}

export function saveDemo(state?: TaskState): TaskState {
  if (typeof window === "undefined" || process.env.NEXT_PUBLIC_DEMO_MODE !== "true" ||
      process.env.NEXT_PUBLIC_SYNTHETIC_LAB === "true" || process.env.NEXT_PUBLIC_TEAM_API === "true") {
    throw new Error("Gunakan mode demo lokal.");
  }
  current = state;
  const result = readDemo();
  window.dispatchEvent?.(new Event("siapeudr:demo"));
  return result;
}
