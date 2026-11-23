"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { z } from "zod";
import type { Dictionary } from "@/i18n";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac";
import { recordAudit } from "@/lib/audit";
import { getDictionary } from "@/lib/locale";
import type { AdminActionState } from "@/lib/system/form-state";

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

async function resolveRoles(formData: FormData, t: Dictionary) {
  const ids = [...new Set(formData.getAll("roleIds").map(String).filter(Boolean))];
  if (ids.length === 0) return { error: failure(t.system.users.errors.noRoles) as AdminActionState };
  const roles = await prisma.role.findMany({
    where: { id: { in: ids } },
    select: { id: true, key: true, name: true },
  });
  if (roles.length !== ids.length) {
    return { error: failure(t.system.users.errors.invalid) as AdminActionState };
  }
  return { roles };
}

function revalidateUsers(id?: string) {
  revalidatePath("/system/users");
  revalidatePath("/dashboard");
  if (id) revalidatePath(`/system/users/${id}`);
}

export async function createUserAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  if (!hasPermission(user, "users.manage")) return denied(t);
  const u = t.system.users;

  const schema = z.object({
    fullName: z.string().trim().min(3, u.errors.invalid).max(120),
    email: z.string().trim().toLowerCase().email(u.errors.invalid).max(160),
    phone: z.string().trim().max(40).optional(),
    employeeNumber: z.string().trim().max(40).optional(),
    password: z.string().min(8, u.errors.weakPassword).max(72),
    confirmPassword: z.string(),
  });
  const parsed = schema.safeParse({
    fullName: text(formData, "fullName"),
    email: text(formData, "email"),
    phone: optional(text(formData, "phone")),
    employeeNumber: optional(text(formData, "employeeNumber")),
    password: text(formData, "password"),
    confirmPassword: text(formData, "confirmPassword"),
  });
  if (!parsed.success) return fromZod(parsed.error);
  if (parsed.data.password !== parsed.data.confirmPassword) {
    return failure(u.passwordMismatch, { confirmPassword: [u.passwordMismatch] });
  }

  const roles = await resolveRoles(formData, t);
  if ("error" in roles && roles.error) return roles.error;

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
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        phone: parsed.data.phone,
        employeeNumber: parsed.data.employeeNumber,
        passwordHash,
        status: "ACTIVE",
        roles: { create: roles.roles.map((role) => ({ roleId: role.id })) },
      },
      select: { id: true },
    });
    createdId = created.id;
  } catch {
    return failure(u.errors.emailTaken, { email: [u.errors.emailTaken] });
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "system.user.create",
    module: "users",
    entityType: "User",
    entityId: createdId,
    description: `Created user account ${parsed.data.email} with role profiles ${roles.roles.map((role) => role.key).join(", ")}.`,
    newValue: {
      email: parsed.data.email,
      fullName: parsed.data.fullName,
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
    include: { roles: { select: { roleId: true } } },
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

  const previousRoleKeys = await prisma.role.findMany({
    where: { id: { in: [...currentRoleIds] } },
    select: { key: true },
  });

  try {
    await prisma.$transaction([
      prisma.user.update({
        where: { id: target.id },
        data: {
          fullName: parsed.data.fullName,
          email: parsed.data.email,
          phone: parsed.data.phone ?? null,
          employeeNumber: parsed.data.employeeNumber ?? null,
          status: parsed.data.status,
        },
      }),
      prisma.userRole.deleteMany({
        where: { userId: target.id, roleId: { notIn: [...nextRoleIds] } },
      }),
      prisma.userRole.createMany({
        data: [...nextRoleIds]
          .filter((roleId) => !currentRoleIds.has(roleId))
          .map((roleId) => ({ userId: target.id, roleId })),
        skipDuplicates: true,
      }),
      ...(parsed.data.status !== "ACTIVE"
        ? [
            prisma.session.updateMany({
              where: { userId: target.id, revokedAt: null },
              data: { revokedAt: new Date() },
            }),
          ]
        : []),
    ]);
  } catch {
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
      roles: previousRoleKeys.map((role) => role.key),
    },
    newValue: {
      email: parsed.data.email,
      fullName: parsed.data.fullName,
      status: parsed.data.status,
      roles: roles.roles.map((role) => role.key),
    },
    ipAddress: await auditIp(),
  });

  revalidateUsers(target.id);
  redirect(`/system/users/${target.id}?saved=1`);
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

  const target = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true } });
  if (!target) return failure(u.errors.notFound);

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
