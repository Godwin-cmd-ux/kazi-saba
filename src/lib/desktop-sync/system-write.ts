import { Prisma } from "@prisma/client";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac";
import {
  SUPER_ADMIN_ROLE_KEY,
  hasSuperAdminRole,
  isAssignableRoleKey,
  violatesSuperAdminExclusivity,
} from "@/lib/roles";
import { serializeRow } from "./models";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

/**
 * System administration writes from the desktop.
 *
 * These mirror the website's `/system/users` and `/system/roles` actions:
 * the same super-admin exclusivity, self-guard, last-super-administrator
 * protection, locked system role and membership checks. Passwords are never
 * accepted here — account creation and password resets stay on the website,
 * where bcrypt runs and the plaintext never reaches a device.
 */

const KEY_PATTERN = /^[a-z][a-z0-9_]{2,39}$/;
/** Same shape the website's zod `.email()` accepts. */
const EMAIL_PATTERN =
  /^[A-Za-z0-9_'+-]+(\.[A-Za-z0-9_'+-]+)*@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;
const LOCKED_ROLE_KEY = "super_admin";
const STATUSES = ["ACTIVE", "INVITED", "SUSPENDED"] as const;

function rejected(operation: DesktopOperation, code: string, error: string): DesktopOperationResult {
  return { id: operation.id, status: "rejected", error, code };
}

function applied(operation: DesktopOperation, record: Record<string, unknown> | null): DesktopOperationResult {
  return { id: operation.id, status: "applied", record };
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function optionalText(value: unknown, max: number): string | null {
  const trimmed = text(value, max);
  return trimmed.length > 0 ? trimmed : null;
}

function idList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = [...new Set(value.map((entry) => (typeof entry === "string" ? entry.trim() : "")).filter(Boolean))];
  if (ids.length === 0) return null;
  if (ids.some((id) => !/^[A-Za-z0-9_-]{8,64}$/.test(id))) return null;
  return ids;
}

async function readableUser(user: SessionUser, id: string): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition("User");
  if (!definition) return null;
  const row = await prisma.user.findUnique({ where: { id }, select: readableSelectFor(user, definition) });
  return row ? serializeRow("User", row as unknown as Record<string, unknown>) : null;
}

async function readableRole(user: SessionUser, id: string): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition("Role");
  if (!definition) return null;
  const row = await prisma.role.findUnique({ where: { id }, select: readableSelectFor(user, definition) });
  return row ? serializeRow("Role", row as unknown as Record<string, unknown>) : null;
}

class LastSuperAdminError extends Error {}

