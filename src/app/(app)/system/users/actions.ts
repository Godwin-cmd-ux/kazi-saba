"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import type { Dictionary } from "@/i18n";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac";
import { recordAudit } from "@/lib/audit";
import { getDictionary } from "@/lib/locale";
import { employeeNumber } from "@/lib/hr/format";
import type { AdminActionState } from "@/lib/system/form-state";
import {
  SUPER_ADMIN_ROLE_KEY,
  hasSuperAdminRole,
  isAssignableRoleKey,
  violatesSuperAdminExclusivity,
} from "@/lib/roles";

const STATUSES = ["ACTIVE", "INVITED", "SUSPENDED"] as const;

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

const optional = (value: string) => (value.length > 0 ? value : undefined);

function denied(t: Dictionary): AdminActionState {
  return { status: "error", message: t.system.users.errors.denied };
}

function failure(message: string, fieldErrors?: AdminActionState["fieldErrors"]): AdminActionState {
  return { status: "error", message, fieldErrors };
}

function fromZod(error: z.ZodError): AdminActionState {
  return { status: "error", fieldErrors: error.flatten().fieldErrors };
}

async function auditIp(): Promise<string | null> {
  return clientInfoFromHeaders(await headers()).ipAddress ?? null;
}

type ResolvedRole = { id: string; key: string; name: string };

async function resolveRoles(formData: FormData, t: Dictionary) {
  const ids = [...new Set(formData.getAll("roleIds").map(String).filter(Boolean))];
  if (ids.length === 0) {
    return { error: failure(t.system.users.errors.noRoles) as AdminActionState };
  }
  const roles: ResolvedRole[] = await prisma.role.findMany({
    where: { id: { in: ids } },
    select: { id: true, key: true, name: true },
  });
  if (roles.length !== ids.length || roles.some((role) => !isAssignableRoleKey(role.key))) {
    return { error: failure(t.system.users.errors.invalid) as AdminActionState };
  }
  if (violatesSuperAdminExclusivity(roles.map((role) => role.key))) {
    return {
      error: failure(t.system.users.errors.superAdminExclusive) as AdminActionState,
    };
  }
  return { roles };
}

function revalidateUsers(id?: string) {
  revalidatePath("/system/users");
  revalidatePath("/dashboard");
  if (id) revalidatePath(`/system/users/${id}`);
}

class LastSuperAdminError extends Error {}

export async function createUserAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  if (!hasPermission(user, "users.manage")) return denied(t);
  const u = t.system.users;

  const schema = z.object({
    employeeId: z.string().min(1, u.errors.invalid),
    email: z.string().trim().toLowerCase().email(u.errors.invalid).max(160),
    password: z.string().min(8, u.errors.weakPassword).max(72),
    confirmPassword: z.string(),
  });
  const parsed = schema.safeParse({
    employeeId: text(formData, "employeeId"),
    email: text(formData, "email"),
    password: text(formData, "password"),
    confirmPassword: text(formData, "confirmPassword"),
  });
  if (!parsed.success) return fromZod(parsed.error);
  if (parsed.data.password !== parsed.data.confirmPassword) {
    return failure(u.passwordMismatch, { confirmPassword: [u.passwordMismatch] });
  }

  const roles = await resolveRoles(formData, t);
  if ("error" in roles && roles.error) return roles.error;
  if (
    roles.roles.some((role) => role.key === SUPER_ADMIN_ROLE_KEY) &&
    !hasSuperAdminRole(user.roles.map((role) => role.key))
  ) {
    return failure(u.errors.superAdminDenied);
  }

  const employee = await prisma.employee.findUnique({
    where: { id: parsed.data.employeeId },
    include: { user: { select: { id: true } } },
  });
  if (!employee || employee.status !== "ACTIVE" || employee.user) {
    return failure(u.errors.employeeUnavailable, { employeeId: [u.errors.employeeUnavailable] });
  }

  const existing = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true },
  });
  if (existing) return failure(u.errors.emailTaken, { email: [u.errors.emailTaken] });

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  let createdId: string;
  try {
    const created = await prisma.user.create({
      data: {
        fullName: employee.fullName,
        email: parsed.data.email,
        phone: employee.phone,
        employeeNumber: employeeNumber(employee.seq),
        employeeId: employee.id,
        departmentId: employee.departmentId,
        positionId: employee.positionId,
        passwordHash,
        status: "ACTIVE",
        roles: { create: roles.roles.map((role) => ({ roleId: role.id })) },
      },
      select: { id: true },
    });
    createdId = created.id;
  } catch {
    return failure(u.errors.invalid);
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "system.user.create",
    module: "users",
    entityType: "User",
    entityId: createdId,
    description: `Created user account ${parsed.data.email} for employee ${employee.fullName} with role profiles ${roles.roles.map((role) => role.key).join(", ")}.`,
    newValue: {
      email: parsed.data.email,
      employeeId: employee.id,
      departmentId: employee.departmentId,
      roles: roles.roles.map((role) => role.key),
    },
    ipAddress: await auditIp(),
  });

  revalidateUsers(createdId);
  redirect(`/system/users/${createdId}?created=1`);
}

