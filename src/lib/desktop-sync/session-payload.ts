import type { SessionUser } from "@/lib/auth/session";

/**
 * Projection of the authenticated session returned to the desktop client so
 * it can cache identity and permissions for offline operation.
 *
 * It deliberately contains no credential material: no password hash, no JWT,
 * no session token, no device secrets.
 */
export type DesktopSessionProjection = {
  user: {
    id: string;
    email: string;
    fullName: string;
    locale: "EN" | "SW";
    status: "ACTIVE" | "INVITED" | "SUSPENDED";
    roles: string[];
    permissions: string[];
    departmentCode: string | null;
    employeeId: string | null;
  };
  session: {
    expiresAt: string;
  };
  serverTime: string;
};

export function buildDesktopSessionPayload(
  user: SessionUser,
  expiresAt: Date,
  now: Date = new Date(),
): DesktopSessionProjection {
  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      locale: user.locale,
      status: user.status,
      roles: Array.from(new Set(user.roles.map((role) => role.key))).sort(),
      permissions: Array.from(new Set(user.permissions)).sort(),
      departmentCode: user.department?.code ?? user.employee?.department.code ?? null,
      employeeId: user.employee?.id ?? null,
    },
    session: {
      expiresAt: expiresAt.toISOString(),
    },
    serverTime: now.toISOString(),
  };
}
