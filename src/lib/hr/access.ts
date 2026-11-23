import { notFound } from "next/navigation";
import type { SessionUser } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/rbac";

export function assertPageAccess(user: SessionUser, keys: string[]): void {
  if (!hasAnyPermission(user, keys)) notFound();
}

export function canDo(user: SessionUser, key: string): boolean {
  return hasPermission(user, key);
}