export async function updateUserAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  if (!hasPermission(user, "users.manage")) return denied(t);
  const u = t.system.users;

  const id = text(formData, "id");
  const target = await prisma.user.findUnique({
    where: { id },
    include: { roles: { select: { roleId: true, role: { select: { key: true } } } } },
  });
  if (!target) return failure(u.errors.notFound);

  const schema = z.object({
    fullName: z.string().trim().min(3, u.errors.invalid).max(120),
    email: z.string().trim().toLowerCase().email(u.errors.invalid).max(160),
    phone: z.string().trim().max(40).optional(),
    employeeNumber: z.string().trim().max(40).optional(),
    status: z.enum(STATUSES),
  });
  const parsed = schema.safeParse({
    fullName: text(formData, "fullName"),
    email: text(formData, "email"),
    phone: optional(text(formData, "phone")),
    employeeNumber: optional(text(formData, "employeeNumber")),
    status: text(formData, "status"),
  });
  if (!parsed.success) return fromZod(parsed.error);

  const roles = await resolveRoles(formData, t);
  if ("error" in roles && roles.error) return roles.error;

  const currentRoleIds = new Set(target.roles.map((role) => role.roleId));
  const nextRoleIds = new Set(roles.roles.map((role) => role.id));
  const currentRoleKeys = target.roles.map((role) => role.role.key);
  const nextRoleKeys = roles.roles.map((role) => role.key);
  const targetIsSuperAdmin = currentRoleKeys.includes(SUPER_ADMIN_ROLE_KEY);
  const nextIsSuperAdmin = nextRoleKeys.includes(SUPER_ADMIN_ROLE_KEY);
  const actorIsSuperAdmin = hasSuperAdminRole(user.roles.map((role) => role.key));

  if ((targetIsSuperAdmin || nextIsSuperAdmin) && !actorIsSuperAdmin) {
    return failure(u.errors.superAdminDenied);
  }

  const rolesChanged =
    currentRoleIds.size !== nextRoleIds.size ||
    [...currentRoleIds].some((roleId) => !nextRoleIds.has(roleId));

  if (target.id === user.id) {
    if (rolesChanged || parsed.data.status !== "ACTIVE") return failure(u.errors.self);
  }

  const emailOwner = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true },
  });
  if (emailOwner && emailOwner.id !== target.id) {
    return failure(u.errors.emailTaken, { email: [u.errors.emailTaken] });
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        if (
          targetIsSuperAdmin &&
          target.status === "ACTIVE" &&
          (!nextIsSuperAdmin || parsed.data.status !== "ACTIVE")
        ) {
          const activeSuperAdmins = await tx.user.count({
            where: {
              status: "ACTIVE",
              roles: { some: { role: { key: SUPER_ADMIN_ROLE_KEY } } },
            },
          });
          if (activeSuperAdmins <= 1) throw new LastSuperAdminError();
        }

        await tx.user.update({
          where: { id: target.id },
          data: {
            fullName: parsed.data.fullName,
            email: parsed.data.email,
            phone: parsed.data.phone ?? null,
            employeeNumber: parsed.data.employeeNumber ?? null,
            status: parsed.data.status,
          },
        });
        await tx.userRole.deleteMany({ where: { userId: target.id } });
        await tx.userRole.createMany({
          data: roles.roles.map((role) => ({ userId: target.id, roleId: role.id })),
          skipDuplicates: true,
        });
        if (parsed.data.status !== "ACTIVE") {
          await tx.session.updateMany({
            where: { userId: target.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (error instanceof LastSuperAdminError) return failure(u.errors.lastSuperAdmin);
    return failure(u.errors.invalid);
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "system.user.update",
    module: "users",
    entityType: "User",
    entityId: target.id,
    description: `Updated account ${parsed.data.email}${
      parsed.data.status !== target.status ? ` and set status ${parsed.data.status}` : ""
    }${rolesChanged ? " with role profile changes" : ""}.`,
    oldValue: {
      email: target.email,
      fullName: target.fullName,
      status: target.status,
      roles: currentRoleKeys,
    },
    newValue: {
      email: parsed.data.email,
      fullName: parsed.data.fullName,
      status: parsed.data.status,
      roles: nextRoleKeys,
    },
    ipAddress: await auditIp(),
  });

  revalidateUsers(target.id);
  // A save from the register's dialog returns to the register so the dialog
  // closes; the full editor page keeps its saved confirmation.
  redirect(
    text(formData, "modal") === "1"
      ? "/system/users?saved=1"
      : `/system/users/${target.id}?saved=1`,
  );
}

export async function resetPasswordAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  if (!hasPermission(user, "users.manage")) return denied(t);
  const u = t.system.users;

  const id = text(formData, "id");
  const password = text(formData, "password");
  const confirmPassword = text(formData, "confirmPassword");
  if (password.length < 8) {
    return failure(u.errors.weakPassword, { password: [u.errors.weakPassword] });
  }
  if (password !== confirmPassword) {
    return failure(u.passwordMismatch, { confirmPassword: [u.passwordMismatch] });
  }

  const target = await prisma.user.findUnique({
    where: { id },
    include: { roles: { select: { role: { select: { key: true } } } } },
  });
  if (!target) return failure(u.errors.notFound);
  if (
    target.roles.some(({ role }) => role.key === SUPER_ADMIN_ROLE_KEY) &&
    !hasSuperAdminRole(user.roles.map((role) => role.key))
  ) {
    return failure(u.errors.superAdminDenied);
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: target.id },
      data: { passwordHash: await bcrypt.hash(password, 10) },
    }),
    ...(target.id !== user.id
      ? [
          prisma.session.updateMany({
            where: { userId: target.id, revokedAt: null },
            data: { revokedAt: new Date() },
          }),
        ]
      : []),
  ]);

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "system.user.reset_password",
    module: "users",
    entityType: "User",
    entityId: target.id,
    description: `Reset the password for ${target.email}${
      target.id !== user.id ? " and revoked all sessions" : ""
    }.`,
    ipAddress: await auditIp(),
  });

  revalidateUsers(target.id);
  redirect(`/system/users/${target.id}?saved=reset`);
}
