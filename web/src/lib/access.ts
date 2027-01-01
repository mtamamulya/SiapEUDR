import type { Role, UserMe } from "./types";

export function validateSession(user: UserMe, synthetic: boolean) {
  if (!user || typeof user.id !== "string" || !user.id.trim() ||
      typeof user.name !== "string" || !user.name.trim() ||
      typeof user.cooperative_name !== "string" || !user.cooperative_name.trim() ||
      !["MANAGER", "FIELD"].includes(user.role) || user.is_demo !== synthetic) {
    throw new Error("Identitas, peran atau mode data tidak sesuai.");
  }
  return user;
}

// Only controls mounting of views. Every API operation still needs server-side authorization.
export function canOpen(role: Role, path: string) {
  return role === "MANAGER" || (role === "FIELD" && path === "/tugas");
}