async function applyUserOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  if (!hasPermission(user, "users.manage")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage user accounts.");
  }
  if (operation.type !== "UPDATE") {
    return rejected(
      operation,
      "UNSUPPORTED_OPERATION",
      "Accounts are created and their passwords set on the website.",
    );
  }

  const payload = (operation.payload ?? {}) as Record<string, unknown>;
  const roleIds = idList(payload.roleIds);
  if (!roleIds) {
    return rejected(operation, "VALIDATION", "Select at least one role profile.");
  }

  const fullName = text(payload.fullName, 120);
  const email = text(payload.email, 160).toLowerCase();
  const status = text(payload.status, 16) as (typeof STATUSES)[number];
  if (fullName.length < 3) return rejected(operation, "VALIDATION", "Enter the account holder's full name.");
  if (!EMAIL_PATTERN.test(email)) return rejected(operation, "VALIDATION", "Enter a valid email address.");
  if (!STATUSES.includes(status)) return rejected(operation, "VALIDATION", "Choose a valid account status.");

  const target = await prisma.user.findUnique({
    where: { id: operation.recordId },
    include: { roles: { select: { roleId: true, role: { select: { key: true } } } } },
  });
  if (!target) return rejected(operation, "NOT_FOUND", "The account no longer exists.");

  const roles = await prisma.role.findMany({
    where: { id: { in: roleIds } },
    select: { id: true, key: true, name: true },
  });
  if (roles.length !== roleIds.length || roles.some((role) => !isAssignableRoleKey(role.key))) {
    return rejected(operation, "VALIDATION", "One of the selected role profiles is not assignable.");
  }
  if (violatesSuperAdminExclusivity(roles.map((role) => role.key))) {
    return rejected(
      operation,
      "VALIDATION",
      "Super Administrator cannot be combined with any other role profile.",
    );
  }

  const currentRoleIds = new Set(target.roles.map((entry) => entry.roleId));
  const nextRoleIds = new Set(roles.map((role) => role.id));
  const currentRoleKeys = target.roles.map((entry) => entry.role.key);
  const nextRoleKeys = roles.map((role) => role.key);
  const targetIsSuperAdmin = currentRoleKeys.includes(SUPER_ADMIN_ROLE_KEY);
  const nextIsSuperAdmin = nextRoleKeys.includes(SUPER_ADMIN_ROLE_KEY);
  const actorIsSuperAdmin = hasSuperAdminRole(user.roles.map((role) => role.key));

  if ((targetIsSuperAdmin || nextIsSuperAdmin) && !actorIsSuperAdmin) {
    return rejected(operation, "FORBIDDEN", "Only a Super Administrator can manage Super Administrator accounts.");
  }

  const rolesChanged =
    currentRoleIds.size !== nextRoleIds.size ||
    [...currentRoleIds].some((roleId) => !nextRoleIds.has(roleId));

  if (target.id === user.id && (rolesChanged || status !== "ACTIVE")) {
    return rejected(operation, "FORBIDDEN", "You cannot change your own roles or suspend your own account.");
  }

  const emailOwner = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (emailOwner && emailOwner.id !== target.id) {
    return rejected(operation, "UNIQUE_VIOLATION", "Another account already uses this email address.");
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        if (
          targetIsSuperAdmin &&
          target.status === "ACTIVE" &&
          (!nextIsSuperAdmin || status !== "ACTIVE")
        ) {
          const activeSuperAdmins = await tx.user.count({
            where: { status: "ACTIVE", roles: { some: { role: { key: SUPER_ADMIN_ROLE_KEY } } } },
          });
          if (activeSuperAdmins <= 1) throw new LastSuperAdminError();
        }

        await tx.user.update({
          where: { id: target.id },
          data: {
            fullName,
            email,
            phone: optionalText(payload.phone, 40),
            employeeNumber: optionalText(payload.employeeNumber, 40),
            status,
          },
        });
        await tx.userRole.deleteMany({ where: { userId: target.id } });
        await tx.userRole.createMany({
          data: roles.map((role) => ({ userId: target.id, roleId: role.id })),
          skipDuplicates: true,
        });
        if (status !== "ACTIVE") {
          await tx.session.updateMany({
            where: { userId: target.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (error instanceof LastSuperAdminError) {
      return rejected(operation, "VALIDATION", "At least one active Super Administrator must remain.");
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return rejected(operation, "UNIQUE_VIOLATION", "A unique value on this account is already in use.");
    }
    console.error("[desktop-sync] user update failed", error);
    return rejected(operation, "VALIDATION", "The account could not be updated.");
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "system.user.update",
    module: "users",
    entityType: "User",
    entityId: target.id,
    description: `Updated account ${email} from desktop synchronization${
      status !== target.status ? ` and set status ${status}` : ""
    }${rolesChanged ? " with role profile changes" : ""}.`,
    oldValue: { email: target.email, fullName: target.fullName, status: target.status, roles: currentRoleKeys },
    newValue: { email, fullName, status, roles: nextRoleKeys },
  });

  return applied(operation, await readableUser(user, target.id));
}

async function applyRoleOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  if (!hasPermission(user, "roles.manage")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage role profiles.");
  }
  const payload = (operation.payload ?? {}) as Record<string, unknown>;

  if (operation.type === "CREATE") {
    const key = text(payload.key, 40).toLowerCase();
    const name = text(payload.name, 120);
    const nameSw = text(payload.nameSw, 120);
    const description = optionalText(payload.description, 400);
    const permissionIds = idList(payload.permissionIds);
    if (!KEY_PATTERN.test(key)) {
      return rejected(operation, "VALIDATION", "Use a lowercase key of 3–40 letters, digits or underscores.");
    }
    if (name.length < 2 || nameSw.length < 2) {
      return rejected(operation, "VALIDATION", "Enter the role name in both languages.");
    }
    if (!permissionIds) return rejected(operation, "VALIDATION", "Select at least one permission.");

    const permissions = await prisma.permission.findMany({
      where: { id: { in: permissionIds } },
      select: { id: true, key: true },
    });
    if (permissions.length !== permissionIds.length) {
      return rejected(operation, "VALIDATION", "One of the selected permissions no longer exists.");
    }
    const existingKey = await prisma.role.findUnique({ where: { key }, select: { id: true } });
    if (existingKey) return rejected(operation, "UNIQUE_VIOLATION", "That role key is already in use.");
    const duplicateName = await prisma.role.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicateName) return rejected(operation, "UNIQUE_VIOLATION", "That role name is already in use.");

    const created = await prisma.role.create({
      data: {
        id: operation.recordId,
        key,
        name,
        nameSw,
        description,
        isSystem: false,
        permissions: { create: permissions.map((permission) => ({ permissionId: permission.id })) },
      },
      select: { id: true },
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "system.role.create",
      module: "roles",
      entityType: "Role",
      entityId: created.id,
      description: `Created role profile ${key} from desktop synchronization with ${permissions.length} permissions.`,
      newValue: { key, permissions: permissions.map((permission) => permission.key) },
    });

    return applied(operation, await readableRole(user, created.id));
  }

  if (operation.type === "DELETE") {
    const role = await prisma.role.findUnique({
      where: { id: operation.recordId },
      include: { _count: { select: { users: true } } },
    });
    if (!role) return applied(operation, null);
    if (role.isSystem || role.key === LOCKED_ROLE_KEY) {
      return rejected(operation, "FORBIDDEN", "System role profiles cannot be deleted.");
    }
    if (role._count.users > 0) {
      return rejected(operation, "FORBIDDEN", "Reassign this role's members before deleting it.");
    }
    await prisma.role.delete({ where: { id: role.id } });
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "system.role.delete",
      module: "roles",
      entityType: "Role",
      entityId: role.id,
      description: `Deleted role profile ${role.key} from desktop synchronization.`,
      oldValue: { key: role.key, name: role.name },
    });
    return applied(operation, null);
  }

  const role = await prisma.role.findUnique({
    where: { id: operation.recordId },
    include: { permissions: { include: { permission: { select: { key: true } } } } },
  });
  if (!role) return rejected(operation, "NOT_FOUND", "The role profile no longer exists.");
  if (role.key === LOCKED_ROLE_KEY) {
    return rejected(operation, "FORBIDDEN", "The Super Administrator role is locked.");
  }

  const name = text(payload.name, 120);
  const nameSw = text(payload.nameSw, 120);
  const description = optionalText(payload.description, 400);
  const permissionIds = idList(payload.permissionIds);
  if (name.length < 2 || nameSw.length < 2) {
    return rejected(operation, "VALIDATION", "Enter the role name in both languages.");
  }
  if (!permissionIds) return rejected(operation, "VALIDATION", "Select at least one permission.");

  const permissions = await prisma.permission.findMany({
    where: { id: { in: permissionIds } },
    select: { id: true, key: true },
  });
  if (permissions.length !== permissionIds.length) {
    return rejected(operation, "VALIDATION", "One of the selected permissions no longer exists.");
  }
  const nextKeys = new Set(permissions.map((permission) => permission.key));

  const holdsRole = await prisma.userRole.findUnique({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    select: { userId: true },
  });
  if (holdsRole && !nextKeys.has("roles.manage")) {
    const otherAdminRole = await prisma.userRole.findFirst({
      where: {
        userId: user.id,
        roleId: { not: role.id },
        role: { permissions: { some: { permission: { key: "roles.manage" } } } },
      },
      select: { roleId: true },
    });
    if (!otherAdminRole) {
      return rejected(operation, "FORBIDDEN", "This change would remove your own ability to manage roles.");
    }
  }

  const previousKeys = role.permissions.map((entry) => entry.permission.key);

  await prisma.$transaction([
    prisma.role.update({
      where: { id: role.id },
      data: { name, nameSw, description: description ?? null },
    }),
    prisma.rolePermission.deleteMany({ where: { roleId: role.id } }),
    prisma.rolePermission.createMany({
      data: permissions.map((permission) => ({ roleId: role.id, permissionId: permission.id })),
      skipDuplicates: true,
    }),
  ]);

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "system.role.update",
    module: "roles",
    entityType: "Role",
    entityId: role.id,
    description: `Updated role profile ${role.key} from desktop synchronization (${previousKeys.length} → ${nextKeys.size} permissions).`,
    oldValue: { permissions: previousKeys.sort() },
    newValue: { permissions: [...nextKeys].sort() },
  });

  return applied(operation, await readableRole(user, role.id));
}

/** One failed operation must not fail the whole batch, so errors map to a result. */
function failure(operation: DesktopOperation, error: unknown): DesktopOperationResult {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return rejected(operation, "UNIQUE_VIOLATION", "A unique value on this record is already in use.");
    }
    if (error.code === "P2025") {
      return rejected(operation, "NOT_FOUND", "The record no longer exists in the cloud database.");
    }
    if (error.code === "P2003") {
      return rejected(operation, "FOREIGN_KEY_VIOLATION", "A related record is missing or still in use.");
    }
  }
  console.error("[desktop-sync] system operation failed", error);
  return rejected(operation, "VALIDATION", "The server could not apply this change.");
}

export async function applySystemOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  try {
    return operation.resource === "User"
      ? await applyUserOperation(user, operation)
      : await applyRoleOperation(user, operation);
  } catch (error) {
    return failure(operation, error);
  }
}
