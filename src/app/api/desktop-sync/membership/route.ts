import { prisma } from "@/lib/db";
import { authenticateDesktopRequest, noStoreHeaders } from "@/lib/desktop-sync/auth";
import { isSuperAdmin } from "@/lib/desktop-sync/resources";
import { hasPermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Role membership for the desktop administration screens.
 *
 * GET /api/desktop-sync/membership → { userRoles: [{ userId, roleId }],
 *                                     rolePermissions: [{ roleId, permissionId }] }
 *
 * `UserRole` has a composite primary key and therefore no `id`, so it cannot
 * travel through the generic snapshot protocol. This narrow read-only feed
 * carries the same rows for users who may manage accounts, so the desktop can
 * show and edit role assignments without inventing ids for the join table.
 */
export async function GET(request: Request): Promise<Response> {
  const user = await authenticateDesktopRequest(request);
  if (!user) {
    return Response.json({ error: "unauthenticated" }, { status: 401, headers: noStoreHeaders() });
  }
  if (
    !isSuperAdmin(user) &&
    !hasPermission(user, "users.manage") &&
    !hasPermission(user, "roles.manage")
  ) {
    return Response.json({ error: "forbidden" }, { status: 403, headers: noStoreHeaders() });
  }

  const [userRoles, rolePermissions] = await Promise.all([
    prisma.userRole.findMany({
      select: { userId: true, roleId: true },
      orderBy: [{ userId: "asc" }, { roleId: "asc" }],
    }),
    prisma.rolePermission.findMany({
      select: { roleId: true, permissionId: true },
      orderBy: [{ roleId: "asc" }, { permissionId: "asc" }],
    }),
  ]);

  return Response.json(
    { userRoles, rolePermissions, serverTime: new Date().toISOString() },
    { headers: noStoreHeaders() },
  );
}
